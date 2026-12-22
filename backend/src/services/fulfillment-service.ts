import { ownerShareSchema, unresolvedOwnerPlan } from './hosting-owner-plans.js'
import { closeParkingAtPickup } from './handoff-parking-exit.js'
import { completePlatformHandoff } from './handoff-platform-plan.js'
import { notifyRentalTaskCreated } from './rental-task-notifications.js'
import { closeRentalSupplySegment } from './rental-in-use-vehicle.js'
import { hasUnresolvedReturnDamage, needsReturnRepair } from './return-condition.js'
import { postRentalCommissionAtCompletion } from './rental-commission.js'
import { scheduleRentalReturnSms } from './rental-return-sms-service.js'
import { isRentalVehicleChange, rentalPaidNetAmount } from './rental-payment-progression-service.js'
import { createNotificationMessage } from './notification-service.js'
import { finalizeSpecialOfferReturn, isSpecialOfferOrder } from './special-offer-settlement.js'
import { unfinishedRentalTask } from './rental-inventory.js'
import { customAlphabet } from 'nanoid'
import { createBusinessHttpError } from '../lib/http-error.js'
import type { Prisma, PrismaClient } from '@prisma/client'
import { finalizeDailyRentalCoupon } from './coupon-service.js'
import { captureHostingContractAtPickup } from './hosting-completion-snapshot.js'
import { resolveOssConfig } from './oss-config-service.js'
import { matchesMediaObjectKey } from '../lib/media-key.js'
import { queueOrderGuaranteeRefund } from './unified-business-payment-service.js'
import { guaranteeAmountFromSnapshot, RENTAL_GUARANTEE_TYPES } from './rental-guarantee-service.js'

export type FulfillmentTaskNextStatus = 'accepted' | 'in_progress' | 'completed' | 'cancelled'
export type FulfillmentOperatorSource = 'admin_console' | 'mobile_admin' | 'system'

const taskNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

export const FULFILLMENT_STATUS_TRANSITIONS: Record<FulfillmentTaskNextStatus, readonly string[]> = {
  accepted: ['pending', 'accepted'],
  in_progress: ['pending', 'accepted', 'in_progress'],
  completed: ['pending', 'accepted', 'in_progress'],
  cancelled: ['pending', 'accepted', 'in_progress']
}

type CompletionEvidenceGroup = {
  assetIds?: readonly string[]
}

export type FulfillmentCompletionResultForAudit = {
  resultType?: string
  summary?: string | null
  assetIds?: readonly string[]
  checklist?: readonly CompletionEvidenceGroup[]
  issueReports?: readonly CompletionEvidenceGroup[]
}

export type FulfillmentAssetIntakeForAudit = {
  imageAssetId?: string
  photoAssetIds?: readonly string[]
  signatureAssetId?: string
  contractFileAssetId?: string
}

export type FulfillmentCompletionResultForWrite = FulfillmentCompletionResultForAudit & {
  mileage?: number
  costCents?: number
  checklist?: readonly unknown[]
  metrics?: Record<string, unknown>
  issueReports?: readonly unknown[]
}

export type FulfillmentAssetIntakeInput = FulfillmentAssetIntakeForAudit & {
  vehicleId: string
  licensePlate: string
  vehicleStatus?: string
  contractNo: string
  contractSignedAt?: string
  contractStartDate?: string
  contractEndDate?: string
  revenueSharePercent?: number
  operationCertificateNo?: string
  insuranceStatus?: string
  insuranceExpireAt?: string
  inspectionExpireAt?: string
  nextMaintenanceAt?: string
}

type HostingOwnerCarApplicationForAssetIntake = {
  id: string
  applicationNo: string
  createdAt: Date
  accountId: string
  storeId: string
  ownerName: string
  revenueSharePercent: number | null
  licenseAssetId: string
  photoAssetIds: Prisma.JsonValue | null
  store: {
    name: string
  }
}

export type FulfillmentTaskForAssetIntake = {
  id: string
  taskType: string
  status: string
  hostingOwnerCarApplicationId?: string | null
  hostingOwnerCarApplication?: HostingOwnerCarApplicationForAssetIntake | null
}

type OrderForFulfillmentTask = {
  id: string
  orderNo: string
  accountId: string
  status: string
  vehicleId: string
  returnTime: Date
  pickupStoreId?: string
  returnStoreId?: string
  pricingVersion?: number
  pricingSnapshot?: Prisma.JsonValue | null
  couponId?: string | null
}

export type FulfillmentTaskForOrderSync = {
  id?: string
  taskType: string
  assigneeId?: string | null
  createdById?: string | null
  handoffStaffId?: string | null
  completedAt?: Date | null
  order?: OrderForFulfillmentTask | null
  hostingOwnerCarApplicationId?: string | null
}

export type FulfillmentTaskCompletionWriteInput = {
  taskId: string
  taskType: string
  taskStatus: string
  operatorId: string
  completionResult?: FulfillmentCompletionResultForWrite
  assetIntake?: Prisma.InputJsonValue
}

type HostingVerificationVehicleApplicationScope = {
  storeId: string
  accountId: string
}

export type HostingVerificationVehicleCandidate = {
  id: string
  name: string
  brand: string
  model: string
  licensePlate: string | null
  status: string
  storeId: string
  storeName: string
}

export async function listHostingVerificationVehicleCandidates(
  client: Pick<PrismaClient, 'vehicle'>,
  application: HostingVerificationVehicleApplicationScope
): Promise<HostingVerificationVehicleCandidate[]> {
  const vehicles = await client.vehicle.findMany({
    where: {
      storeId: application.storeId,
      status: { not: 'retired' },
      licensePlate: { not: null },
      businessForms: { array_contains: ['hosting'] },
      hostingBindings: {
        none: {
          status: { not: 'terminated' },
          accountId: { not: application.accountId }
        }
      }
    },
    include: {
      store: {
        select: { name: true }
      }
    },
    orderBy: [{ licensePlate: 'asc' }, { createdAt: 'asc' }]
  })

  return vehicles.map((vehicle) => ({
    id: vehicle.id,
    name: vehicle.name,
    brand: vehicle.brand,
    model: vehicle.model,
    licensePlate: vehicle.licensePlate,
    status: vehicle.status,
    storeId: vehicle.storeId,
    storeName: vehicle.store.name
  }))
}

function createServiceError(statusCode: number, message: string) {
  return createBusinessHttpError(statusCode, message)
}

export function assertVinFreeJson(value: unknown): void {
  if (Array.isArray(value)) {
    for (const item of value) assertVinFreeJson(item)
    return
  }
  if (value === null || typeof value !== 'object') return
  for (const [key, child] of Object.entries(value)) {
    if (/^(?:vin|vehicle_?vin)$/i.test(key) || (key.toLowerCase() === 'source' && typeof child === 'string' && child.trim().toLowerCase() === 'vehicle_vin')) {
      throw createServiceError(400, '业务资料不得包含 VIN')
    }
    assertVinFreeJson(child)
  }
}

function addEvidenceAsset(ids: Set<string>, id: string | undefined) {
  const normalizedId = id?.trim()
  if (normalizedId) {
    ids.add(normalizedId)
  }
}

function countUniqueEvidenceAttachments(
  completionResult?: FulfillmentCompletionResultForAudit,
  assetIntake?: FulfillmentAssetIntakeForAudit
) {
  const ids = new Set<string>()

  for (const id of completionResult?.assetIds ?? []) {
    addEvidenceAsset(ids, id)
  }

  for (const item of completionResult?.checklist ?? []) {
    for (const id of item.assetIds ?? []) {
      addEvidenceAsset(ids, id)
    }
  }

  for (const issue of completionResult?.issueReports ?? []) {
    for (const id of issue.assetIds ?? []) {
      addEvidenceAsset(ids, id)
    }
  }

  addEvidenceAsset(ids, assetIntake?.imageAssetId)
  for (const id of assetIntake?.photoAssetIds ?? []) {
    addEvidenceAsset(ids, id)
  }
  addEvidenceAsset(ids, assetIntake?.signatureAssetId)
  addEvidenceAsset(ids, assetIntake?.contractFileAssetId)

  return ids.size
}

/** Validate and bind task-scoped private OSS uploads to the fulfillment task. */
export async function bindFulfillmentPrivateAssets(
  tx: Prisma.TransactionClient,
  taskId: string,
  operatorId: string,
  assetIds: readonly string[] | undefined,
  field = 'completionResult',
  purpose = 'evidence'
) {
  const ids = [...new Set((assetIds ?? []).map(item => item.trim()).filter(Boolean))]
  if (!ids.length) return []
  const pathPrefix = tx.systemConfig ? (await resolveOssConfig(tx as any)).pathPrefix : ''
  const objectPrefix = [pathPrefix, 'private', 'fulfillment', taskId].filter(Boolean).join('/') + '/'
  const candidates = await tx.fileAsset.findMany({
    where: {
      id: { in: ids },
      uploadedBy: operatorId,
      storageProvider: 'oss',
      objectKey: { startsWith: objectPrefix }
    },
    select: { id: true, objectKey: true }
  })
  const assets = candidates.filter((asset: { id: string; objectKey: string | null }) => matchesMediaObjectKey(asset.objectKey, {
    domain: 'fulfillment', entityId: taskId, purpose: purpose as any, visibility: 'private'
  }, pathPrefix))
  if (assets.length !== ids.length) {
    throw createServiceError(400, '履约媒体必须使用当前任务上传的私有 OSS 资产，不得提交 URL 或本地临时路径')
  }
  await tx.fileAssetReference.createMany({
    data: ids.map((assetId, sort) => ({
      assetId,
      ownerType: 'fulfillment_task',
      ownerId: taskId,
      field,
      purpose,
      sort,
      visibility: 'private'
    })),
    skipDuplicates: true
  })
  return ids
}

function generateFulfillmentTaskNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `TK${y}${m}${d}${taskNoAlphabet()}`
}


function parseDateTime(value?: string | null) {
  if (!value) {
    return null
  }

  const normalized = value.replace(' ', 'T')
  const parsed = new Date(normalized)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function parseAssetDate(value: string | undefined, fieldName: string) {
  if (!value) {
    return null
  }

  const parsed = parseDateTime(value)
  if (!parsed) {
    throw createServiceError(400, `${fieldName} is invalid`)
  }

  return parsed
}

function isOwnerCarVerificationTask(
  task: FulfillmentTaskForAssetIntake
): task is FulfillmentTaskForAssetIntake & {
  hostingOwnerCarApplication: HostingOwnerCarApplicationForAssetIntake
} {
  return task.taskType === 'hosting_verify' && Boolean(task.hostingOwnerCarApplication)
}

function requireOrderBackedTask(task: FulfillmentTaskForOrderSync) {
  if (!task.order) {
    throw createServiceError(500, 'order-backed task is missing order')
  }

  return task as FulfillmentTaskForOrderSync & {
    order: OrderForFulfillmentTask
  }
}

async function createOrderStatusLog(
  tx: Prisma.TransactionClient,
  orderId: string,
  status: string,
  message: string
) {
  await tx.orderStatusLog.create({
    data: {
      orderId,
      status,
      message
    }
  })
}

async function createOrReuseOrderTask(
  tx: Prisma.TransactionClient,
  input: {
    orderId: string
    taskType: 'return' | 'cleaning' | 'repair'
    dueAt: Date
    assigneeId?: string | null
    operatorId?: string | null
    note: string
  }
) {
  const existingTask = await tx.fulfillmentTask.findFirst({
    where: {
      orderId: input.orderId,
      taskType: input.taskType,
      status: {
        in: ['pending', 'accepted', 'in_progress']
      }
    },
    orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }]
  })

  if (existingTask) {
    if (input.assigneeId && existingTask.assigneeId !== input.assigneeId) {
      return tx.fulfillmentTask.update({
        where: { id: existingTask.id },
        data: {
          assigneeId: input.assigneeId,
          dueAt: input.dueAt,
          lastNote: input.note
        }
      })
    }

    return existingTask
  }

  const task = await tx.fulfillmentTask.create({
    data: {
      taskNo: generateFulfillmentTaskNo(),
      orderId: input.orderId,
      taskType: input.taskType,
      status: 'pending',
      dueAt: input.dueAt,
      assigneeId: input.assigneeId ?? null,
      createdById: input.operatorId ?? undefined,
      lastNote: input.note
    }
  })

  await tx.fulfillmentTaskLog.create({
    data: {
      taskId: task.id,
      action: 'created',
      status: 'pending',
      note: input.note,
      operatorId: input.operatorId ?? undefined,
      operatorSource: 'system'
    }
  })

  if (input.taskType === 'return') await notifyRentalTaskCreated(tx, { id: task.id, orderId: input.orderId, taskType: 'return' })
  return task
}

export async function releaseRentalGuaranteeAfterClean(tx: Prisma.TransactionClient, orderId: string, orderNo: string, accountId: string) {
  const guarantee = await tx.orderGuaranteeLedger.findFirst({ where: { orderId, guaranteeType: 'rental_deposit', status: 'frozen' }, orderBy: { createdAt: 'desc' } })
  if (!guarantee || guarantee.frozenAmount <= 0) return
  const amount = guarantee.frozenAmount
  const refund = await queueOrderGuaranteeRefund(tx, { guaranteeId: guarantee.id, accountId, amount, reason: `订单 ${orderNo} 车辆保证金原路退款` })
  await tx.orderGuaranteeLedger.update({ where: { id: guarantee.id }, data: { status: refund ? 'refund_pending' : 'manual_refund_review', operatedAt: new Date(), operationRemark: refund ? '无损坏无异常，已创建原支付渠道退款待审核' : '未找到原支付单，需财务人工核查退款' } })
}

export function buildFulfillmentCompletionMetrics(completionResult?: FulfillmentCompletionResultForWrite) {
  return {
    ...(completionResult?.metrics ?? {}),
    ...(completionResult?.mileage !== undefined ? { mileage: completionResult.mileage } : {})
  }
}

export function buildFulfillmentTaskCompletionResultWriteInput(input: FulfillmentTaskCompletionWriteInput) {
  const completionResult = input.completionResult
  assertVinFreeJson(completionResult)
  assertVinFreeJson(input.assetIntake)
  const data: Prisma.FulfillmentTaskCompletionResultUncheckedUpdateInput = {
    taskType: input.taskType,
    resultType: completionResult?.resultType ?? 'normal',
    status: input.taskStatus,
    summary: completionResult?.summary ?? null,
    costCents: completionResult?.costCents ?? 0,
    checklist: (completionResult?.checklist ?? []) as Prisma.InputJsonValue,
    metrics: buildFulfillmentCompletionMetrics(completionResult) as Prisma.InputJsonValue,
    attachments: (completionResult?.assetIds ?? []) as Prisma.InputJsonValue,
    issueReports: (completionResult?.issueReports ?? []) as Prisma.InputJsonValue,
    createdById: input.operatorId,
    ...(input.assetIntake ? { assetIntake: input.assetIntake } : {})
  }

  return {
    create: {
      taskId: input.taskId,
      ...data
    } as Prisma.FulfillmentTaskCompletionResultUncheckedCreateInput,
    update: data
  }
}

export async function writeFulfillmentTaskCompletionResult(
  tx: Prisma.TransactionClient,
  input: FulfillmentTaskCompletionWriteInput
) {
  if (!input.completionResult && !input.assetIntake) {
    return
  }

  const writeInput = buildFulfillmentTaskCompletionResultWriteInput(input)

  await tx.fulfillmentTaskCompletionResult.upsert({
    where: {
      taskId: input.taskId
    },
    create: writeInput.create,
    update: writeInput.update
  })
}

export function resolveFulfillmentOperatorSource(userType: string, url?: string): FulfillmentOperatorSource {
  if (userType === 'staff') return url?.startsWith('/api/admin/') ? 'admin_console' : 'mobile_admin'
  if (userType === 'pc_admin') {
    return 'admin_console'
  }

  if (userType === 'mobile_admin') {
    return 'mobile_admin'
  }

  return 'system'
}

export function assertFulfillmentTaskStatusTransition(previousStatus: string, nextStatus: FulfillmentTaskNextStatus) {
  if (!FULFILLMENT_STATUS_TRANSITIONS[nextStatus].includes(previousStatus)) {
    throw createServiceError(409, 'task status transition is invalid')
  }
}

export function buildFulfillmentTaskStatusLogCreateInput(input: {
  taskId: string
  operatorId: string
  operatorSource: FulfillmentOperatorSource
  previousStatus: string
  nextStatus: FulfillmentTaskNextStatus
  note?: string
  completionResult?: FulfillmentCompletionResultForAudit
  assetIntake?: FulfillmentAssetIntakeForAudit
  sensitiveOverride?: boolean
}): Prisma.FulfillmentTaskLogUncheckedCreateInput {
  return {
    taskId: input.taskId,
    action: 'status_changed',
    status: input.nextStatus,
    note: input.note ?? null,
    operatorId: input.operatorId,
    operatorSource: input.operatorSource,
    previousStatus: input.previousStatus,
    nextStatus: input.nextStatus,
    completionSummary: input.completionResult?.summary ?? null,
    attachmentCount: countUniqueEvidenceAttachments(input.completionResult, input.assetIntake),
    sensitiveOverride: input.sensitiveOverride ?? false,
    metadata: {
      statusFlow: `${input.previousStatus}->${input.nextStatus}`,
      completionResultType: input.completionResult?.resultType ?? null,
      hasAssetIntake: Boolean(input.assetIntake)
    } satisfies Prisma.InputJsonObject
  }
}

export async function syncHostingAssetIntake(
  tx: Prisma.TransactionClient,
  task: FulfillmentTaskForAssetIntake,
  assetIntake: FulfillmentAssetIntakeInput,
  inspectionSummary?: string
) {
  if (!isOwnerCarVerificationTask(task)) {
    throw createServiceError(409, 'hosting asset intake can only be submitted for hosting verification tasks')
  }

  const application = task.hostingOwnerCarApplication
  const [current] = await tx.$queryRaw<Array<{ status: string; assetStatus: string; revenueSharePercent: number | null }>>`SELECT status, assetStatus, revenueSharePercent FROM HostingOwnerCarApplication WHERE id = ${application.id} FOR UPDATE`
  if (!current || !['verify_pending', 'verified'].includes(current.status) || current.assetStatus !== 'pending') {
    throw createServiceError(409, '原申请已退回或已处理，不能继续签约')
  }
  if (!ownerShareSchema.safeParse(current.revenueSharePercent).success) throw createServiceError(409, unresolvedOwnerPlan)
  if (current.revenueSharePercent !== application.revenueSharePercent || current.revenueSharePercent !== assetIntake.revenueSharePercent) {
    throw createServiceError(409, '合同分成比例与车主申请选择的方案不一致')
  }
  const contractSignedAt = parseAssetDate(assetIntake.contractSignedAt, 'contractSignedAt') ?? new Date()
  const contractStartDate = parseAssetDate(assetIntake.contractStartDate, 'contractStartDate')
  const contractEndDate = parseAssetDate(assetIntake.contractEndDate, 'contractEndDate')
  const insuranceExpireAt = parseAssetDate(assetIntake.insuranceExpireAt, 'insuranceExpireAt')
  const inspectionExpireAt = parseAssetDate(assetIntake.inspectionExpireAt, 'inspectionExpireAt')
  const nextMaintenanceAt = parseAssetDate(assetIntake.nextMaintenanceAt, 'nextMaintenanceAt')

  if (contractStartDate && contractEndDate && contractEndDate <= contractStartDate) {
    throw createServiceError(400, 'contractEndDate must be after contractStartDate')
  }

  const [currentVehicle] = await tx.$queryRaw<Array<{
    id: string; storeId: string; licensePlate: string | null; status: string; businessForms: Prisma.JsonValue
  }>>`SELECT id, storeId, licensePlate, status, businessForms FROM Vehicle WHERE id = ${assetIntake.vehicleId} FOR UPDATE`
  if (!currentVehicle) throw createServiceError(409, '所选车辆不在车辆库中，请先录入车辆并勾选托管业务形态')
  if (currentVehicle.storeId !== application.storeId) throw createServiceError(409, '车辆属于其他门店，请先完成车辆调拨')
  if (currentVehicle.licensePlate !== assetIntake.licensePlate) throw createServiceError(409, '车牌与车辆库不一致，请先核对车辆资料')
  if (currentVehicle.status === 'retired') throw createServiceError(409, '已退役车辆不能办理托管入场')
  if (!Array.isArray(currentVehicle.businessForms) || !currentVehicle.businessForms.includes('hosting')) {
    throw createServiceError(409, '请先在车辆库为该车辆勾选托管业务形态')
  }
  const bindings = await tx.$queryRaw<Array<{
    id: string; accountId: string; status: string; contractStatus: string; contractNo: string | null
    terminatedAt: Date | null; updatedAt: Date
  }>>`SELECT id, accountId, status, contractStatus, contractNo, terminatedAt, updatedAt FROM HostingVehicleBinding WHERE vehicleId = ${currentVehicle.id} FOR UPDATE`
  if (bindings.some(binding => binding.accountId !== application.accountId && binding.status !== 'terminated')) {
    throw createServiceError(409, '该车辆已有其他车主未终止的托管绑定，请先核对归属')
  }
  const ownerBindings = bindings.filter(binding => binding.accountId === application.accountId)
  const previousBinding = ownerBindings.find(binding => binding.status !== 'terminated')
  if (previousBinding?.contractStatus === 'terminated' || previousBinding?.terminatedAt) {
    throw createServiceError(409, '历史托管状态需先完成终止归档，请核对原托管绑定')
  }
  const endedBindings = ownerBindings.filter(binding => binding.status === 'terminated')
  if (endedBindings.some(binding => application.createdAt <= (binding.terminatedAt ?? binding.updatedAt))) {
    throw createServiceError(409, '原托管已终止，请重新提交自有车托管申请并验车签约')
  }
  if (endedBindings.some(binding => binding.contractNo === assetIntake.contractNo)) {
    throw createServiceError(409, '重新签约须使用新的托管合同编号')
  }
  if (endedBindings.length && (!inspectionSummary || !assetIntake.photoAssetIds?.some(id =>
    id !== assetIntake.signatureAssetId && id !== assetIntake.contractFileAssetId))) {
    throw createServiceError(409, '重新签约须填写现场核验结论并上传本次验车照片')
  }
  // 车辆库登记来源时会为车主创建空绑定。只有未经签约、交车的同一来源可首次录入合同。
  if (previousBinding) {
    const bindingId = previousBinding.id
    const blank = await tx.hostingVehicleBinding.findFirst({ where: {
      id: bindingId, sourceType: 'owner_car', status: 'active', contractStatus: 'active',
      contractNo: null, contractSignedAt: null, contractStartDate: null, contractEndDate: null,
      contractFileUrl: null, signatureAssetUrl: null, revenueSharePercent: null
    }, select: { id: true } })
    if (endedBindings.length || !blank ||
        await tx.hostingOwnerCarApplication.findFirst({ where: { bindingId }, select: { id: true } }) ||
        await tx.hostingOrderCompletionSnapshot.findFirst({ where: { bindingId }, select: { orderId: true } })) {
      throw createServiceError(409, '该车辆已有未终止的托管绑定，不能覆盖原合同')
    }
  }
  const vehicle = await tx.vehicle.update({
    where: { id: currentVehicle.id },
    data: {
      ...(assetIntake.vehicleStatus ? { status: assetIntake.vehicleStatus } : {}),
      sourceType: 'hosting', sourceOwnerId: application.accountId, assetOwner: application.ownerName,
      ...(assetIntake.operationCertificateNo !== undefined ? { operationCertificateNo: assetIntake.operationCertificateNo } : {}),
      ...(assetIntake.insuranceStatus !== undefined ? { insuranceStatus: assetIntake.insuranceStatus } : {}),
      ...(assetIntake.insuranceExpireAt !== undefined ? { insuranceExpireAt } : {}),
      ...(assetIntake.inspectionExpireAt !== undefined ? { inspectionExpireAt } : {}),
      ...(assetIntake.nextMaintenanceAt !== undefined ? { nextMaintenanceAt } : {})
    }
  })

  const contractData = {
    status: 'active',
    sourceType: 'owner_car_application',
    plateNumber: assetIntake.licensePlate,
    location: application.store.name,
    insuranceStatus: assetIntake.insuranceStatus ?? null,
    nextMaintenanceAt,
    contractNo: assetIntake.contractNo,
    contractStatus: 'active',
    contractSignedAt,
    contractStartDate,
    contractEndDate,
    contractFileUrl: null,
    signatureAssetUrl: null,
    revenueSharePercent: application.revenueSharePercent
  }
  const binding = previousBinding
    ? await tx.hostingVehicleBinding.update({ where: { id: previousBinding.id }, data: contractData })
    : await tx.hostingVehicleBinding.create({
      data: { ...contractData, accountId: application.accountId, vehicleId: vehicle.id }
    })

  const snapshot = {
    assetStatus: 'onboarded',
    vehicleId: vehicle.id,
    bindingId: binding.id,
    licensePlate: assetIntake.licensePlate,
    contractNo: assetIntake.contractNo,
    contractFileAssetId: assetIntake.contractFileAssetId,
    signatureAssetId: assetIntake.signatureAssetId,
    contractSignedAt: contractSignedAt.toISOString(),
    contractStartDate: contractStartDate?.toISOString() ?? null,
    contractEndDate: contractEndDate?.toISOString() ?? null,
    revenueSharePercent: application.revenueSharePercent,
    onboardedAt: new Date().toISOString()
  }

  await tx.hostingOwnerCarApplication.update({
    where: {
      id: application.id
    },
    data: {
      status: 'verified',
      assetStatus: 'onboarded',
      vehicleId: vehicle.id,
      bindingId: binding.id,
      contractNo: assetIntake.contractNo,
      onboardedAt: new Date(snapshot.onboardedAt),
      assetSnapshot: snapshot as Prisma.InputJsonValue
    }
  })

  const signedAssets = [
    { assetId: assetIntake.contractFileAssetId, field: 'contractFileAssetId' },
    { assetId: assetIntake.signatureAssetId, field: 'signatureAssetId' }
  ]
  if (signedAssets.some(asset => !asset.assetId)) throw createServiceError(400, '托管核验必须提供合同与签名资产编号')
  await tx.fileAssetReference.createMany({
    data: signedAssets.map(({ assetId, field }, sort) => ({
      assetId: assetId!,
      ownerType: 'hosting_owner_car_application',
      ownerId: application.id,
      field,
      purpose: 'signed',
      sort,
      visibility: 'private'
    })),
    skipDuplicates: true
  })

  return snapshot as Prisma.InputJsonValue
}

export async function readPickupGuaranteeReadiness(
  tx: Pick<Prisma.TransactionClient, 'orderGuaranteeLedger' | 'businessOnlinePayment'>,
  order: { id: string; accountId: string; pricingSnapshot?: Prisma.JsonValue | null }
) {
  const frozenLedgers = await tx.orderGuaranteeLedger.findMany({
    where: { orderId: order.id, accountId: order.accountId, guaranteeType: { in: [...RENTAL_GUARANTEE_TYPES] }, status: 'frozen' }
  })
  const receipts = await tx.businessOnlinePayment.findMany({
    where: { businessType: 'order_guarantee', businessId: { in: frozenLedgers.map(row => row.id) }, accountId: order.accountId, status: 'success', provider: { in: ['wechat', 'alipay'] } },
    select: { businessId: true, amount: true }
  })
  return RENTAL_GUARANTEE_TYPES.map(type => {
    const required = guaranteeAmountFromSnapshot(order.pricingSnapshot ?? null, type)
    const paid = frozenLedgers.some(row => row.guaranteeType === type && row.amount === required && row.frozenAmount === required &&
      receipts.some(receipt => receipt.businessId === row.id && receipt.amount === required))
    return { type, configured: required !== null, ready: required !== null && (required <= 0 || paid) }
  })
}

export async function syncFulfillmentOrderAfterTaskCompletion(
  tx: Prisma.TransactionClient,
  task: FulfillmentTaskForOrderSync,
  note?: string,
  completionResult?: FulfillmentCompletionResultForWrite
) {
  if (task.taskType === 'hosting_verify') {
    if (task.hostingOwnerCarApplicationId) {
      await tx.hostingOwnerCarApplication.update({
        where: { id: task.hostingOwnerCarApplicationId },
        data: {
          status: 'verified'
        }
      })
    }

    return
  }

  const orderTask = requireOrderBackedTask(task)

  if (orderTask.taskType === 'pickup' && orderTask.order.status !== 'in_use') {
    const order = orderTask.order
    await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${order.id} FOR UPDATE`
    const current = await tx.order.findUniqueOrThrow({ where: { id: order.id }, include: { vehicle: { select: { licensePlate: true } } } })
    if (current.status !== 'ready') throw createServiceError(409, '订单当前不处于待取车状态，不能交车')
    if (current.vehicleId !== order.vehicleId || (order.pricingVersion !== undefined && current.pricingVersion !== order.pricingVersion)) {
      throw createServiceError(409, '订单车辆或价格已变化，请刷新后再办理交车')
    }
    if (current.cancellationRequestStatus === 'pending') throw createServiceError(409, '取消申请待审核，暂不能交车')
    if (!current.vehicle.licensePlate?.trim()) throw createServiceError(409, '请先补录当前交付车辆车牌，再办理交车')
    const [actual] = await tx.$queryRaw<Array<{ storeId: string; status: string }>>`SELECT storeId, status FROM Vehicle WHERE id = ${current.vehicleId} FOR UPDATE`
    if (!actual || actual.storeId !== current.pickupStoreId) throw createServiceError(409, '车辆尚未到达约定取车门店，暂不能交车')
    if (['offline', 'retired', 'maintenance', 'cleaning'].includes(actual.status)) throw createServiceError(409, '车辆尚未完成整备入库，暂不能交车')
    const outstandingRental = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM \`Order\`
      WHERE vehicleId = ${current.vehicleId} AND id <> ${current.id}
        AND status IN ('in_use', 'suspended') LIMIT 1 FOR UPDATE
    `
    if (outstandingRental.length) throw createServiceError(409, '该车辆仍有未完成还车的订单，暂不能交车')
    if (await unfinishedRentalTask(tx, current.vehicleId)) throw createServiceError(409, '车辆尚未完成整备入库，暂不能交车')
    if (isRentalVehicleChange(current.pricingSnapshot) && await rentalPaidNetAmount(tx, order.id) < current.actualAmount) {
      throw createServiceError(409, '换车差价尚未足额到账，暂不能交车')
    }
    const contract = await tx.electronicContract.findFirst({
      where: { businessType: 'rental', businessId: order.id },
      orderBy: [{ createdAt: 'desc' }, { version: 'desc' }],
      select: { status: true }
    })
    if (!contract || !['signed', 'preserved'].includes(contract.status)) {
      throw createServiceError(409, '当前租赁主合同尚未完成签署，不能交车')
    }
    for (const guarantee of await readPickupGuaranteeReadiness(tx, order)) {
      if (!guarantee.configured) throw createServiceError(409, '订单缺少保证金快照，请先核查订单')
      if (!guarantee.ready) throw createServiceError(409, '车辆保证金和违章保证金必须全部足额支付后才能交车')
    }
    await tx.order.update({
      where: { id: orderTask.order.id },
      data: {
        status: 'in_use'
      }
    })

    if (current.vehicle?.licensePlate?.trim()) {
      await closeParkingAtPickup(tx, {
        plate:current.vehicle.licensePlate, storeId:current.pickupStoreId,
        actorId:task.handoffStaffId ?? task.assigneeId ?? null, taskId:task.id ?? current.id, at:task.completedAt ?? new Date()
      })
    }
    await captureHostingContractAtPickup(tx, current.id)
    await completePlatformHandoff(tx,current.id,'pickup',task.handoffStaffId ?? task.assigneeId ?? null,task.completedAt ?? new Date())
    await scheduleRentalReturnSms(tx, current)
    await createOrderStatusLog(tx, orderTask.order.id, 'in_use', note || 'pickup handoff record completed')
    await tx.vehicle.update({
      where: { id: orderTask.order.vehicleId },
      data: {
        status: 'rented'
      }
    })
    await createOrReuseOrderTask(tx, {
      orderId: orderTask.order.id,
      taskType: 'return',
      dueAt: orderTask.order.returnTime,
      operatorId: orderTask.createdById ?? null,
      note: '取车交付完成，系统已生成还车回收记录'
    })
    if (order.returnStoreId && order.pickupStoreId !== order.returnStoreId) {
      await createNotificationMessage(tx, {
        storeId: order.returnStoreId,
        type: 'rental_cross_store_pickup_completed',
        title: '异地还车订单已交车',
        content: `订单 ${order.orderNo} 已完成取车交付，请按约定时间安排收车。`,
        metadata: { orderId: order.id, orderNo: order.orderNo, returnTime: order.returnTime.toISOString() }
      })
    }
    return
  }

  if (orderTask.taskType === 'return' && orderTask.order.status !== 'completed') {
    const onsiteStaffId = orderTask.handoffStaffId ?? orderTask.assigneeId ?? null
    const current = await tx.$queryRaw<Array<{ status: string }>>`SELECT status FROM \`Order\` WHERE id = ${orderTask.order.id} FOR UPDATE`
    if (!current[0] || !['in_use', 'suspended', 'settled_pending_payment'].includes(current[0].status)) {
      throw createServiceError(409, '订单当前状态不能完成还车')
    }
    const contract = await tx.electronicContract.findFirst({
      where: { businessType: 'rental', businessId: orderTask.order.id },
      orderBy: [{ createdAt: 'desc' }, { version: 'desc' }],
      select: { status: true }
    })
    if (!contract || !['signed', 'preserved'].includes(contract.status)) {
      throw createServiceError(409, '当前租赁主合同尚未完成签署，不能完成还车')
    }
    const openCharge = await tx.rentalAdditionalCharge.findFirst({
      where: {
        orderId: orderTask.order.id, status: { in: ['pending_review', 'pending_confirmation', 'pending_payment'] },
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }]
      },
      select: { id: true }
    })
    const isVersionTwoReturn = completionResult?.metrics?.templateVersion === 'vehicle-acceptance-v2'
    if (openCharge && !isVersionTwoReturn) throw createServiceError(409, '附加费用尚未结清，不能完成还车')
    const openTopUp = await tx.orderIncidentTopUp.findFirst({
      where: { orderId: orderTask.order.id, status: { in: ['pending', 'expired'] } },
      select: { id: true }
    })
    if (openTopUp && !isVersionTwoReturn) throw createServiceError(409, '异常补款尚未付清，不能完成还车')
    const specialOffer = isSpecialOfferOrder(orderTask.order)
    await closeRentalSupplySegment(tx, orderTask.order.id, orderTask.completedAt ?? new Date())
    await completePlatformHandoff(tx,orderTask.order.id,'return',onsiteStaffId,orderTask.completedAt ?? new Date())
    const specialOfferChargeId = await finalizeSpecialOfferReturn(tx, orderTask.order.id, orderTask.completedAt ?? new Date())
    const issueReports = Array.isArray(completionResult?.issueReports) ? completionResult.issueReports : []
    const damages = completionResult?.metrics && typeof completionResult.metrics === 'object' && Array.isArray((completionResult.metrics as Record<string, unknown>).damages)
      ? (completionResult.metrics as Record<string, unknown>).damages as unknown[]
      : []
    const hasDamage = hasUnresolvedReturnDamage(damages) || issueReports.some(item => typeof item === 'object' && item !== null && ((item as Record<string, unknown>).type === 'damage' || (item as Record<string, unknown>).category === 'damage'))
    const hasException = hasDamage || issueReports.length > 0
    const needsRepair = isVersionTwoReturn ? needsReturnRepair(damages) : hasDamage
    if (hasException) {
      await tx.order.update({ where: { id: orderTask.order.id }, data: { status: 'suspended' } })
      await createOrderStatusLog(tx, orderTask.order.id, 'suspended',
        needsRepair ? '还车验收发现车损，订单挂起等待维修和异常费用处理' : '车辆已收回，验收差异待核实')
      await tx.vehicle.update({ where: { id: orderTask.order.vehicleId }, data: { status: hasDamage || specialOffer ? 'maintenance' : 'available', storeId: orderTask.order.returnStoreId } })
      if (needsRepair) {
        await createOrReuseOrderTask(tx, { orderId: orderTask.order.id, taskType: 'repair', dueAt: new Date(), assigneeId: onsiteStaffId, operatorId: onsiteStaffId ?? orderTask.createdById ?? null, note: '还车验收发现车损，进入维修处理' })
      }
      return
    }
    const openIncident = await tx.orderIncidentReport.findFirst({
      where: { orderId: orderTask.order.id, status: { in: ['reported', 'processing'] } },
      select: { id: true }
    })
    if (openIncident) throw createServiceError(409, '订单仍有待处理异常，不能按正常还车结清')
    const hasPendingPayment = Boolean(openCharge || openTopUp || specialOfferChargeId)
    const returnStatus = hasPendingPayment ? 'settled_pending_payment' : 'completed'
    if (!hasPendingPayment) await releaseRentalGuaranteeAfterClean(tx, orderTask.order.id, orderTask.order.orderNo, orderTask.order.accountId)
    await tx.order.update({
      where: { id: orderTask.order.id },
      data: {
        status: returnStatus
      }
    })

    if (returnStatus === 'completed') {
      await postRentalCommissionAtCompletion(tx, orderTask.order.id)
    }
    await createOrderStatusLog(tx, orderTask.order.id, returnStatus, specialOfferChargeId ? '还车验收完成，等待特惠重算补款' : hasPendingPayment ? '车辆已收回，费用待结清' : note || 'return handoff record completed')
    await tx.vehicle.update({
      where: { id: orderTask.order.vehicleId },
      data: {
        status: 'maintenance',
        storeId: orderTask.order.returnStoreId
      }
    })
    await tx.vehicleLock.updateMany({
      where: {
        orderNo: orderTask.order.orderNo,
        releasedAt: null
      },
      data: {
        releasedAt: new Date()
      }
    })
    const pricing = orderTask.order.pricingSnapshot as { rentalDays?: number; dailyRentalRedeemedDays?: number } | null
    const coupon = orderTask.order.couponId
      ? await tx.coupon.findUnique({ where: { id: orderTask.order.couponId }, select: { couponKind: true, unit: true } })
      : null
    if (coupon?.couponKind === 'daily_rental_day' && coupon.unit === 'day') {
      await finalizeDailyRentalCoupon(tx, { orderId: orderTask.order.id, days: pricing?.dailyRentalRedeemedDays ?? 0 })
    }
    await createOrReuseOrderTask(tx, {
      orderId: orderTask.order.id,
      taskType: 'cleaning',
      dueAt: new Date(),
      assigneeId: onsiteStaffId,
      operatorId: onsiteStaffId ?? orderTask.createdById ?? null,
      note: '还车验车完成，系统已发布车辆整备记录'
    })
    return
  }

  if (orderTask.taskType === 'cleaning') {
    await tx.vehicle.update({
      where: { id: orderTask.order.vehicleId },
      data: {
        status: 'available'
      }
    })

    await tx.vehicleOperationRecord.create({
      data: {
        vehicleId: orderTask.order.vehicleId,
        recordType: 'cleaning',
        title: '车辆整备验收入库',
        status: 'completed',
        occurredAt: new Date(),
        handlerName: orderTask.assigneeId ?? null,
        description: completionResult?.summary ?? note ?? '车辆整备完成并入库',
        costCents: completionResult?.costCents ?? 0,
        mileage: completionResult?.mileage ?? null,
        attachments: (completionResult?.assetIds ?? []) as Prisma.InputJsonValue
      }
    })
  }
}

export async function syncFulfillmentOrderAfterTaskProgress(
  tx: Prisma.TransactionClient,
  task: FulfillmentTaskForOrderSync,
  nextStatus: 'accepted' | 'in_progress',
  note?: string
) {
  if (task.taskType === 'hosting_verify') {
    return
  }

  const orderTask = requireOrderBackedTask(task)

  if (orderTask.taskType === 'pickup' && orderTask.order.status === 'confirmed') {
    await tx.order.update({
      where: { id: orderTask.order.id },
      data: {
        status: 'ready'
      }
    })

    await createOrderStatusLog(
      tx,
      orderTask.order.id,
      'ready',
      note || (nextStatus === 'accepted' ? '取车交付记录已接单，待现场交付' : '取车交付记录开始执行，待现场交付')
    )
  }
}

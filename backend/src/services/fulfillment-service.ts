import { customAlphabet } from 'nanoid'
import type { Prisma } from '@prisma/client'

export type FulfillmentTaskNextStatus = 'accepted' | 'in_progress' | 'completed' | 'cancelled'
export type FulfillmentOperatorSource = 'admin_console' | 'mobile_admin' | 'system'

const assetIdAlphabet = customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 10)
const taskNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

export const FULFILLMENT_STATUS_TRANSITIONS: Record<FulfillmentTaskNextStatus, readonly string[]> = {
  accepted: ['pending', 'accepted'],
  in_progress: ['pending', 'accepted', 'in_progress'],
  completed: ['pending', 'accepted', 'in_progress'],
  cancelled: ['pending', 'accepted', 'in_progress']
}

type CompletionEvidenceGroup = {
  attachments?: readonly string[]
}

export type FulfillmentCompletionResultForAudit = {
  resultType?: string
  summary?: string | null
  attachments?: readonly string[]
  checklist?: readonly CompletionEvidenceGroup[]
  issueReports?: readonly CompletionEvidenceGroup[]
}

export type FulfillmentAssetIntakeForAudit = {
  image?: string
  photos?: readonly string[]
  signatureAssetUrl?: string
  contractFileUrl?: string
}

export type FulfillmentCompletionResultForWrite = FulfillmentCompletionResultForAudit & {
  mileage?: number
  costCents?: number
  checklist?: readonly unknown[]
  metrics?: Record<string, unknown>
  issueReports?: readonly unknown[]
}

export type FulfillmentAssetIntakeInput = FulfillmentAssetIntakeForAudit & {
  modelCatalogId?: string
  vin: string
  licensePlate: string
  vehicleType?: string
  vehicleName?: string
  brand?: string
  model?: string
  vehicleStatus?: string
  dailyPriceCents?: number
  seats?: number
  beds?: number
  transmission?: string
  fuelType?: string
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
  accountId: string
  storeId: string
  ownerName: string
  licenseImage: string
  photos: Prisma.JsonValue | null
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
  status: string
  vehicleId: string
  returnTime: Date
}

export type FulfillmentTaskForOrderSync = {
  id?: string
  taskType: string
  assigneeId?: string | null
  createdById?: string | null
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

function createServiceError(statusCode: number, message: string) {
  const error = new Error(message) as Error & { statusCode: number }
  error.statusCode = statusCode
  return error
}

function addEvidenceUrl(urls: Set<string>, url: string | undefined) {
  const normalizedUrl = url?.trim()
  if (normalizedUrl) {
    urls.add(normalizedUrl)
  }
}

function countUniqueEvidenceAttachments(
  completionResult?: FulfillmentCompletionResultForAudit,
  assetIntake?: FulfillmentAssetIntakeForAudit
) {
  const urls = new Set<string>()

  for (const url of completionResult?.attachments ?? []) {
    addEvidenceUrl(urls, url)
  }

  for (const item of completionResult?.checklist ?? []) {
    for (const url of item.attachments ?? []) {
      addEvidenceUrl(urls, url)
    }
  }

  for (const issue of completionResult?.issueReports ?? []) {
    for (const url of issue.attachments ?? []) {
      addEvidenceUrl(urls, url)
    }
  }

  addEvidenceUrl(urls, assetIntake?.image)
  for (const url of assetIntake?.photos ?? []) {
    addEvidenceUrl(urls, url)
  }
  addEvidenceUrl(urls, assetIntake?.signatureAssetUrl)
  addEvidenceUrl(urls, assetIntake?.contractFileUrl)

  return urls.size
}

function generateHostedVehicleId() {
  return `vehicle_hosted_${assetIdAlphabet()}`
}

function generateFulfillmentTaskNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `TK${y}${m}${d}${taskNoAlphabet()}`
}

function toStringArray(value: Prisma.JsonValue | null | undefined) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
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
    taskType: 'return' | 'cleaning'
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

  return task
}

export function buildFulfillmentCompletionMetrics(completionResult?: FulfillmentCompletionResultForWrite) {
  return {
    ...(completionResult?.metrics ?? {}),
    ...(completionResult?.mileage !== undefined ? { mileage: completionResult.mileage } : {})
  }
}

export function buildFulfillmentTaskCompletionResultWriteInput(input: FulfillmentTaskCompletionWriteInput) {
  const completionResult = input.completionResult
  const data: Prisma.FulfillmentTaskCompletionResultUncheckedUpdateInput = {
    taskType: input.taskType,
    resultType: completionResult?.resultType ?? 'normal',
    status: input.taskStatus,
    summary: completionResult?.summary ?? null,
    costCents: completionResult?.costCents ?? 0,
    checklist: (completionResult?.checklist ?? []) as Prisma.InputJsonValue,
    metrics: buildFulfillmentCompletionMetrics(completionResult) as Prisma.InputJsonValue,
    attachments: (completionResult?.attachments ?? []) as Prisma.InputJsonValue,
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

export function resolveFulfillmentOperatorSource(userType: string): FulfillmentOperatorSource {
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
  assetIntake: FulfillmentAssetIntakeInput
) {
  if (!isOwnerCarVerificationTask(task)) {
    throw createServiceError(409, 'hosting asset intake can only be submitted for hosting verification tasks')
  }

  const application = task.hostingOwnerCarApplication
  const applicationPhotos = toStringArray(application.photos)
  const intakePhotos = [...(assetIntake.photos ?? [])]
  const vehicleImages = intakePhotos.length > 0
    ? intakePhotos
    : applicationPhotos.length > 0
      ? applicationPhotos
      : [assetIntake.image ?? application.licenseImage]
  const vehicleImage = assetIntake.image ?? vehicleImages[0] ?? application.licenseImage
  const contractSignedAt = parseAssetDate(assetIntake.contractSignedAt, 'contractSignedAt') ?? new Date()
  const contractStartDate = parseAssetDate(assetIntake.contractStartDate, 'contractStartDate')
  const contractEndDate = parseAssetDate(assetIntake.contractEndDate, 'contractEndDate')
  const insuranceExpireAt = parseAssetDate(assetIntake.insuranceExpireAt, 'insuranceExpireAt')
  const inspectionExpireAt = parseAssetDate(assetIntake.inspectionExpireAt, 'inspectionExpireAt')
  const nextMaintenanceAt = parseAssetDate(assetIntake.nextMaintenanceAt, 'nextMaintenanceAt')

  if (contractStartDate && contractEndDate && contractEndDate <= contractStartDate) {
    throw createServiceError(400, 'contractEndDate must be after contractStartDate')
  }

  const existingVehicle = await tx.vehicle.findUnique({ where: { vin: assetIntake.vin } })
  if (existingVehicle && existingVehicle.storeId !== application.storeId) throw createServiceError(409, '车辆属于其他门店，请先完成车辆调拨')
  const modelId = assetIntake.modelCatalogId || existingVehicle?.modelCatalogId
  const catalog = modelId ? await tx.vehicleModelCatalog.findUnique({ where: { id: modelId } }) : null
  if (!catalog || catalog.status !== 'active') throw createServiceError(409, '请先在车型库建立有效车型并选择车型，或先将车辆入库')
  const vehicleData = {
    modelCatalogId: catalog.id,
    businessUses: [...new Set([...(Array.isArray(existingVehicle?.businessUses) ? existingVehicle.businessUses.filter((v): v is string => typeof v === 'string') : []), 'hosting', 'rental'])],
    storeId: application.storeId, name: catalog.name, brand: catalog.brand, model: catalog.model, type: catalog.type,
    status: assetIntake.vehicleStatus ?? 'available', dailyPrice: assetIntake.dailyPriceCents ?? catalog.defaultDailyPrice,
    seats: catalog.seats, beds: catalog.beds, transmission: catalog.transmission, fuelType: catalog.fuelType,
    description: catalog.description, image: vehicleImage, images: vehicleImages as Prisma.InputJsonValue,
    features: catalog.features as Prisma.InputJsonValue, tags: catalog.tags as Prisma.InputJsonValue,
    licensePlate: assetIntake.licensePlate, vin: assetIntake.vin, sourceType: 'hosting',
    operationCertificateNo: assetIntake.operationCertificateNo ?? null, insuranceStatus: assetIntake.insuranceStatus ?? null,
    insuranceExpireAt, inspectionExpireAt, nextMaintenanceAt, assetOwner: application.ownerName
  }
  const vehicle = existingVehicle
    ? await tx.vehicle.update({
        where: {
          id: existingVehicle.id
        },
        data: vehicleData
      })
    : await tx.vehicle.create({
        data: {
          id: generateHostedVehicleId(),
          ...vehicleData
        }
      })

  const binding = await tx.hostingVehicleBinding.upsert({
    where: {
      accountId_vehicleId: {
        accountId: application.accountId,
        vehicleId: vehicle.id
      }
    },
    create: {
      accountId: application.accountId,
      vehicleId: vehicle.id,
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
      contractFileUrl: assetIntake.contractFileUrl,
      signatureAssetUrl: assetIntake.signatureAssetUrl,
      revenueSharePercent: assetIntake.revenueSharePercent ?? null
    },
    update: {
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
      contractFileUrl: assetIntake.contractFileUrl,
      signatureAssetUrl: assetIntake.signatureAssetUrl,
      revenueSharePercent: assetIntake.revenueSharePercent ?? null
    }
  })

  const snapshot = {
    assetStatus: 'onboarded',
    vin: assetIntake.vin,
    vehicleId: vehicle.id,
    bindingId: binding.id,
    licensePlate: assetIntake.licensePlate,
    contractNo: assetIntake.contractNo,
    contractFileUrl: assetIntake.contractFileUrl,
    signatureAssetUrl: assetIntake.signatureAssetUrl,
    contractSignedAt: contractSignedAt.toISOString(),
    contractStartDate: contractStartDate?.toISOString() ?? null,
    contractEndDate: contractEndDate?.toISOString() ?? null,
    revenueSharePercent: assetIntake.revenueSharePercent ?? null,
    onboardedAt: new Date().toISOString()
  }

  await tx.hostingOwnerCarApplication.update({
    where: {
      id: application.id
    },
    data: {
      status: 'verified',
      assetStatus: 'onboarded',
      vin: assetIntake.vin,
      vehicleId: vehicle.id,
      bindingId: binding.id,
      contractNo: assetIntake.contractNo,
      contractFileUrl: assetIntake.contractFileUrl,
      signatureAssetUrl: assetIntake.signatureAssetUrl,
      onboardedAt: new Date(snapshot.onboardedAt),
      assetSnapshot: snapshot as Prisma.InputJsonValue
    }
  })

  return snapshot as Prisma.InputJsonValue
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
    await tx.order.update({
      where: { id: orderTask.order.id },
      data: {
        status: 'in_use'
      }
    })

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
      assigneeId: orderTask.assigneeId,
      operatorId: orderTask.createdById ?? orderTask.assigneeId ?? null,
      note: '取车交付完成，系统已生成还车回收记录'
    })
    return
  }

  if (orderTask.taskType === 'return' && orderTask.order.status !== 'completed') {
    await tx.order.update({
      where: { id: orderTask.order.id },
      data: {
        status: 'completed'
      }
    })

    await createOrderStatusLog(tx, orderTask.order.id, 'completed', note || 'return handoff record completed')
    await tx.vehicle.update({
      where: { id: orderTask.order.vehicleId },
      data: {
        status: 'maintenance'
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
    await createOrReuseOrderTask(tx, {
      orderId: orderTask.order.id,
      taskType: 'cleaning',
      dueAt: new Date(),
      assigneeId: orderTask.assigneeId,
      operatorId: orderTask.createdById ?? orderTask.assigneeId ?? null,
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
        attachments: (completionResult?.attachments ?? []) as Prisma.InputJsonValue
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

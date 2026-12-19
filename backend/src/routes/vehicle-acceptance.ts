import { staffScopeRoles } from '../services/staff-scope-roles.js'
import { cooperationPhoneRequired, hasMainlandMobile } from '../lib/business-phone.js'
import { intakeStoreScope } from './vehicle-intakes.js'
import { assertVehicleIntakeOpen, completeVehicleIntake } from '../services/vehicle-intake.js'
import { canEditAcceptanceTask, rentalStaffStore } from '../services/rental-handoff-scope.js'
import { resolveRolePermissions } from '../services/system-role-service.js'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHash } from 'node:crypto'
import { buildAcceptanceSnapshot, customerAcceptanceContext, readAcceptanceSnapshot, readHandoverBaseline, readVehicleContext } from '../services/acceptance-context.js'
import { acceptanceMediaKind, acceptancePhotoContent, acceptancePhotoDataUrl, saveAcceptancePhoto } from '../services/acceptance-media.js'
import { acceptanceActionLabel, renderAcceptancePrint } from '../services/acceptance-print.js'
import { acceptanceSignatureSchema } from '../services/acceptance-signature.js'
import { readPickupGuaranteeReadiness, syncFulfillmentOrderAfterTaskCompletion, writeFulfillmentTaskCompletionResult } from '../services/fulfillment-service.js'
import { isRentalVehicleChange, rentalPaidNetAmount } from '../services/rental-payment-progression-service.js'
import { createHttpError, ensurePlatformStaffPermission, getAdminDataScope } from './admin-helpers.js'
import { checkApprovedHandoffDelegation, consumeHandoffDelegation } from './handoff-delegations.js'
import { acceptanceDefinitions, acceptanceAssetIds, acceptanceContentHash, acceptanceContentSchema, acceptanceReadiness, convertLegacyDraft, describeLegacyReview, emptyAcceptanceContent } from '../services/vehicle-acceptance-content.js'
import { completeCooperationParkingAcceptance, isCooperationParkingTask } from '../services/cooperation-parking.js'
import { cancelRentalOrderInTransaction } from '../services/rental-order-cancellation-service.js'

const saveSchema = z.object({ expectedVersion: z.number().int().min(0), expectedContextToken: z.string().regex(/^[a-f0-9]{64}$/).optional(), content: acceptanceContentSchema }).strict()
function frozenPrintFields(snapshot: Awaited<ReturnType<typeof readAcceptanceSnapshot>>) {
  const frozenContext = snapshot?.context && typeof snapshot.context === 'object' && !Array.isArray(snapshot.context) ? snapshot.context : null
  const prior = snapshot?.baseline && typeof snapshot.baseline==='object' && !Array.isArray(snapshot.baseline) ? acceptanceContentSchema.safeParse(snapshot.baseline.content) : null
  const contract = snapshot?.contract && typeof snapshot.contract==='object' && !Array.isArray(snapshot.contract) ? snapshot.contract : null
  const details = frozenContext ? {vehicleName:String(frozenContext.vehicleName??''),vin:String(frozenContext.vin??''),storeName:String(frozenContext.storeName??''),contractNo:String(contract?.id??'')} : undefined
  const frozenLabels = z.array(z.object({code:z.string(), label:z.string()}))
  const definitions = z.object({checks:frozenLabels, inventory:frozenLabels}).safeParse(snapshot?.definitions)
  const intakeDetails = z.array(z.object({label:z.string(), value:z.string()})).safeParse(frozenContext?.intakeDetails)
  return {
    intakeDetails: intakeDetails.success ? intakeDetails.data : undefined,
    definitions: definitions.success ? definitions.data : undefined,
    baseline: prior?.success ? prior.data : null, details,
    fees: Array.isArray(snapshot?.fees) ? snapshot.fees.flatMap(f => f && typeof f === 'object' && !Array.isArray(f) && typeof f.reason === 'string' && typeof f.amount === 'number' ? [{ reason: f.reason, amount: f.amount }] : []) : [],
    orderNo: frozenContext?.businessNo ?? frozenContext?.sourceId,
    action: frozenContext?.intakeScene,
    licensePlate: typeof frozenContext?.licensePlate === 'string' ? frozenContext.licensePlate : undefined
  }
}

function acceptanceContextToken(taskId: string, snapshot: Awaited<ReturnType<typeof buildAcceptanceSnapshot>>) {
  return createHash('sha256').update(JSON.stringify([taskId, snapshot.context, snapshot.baseline, snapshot.fees])).digest('hex')
}
const openStatuses = ['pending', 'accepted', 'in_progress']
const signingTaskInclude = { order: true, cooperationService: true, intake: true } as const
type SigningTask = Prisma.FulfillmentTaskGetPayload<{ include: typeof signingTaskInclude }>
const customerIdFor = (task: SigningTask) => task.intake?.signerAccountId ?? task.cooperationService?.signerAccountId ?? task.order?.accountId
const signable = (task: SigningTask) => Boolean(task.intake || task.order && ['pickup', 'return'].includes(task.taskType) || task.cooperationService && isCooperationParkingTask(task.taskType))
async function lockAcceptanceParent(tx: Prisma.TransactionClient, task: { orderId: string | null; cooperationServiceId: string | null }) {
  if (task.orderId) {
    await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${task.orderId} FOR UPDATE`
  } else if (task.cooperationServiceId) {
    await tx.$queryRaw`SELECT id FROM \`CooperationServiceOrder\` WHERE id = ${task.cooperationServiceId} FOR UPDATE`
  }
}
async function assertSigningOrderOpen(tx: Prisma.TransactionClient, task: SigningTask) {
  if (task.intake) {
    await assertVehicleIntakeOpen(tx, task.intake)
    return null
  }
  if (task.cooperationServiceId) {
    await tx.$queryRaw`SELECT \`id\` FROM \`CooperationServiceOrder\` WHERE \`id\` = ${task.cooperationServiceId} FOR UPDATE`
    const service = await tx.cooperationServiceOrder.findUniqueOrThrow({ where: { id: task.cooperationServiceId } })
    if (service.status !== 'in_progress' || !service.signerAccountId) throw createHttpError(409, '合作服务节点已改变，请重新核对')
    return null
  }
  if (!task.orderId) throw createHttpError(409, '该业务的正式签署尚未开放')
  await tx.$queryRaw`SELECT \`id\` FROM \`Order\` WHERE \`id\` = ${task.orderId} FOR UPDATE`
  const order = await tx.order.findUniqueOrThrow({ where: { id: task.orderId } })
  if (task.taskType === 'pickup' && order.cancellationRequestStatus === 'pending') throw createHttpError(409, '取消申请待审核，暂不能执行取车验收')
  if (!(task.taskType === 'pickup' ? ['ready', 'confirmed'] : ['in_use', 'suspended', 'settled_pending_payment']).includes(order.status)) throw createHttpError(409, '订单状态不允许当前交接动作')
  return order
}

function ensureAcceptanceEnabled() {
  if (process.env.UNIFIED_ACCEPTANCE_ENABLED !== 'true') throw createHttpError(503, '统一验收功能尚未完成上线验收')
}

async function accessibleTask(app: FastifyInstance, request: FastifyRequest, taskId: string, customer = false) {
  ensureAcceptanceEnabled()
  const task = await app.prisma.fulfillmentTask.findUnique({ where: { id: taskId }, include: { ...signingTaskInclude, hostingOwnerCarApplication: true } })
  if (!task || !task.intake && !['pickup', 'return', 'hosting_verify'].includes(task.taskType) && !isCooperationParkingTask(task.taskType)) throw createHttpError(404, '未找到可验收的订单执行节点')
  if (task.cooperationServiceId && process.env.COOPERATION_MANAGEMENT_ENABLED !== 'true') throw createHttpError(503, '合作业务尚未启用')
  if (task.cooperationServiceId) {
    const actor = await app.prisma.account.findUnique({ where: { id: request.user.sub }, select: { status: true, userType: true, phone: true } })
    if (!actor || actor.status !== 'active' || actor.userType !== request.user.userType) throw createHttpError(403, '账号已停用或身份已变化，请重新登录')
    if (customer && request.user.userType === 'customer' && customerIdFor(task) === request.user.sub && !hasMainlandMobile(actor.phone)) throw createHttpError(403, cooperationPhoneRequired)
  }
  if (customer) {
    if (request.user.userType !== 'customer' || customerIdFor(task) !== request.user.sub) throw createHttpError(404, '未找到本人订单验收单')
    if (!task.cooperationServiceId && task.intake?.scene === 'cooperation_service') {
      const actor = await app.prisma.account.findUnique({ where: { id: request.user.sub }, select: { phone: true } })
      if (!hasMainlandMobile(actor?.phone)) throw createHttpError(403, cooperationPhoneRequired)
    }
  } else if (task.intake) {
    const store = await intakeStoreScope(app, request)
    if (store && store !== task.intake.storeId) throw createHttpError(404, '未找到本店入场验收单')
  } else if (request.user.userType === 'pc_admin') {
    const scope = await getAdminDataScope(app, request)
    const storeId = task.cooperationService?.storeId ?? task.hostingOwnerCarApplication?.storeId ?? (task.taskType === 'return' ? task.order?.returnStoreId : task.order?.pickupStoreId)
    if (scope.type !== 'platform' && (!scope.storeId || scope.storeId !== storeId)) throw createHttpError(404, '未找到可验收的订单执行节点')
  } else if (request.user.userType !== 'staff' || !await canEditAcceptanceTask(app.prisma, request.user.sub, task, request.user.sessionId)) {
    throw createHttpError(404, '未找到可验收的订单执行节点')
  }
  if (!task.intake && !task.orderId && !task.hostingOwnerCarApplicationId && !task.cooperationServiceId) throw createHttpError(409, '验收必须关联订单或托管申请')
  return task
}

async function hasFrozenHistory(db: Prisma.TransactionClient, taskId: string) {
  return Boolean(await db.fulfillmentTask.findFirst({
    where: { id: taskId, OR: [
      { logs: { some: { action: { in: ['acceptance_frozen', 'acceptance_reopened'] } } } },
      { acceptance: { signatures: { some: {} } } }
    ] }, select: { id: true }
  }))
}

async function readLegacyReview(db: Prisma.TransactionClient, acceptanceId: string) {
  const revision = await db.vehicleAcceptanceRevision.findFirst({
    where: { acceptanceId, content: { path: '$.templateVersion', equals: 'vehicle-acceptance-v1' } },
    orderBy: { version: 'desc' }, select: { version: true, content: true }
  })
  if (!revision) return null
  const original = acceptanceContentSchema.parse(revision.content)
  return original.templateVersion === 'vehicle-acceptance-v1' ? describeLegacyReview(original, revision.version) : null
}

export async function registerVehicleAcceptanceDraftRoutes(app: FastifyInstance, prefix: '/v1/fulfillment/tasks' | '/v1/tasks') {
  app.post(`${prefix}/:id/acceptance/reopen`, { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ expectedVersion: z.number().int().positive(), reason: z.string().trim().min(5).max(1000) }).strict().safeParse(request.body)
    if (!body.success) throw createHttpError(400, '请提交当前版本并说明更正原因（至少5字）')
    const target = await accessibleTask(app, request, id)
    return success(await app.prisma.$transaction(async tx => {
      await lockAcceptanceParent(tx, target)
      await tx.$queryRaw`SELECT \`id\` FROM \`FulfillmentTask\` WHERE \`id\` = ${id} FOR UPDATE`
      const task = await tx.fulfillmentTask.findUniqueOrThrow({ where: { id }, include: signingTaskInclude })
      const actor = await tx.account.findFirst({ where: { id: request.user.sub, userType: 'staff', status: 'active' }, select: { roles: true, staffScope: true, usesScopedRoleGrants: true } })
      const storeId = await rentalStaffStore(tx, request.user.sub, request.user.sessionId)
      const scope = storeId ? 'store' : actor?.staffScope
      const roles = actor ? await staffScopeRoles(tx, request.user.sub, actor, scope ?? null, storeId) : []
      if ((!storeId && scope !== 'headquarters') || !(await resolveRolePermissions(tx, roles, scope)).includes('fulfillment.acceptance.reopen') || !await canEditAcceptanceTask(tx, request.user.sub, task, request.user.sessionId)) throw createHttpError(403, '当前员工无权更正此验收版本')
      if (!openStatuses.includes(task.status) || !signable(task)) throw createHttpError(409, '订单节点已结束或改变，不能更正本次交接')
      await assertSigningOrderOpen(tx, task)
      const record = await tx.vehicleAcceptance.findUnique({ where: { taskId: id } })
      if (!record || record.version !== body.data.expectedVersion || !['awaiting_signatures', 'disputed'].includes(record.status)) throw createHttpError(409, '验收版本或状态已变化，请刷新后再处理')
      const revised = await tx.vehicleAcceptance.update({ where: { id: record.id }, data: { version: { increment: 1 }, status: 'draft', updatedById: request.user.sub } })
      await tx.vehicleAcceptanceRevision.create({ data: { acceptanceId: revised.id, version: revised.version, content: revised.content as Prisma.InputJsonValue, contentHash: revised.contentHash!, actorId: request.user.sub } })
      await tx.fulfillmentTaskLog.create({ data: { taskId: id, action: 'acceptance_reopened', operatorId: request.user.sub, note: body.data.reason, metadata: { acceptanceId: record.id, previousVersion: record.version, version: revised.version, priorSignaturesRetained: true } } })
      return { version: revised.version, status: revised.status }
    }))
  })
  app.get(`${prefix}/:id/acceptance/print`, { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const query = z.object({ format: z.enum(['a4', 'thermal80']), version: z.coerce.number().int().positive() }).safeParse(request.query)
    if (!query.success) throw createHttpError(400, '请选择A4或80mm热敏纸并指定验收版本')
    const task = await accessibleTask(app, request, id)
    const current = await app.prisma.vehicleAcceptance.findUnique({ where: { taskId: id }, include: { signatures: true } })
    if (!current) throw createHttpError(409, '请先冻结验收版本后再打印')
    const requestedVersion = query.data.version
    const historical = requestedVersion < current.version
      ? await app.prisma.vehicleAcceptanceRevision.findUnique({ where: { acceptanceId_version: { acceptanceId: current.id, version: requestedVersion } } }) : null
    const freeze = historical ? await app.prisma.fulfillmentTaskLog.findFirst({ where: { taskId: id, action: 'acceptance_frozen', metadata: { path: '$.version', equals: requestedVersion } }, select: { metadata: true } }) : null
    const historicalHash = freeze?.metadata && typeof freeze.metadata === 'object' && !Array.isArray(freeze.metadata) ? freeze.metadata.contentHash : null
    const record = historical && typeof historicalHash === 'string' ? { ...current, ...historical, status: 'awaiting_signatures', contentHash: historicalHash } : current
    if (!record.contentHash || !['awaiting_signatures', 'completed', 'disputed'].includes(record.status) || record.version !== requestedVersion) throw createHttpError(409, '请先冻结指定验收版本后再打印')
    const content = acceptanceContentSchema.parse(record.content)
    const photos: Record<string, string> = {}
    if (query.data.format === 'a4') {
      const ids = acceptanceAssetIds(content)
      const assets = await app.prisma.fileAsset.findMany({ where: { id: { in: ids }, kind: acceptanceMediaKind(id) } })
      if (assets.length !== ids.length) throw createHttpError(409, '完整照片缺失，无法打印A4单据')
      if (assets.reduce((sum, asset) => sum + asset.size, 0) > 30 * 1024 * 1024) throw createHttpError(413, '照片总量超过30MB，当前完整打印暂不支持，请使用线上签署')
      for (const asset of assets) photos[asset.id] = await acceptancePhotoDataUrl(app, asset)
    }
    const vehicle = task.order ? await app.prisma.vehicle.findUnique({ where: { id: task.order.vehicleId }, select: { licensePlate: true } }) : null
    const snapshot = await readAcceptanceSnapshot(app.prisma,task.id,record.version)
    const frozen = frozenPrintFields(snapshot)
    const html = renderAcceptancePrint({ ...frozen, superseded: requestedVersion < current.version, disputed: record.status === 'disputed', format: query.data.format,
      taskNo: task.taskNo, orderNo: String(frozen.orderNo ?? task.cooperationService?.serviceNo ?? task.order?.orderNo ?? ''), action: String(frozen.action ?? task.taskType),
      licensePlate: frozen.licensePlate ?? task.cooperationService?.licensePlate ?? vehicle?.licensePlate ?? '', version: record.version, contentHash: record.contentHash, content, photos,
      signatures: record.signatures.filter(s => s.version === record.version && s.contentHash === record.contentHash).map(s => ({ role: s.role, signedAt: s.createdAt.toISOString(), strokes: s.strokes as Array<Array<{x:number;y:number}>> })) })
    return reply.header('Cache-Control', 'private, no-store').send(success({ html, version: record.version, format: query.data.format }))
  })
  app.post(`${prefix}/:id/acceptance/photos`, { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const task = await accessibleTask(app, request, id)
    const context = await readVehicleContext(app.prisma, task)
    return success(await saveAcceptancePhoto(app, request, id, context.licensePlate ?? context.vin ?? context.vehicleName ?? task.taskNo, acceptanceActionLabel(context.intakeScene ?? task.taskType), prefix === '/v1/tasks' ? 'mobile' : 'pc'))
  })
  app.get(`${prefix}/:id/acceptance/photos/:assetId`, { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id, assetId } = z.object({ id: z.string().min(1), assetId: z.string().min(1) }).parse(request.params)
    await accessibleTask(app, request, id)
    const asset = await app.prisma.fileAsset.findFirst({ where: { id: assetId, kind: acceptanceMediaKind(id) } })
    if (!asset) throw createHttpError(404, '照片不存在或无权访问')
    return reply.header('Cache-Control', 'private, no-store').header('X-Content-Type-Options', 'nosniff').type(asset.mimeType).send(await acceptancePhotoContent(app, asset, z.object({ original: z.literal('1').optional() }).parse(request.query).original === '1'))
  })
  app.get(`${prefix}/:id/acceptance/baseline/photos/:assetId`, { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id, assetId } = z.object({ id: z.string().min(1), assetId: z.string().min(1) }).parse(request.params)
    const task = await accessibleTask(app, request, id)
    const record = await app.prisma.vehicleAcceptance.findUnique({ where: { taskId: id }, select: { version: true, status: true } })
    const snapshot = record && record.status !== 'draft' ? await readAcceptanceSnapshot(app.prisma, id, record.version) : null
    const baseline = snapshot ? snapshot.baseline : await readHandoverBaseline(app.prisma, task)
    if (!baseline || typeof baseline !== 'object' || Array.isArray(baseline) || typeof baseline.taskId !== 'string') throw createHttpError(404, '未找到本次交车基准')
    const content = acceptanceContentSchema.parse(baseline.content)
    if (!acceptanceAssetIds(content).includes(assetId)) throw createHttpError(404, '照片不在本次交车基准内')
    const asset = await app.prisma.fileAsset.findFirst({ where: { id: assetId, kind: acceptanceMediaKind(baseline.taskId) } })
    if (!asset) throw createHttpError(404, '未找到交车照片')
    return reply.header('Cache-Control', 'private, no-store').header('X-Content-Type-Options', 'nosniff').type(asset.mimeType).send(await acceptancePhotoContent(app, asset))
  })
  app.get(`${prefix}/:id/acceptance/photos/:assetId/evidence`, { preHandler: [app.authenticate] }, async request => {
    const {id,assetId} = z.object({id:z.string().min(1),assetId:z.string().min(1)}).parse(request.params)
    await accessibleTask(app,request,id)
    const evidence = await app.prisma.acceptancePhotoEvidence.findFirst({where:{assetId,asset:{kind:acceptanceMediaKind(id)}},select:{source:true,receivedAt:true,capturedAt:true,latitude:true,longitude:true,locationAt:true,accuracy:true,place:true,label:true}})
    if (!evidence) throw createHttpError(404,'未找到本单照片采集记录')
    return success(evidence)
  })
  app.get(`${prefix}/:id/acceptance`, { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const task = await accessibleTask(app, request, id)
    const record = await app.prisma.vehicleAcceptance.findUnique({ where: { taskId: task.id }, include: { signatures: { select: { role: true, version: true, actorId: true } } } })
    const staffSignature = record?.signatures.find(signature => signature.role === 'staff' && signature.version === record.version)
    const completionOperator = task.status === 'completed' && staffSignature
      ? await app.prisma.account.findUnique({ where: { id: staffSignature.actorId }, select: { nickname: true } })
      : null
    const content = record ? acceptanceContentSchema.parse(record.content) : emptyAcceptanceContent()
    const editable = openStatuses.includes(task.status) && (!record || record.status === 'draft')
    const draftContent = editable && record && content.templateVersion === 'vehicle-acceptance-v1' && !await hasFrozenHistory(app.prisma, task.id)
      ? convertLegacyDraft(content) : null
    const legacyReview = record && draftContent && content.templateVersion === 'vehicle-acceptance-v1'
      ? describeLegacyReview(content, record.version)
      : record && content.templateVersion === 'vehicle-acceptance-v2' ? await readLegacyReview(app.prisma, record.id) : null
    const snapshot = record && record.status !== 'draft' ? await readAcceptanceSnapshot(app.prisma, task.id, record.version) : null
    const live = snapshot ? null : await buildAcceptanceSnapshot(app.prisma, task)
    const baseline = snapshot ? snapshot.baseline : live?.baseline
    const baselineContent = baseline && typeof baseline === 'object' && !Array.isArray(baseline)
      ? acceptanceContentSchema.safeParse(baseline.content) : null
    const order = task.order
    const incidentActor = request.user.userType === 'staff' && task.taskType === 'return' && order
      ? await app.prisma.account.findFirst({ where: { id: request.user.sub, userType: 'staff', status: 'active', staffStores: { some: { storeId: order.returnStoreId } } }, select: { roles: true } })
      : null
    const pickupChecks = task.taskType === 'pickup' && order && !task.cooperationServiceId && openStatuses.includes(task.status) ? {
      inventoryReady: order.inventoryDecisionStatus === 'confirmed',
      rentalReady: isRentalVehicleChange(order.pricingSnapshot)
        ? await rentalPaidNetAmount(app.prisma, order.id) >= order.actualAmount
        : ['paid', 'ready'].includes(order.status),
      guarantees: await readPickupGuaranteeReadiness(app.prisma, order)
    } : null
    const dispute = record?.status === 'disputed' ? await app.prisma.fulfillmentTaskLog.findFirst({ where: { taskId: task.id, action: 'acceptance_refused', metadata: { path: "$.version", equals: record.version } }, orderBy: { createdAt: 'desc' }, select: { note: true } }) : null
    return success({
      taskId: task.id, taskNo: task.taskNo, action: task.taskType, taskStatus: task.status,
      orderId: task.orderId, orderStatus: task.order?.status ?? null, applicationId: task.hostingOwnerCarApplicationId,
      vehicleId: task.order?.vehicleId ?? null,
      pickupChecks,
      canReportIncident: Boolean(incidentActor && order && ['paid', 'confirmed', 'ready', 'in_use', 'completed'].includes(order.status) &&
        (await resolveRolePermissions(app.prisma, incidentActor.roles)).includes('orders.aftersale.incidents.handle')),
      completion: task.status === 'completed' ? { completedAt: task.completedAt, operatorName: completionOperator?.nickname ?? null } : null,
      record: record ? { id: record.id, version: record.version, status: record.status, contentHash: record.contentHash, content, updatedAt: record.updatedAt, staffSigned: Boolean(staffSignature), customerSigned: record.signatures.some(signature => signature.version === record.version && signature.role === 'customer') } : null,
      definitions: snapshot?.definitions ?? acceptanceDefinitions, baseline, context: snapshot?.context ?? live?.context, fees: snapshot ? snapshot.fees : live?.fees,
      contextToken: live ? acceptanceContextToken(task.id, live) : undefined,
      template: emptyAcceptanceContent(), draftContent, legacyReview, readiness: acceptanceReadiness(draftContent ?? content, task.taskType, baselineContent?.success ? baselineContent.data : null),
      disputeReason: dispute?.note ?? null,
      editable
    })
  })

  app.put(`${prefix}/:id/acceptance`, { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const parsed = saveSchema.safeParse(request.body)
    if (!parsed.success) throw createHttpError(400, '验收字段无效：不得更改订单、车辆或执行动作；请检查数值和检查项目')
    const body = parsed.data
    const task = await accessibleTask(app, request, id)
    const hash = acceptanceContentHash(body.content)
    try {
      const record = await app.prisma.$transaction(async tx => {
        // 与旧任务推进共用行锁；不允许完成节点后并发保存验收草稿。
        await lockAcceptanceParent(tx, task)
        await tx.$queryRaw`SELECT \`id\` FROM \`FulfillmentTask\` WHERE \`id\` = ${task.id} FOR UPDATE`
        const currentTask = await tx.fulfillmentTask.findUniqueOrThrow({ where: { id: task.id }, include: signingTaskInclude })
        if (!openStatuses.includes(currentTask.status)) throw createHttpError(409, '订单节点已结束，不能修改验收资料')
        if (request.user.userType === 'staff' && !await canEditAcceptanceTask(tx, request.user.sub, currentTask, request.user.sessionId)) throw createHttpError(409, '订单节点权限已变化，请刷新')
        if (task.orderId) {
          const order = await tx.order.findUniqueOrThrow({ where: { id: task.orderId } })
          if (task.taskType === 'pickup' && order.cancellationRequestStatus === 'pending') throw createHttpError(409, '取消申请待审核，暂不能执行取车验收')
          const statuses = task.taskType === 'pickup' ? ['confirmed', 'ready'] : ['in_use', 'suspended', 'settled_pending_payment']
          if (!statuses.includes(order.status)) throw createHttpError(409, '订单当前状态不允许执行此验收动作')
        }
        if (currentTask.intake || currentTask.cooperationServiceId) await assertSigningOrderOpen(tx, currentTask)
        const current = await tx.vehicleAcceptance.findUnique({ where: { taskId: task.id } })
        if (body.content.templateVersion === 'vehicle-acceptance-v1' && !current) throw createHttpError(400,'新增验收请使用本任务返回的新版模板')
        const previous = current && acceptanceContentSchema.parse(current.content)
        const upgrade = previous?.templateVersion === 'vehicle-acceptance-v1' && body.content.templateVersion === 'vehicle-acceptance-v2'
        if (previous && previous.templateVersion !== body.content.templateVersion && (!upgrade || await hasFrozenHistory(tx, task.id))) {
          throw createHttpError(409, '已冻结过的单据及其更正版本须沿用原模板')
        }
        if (previous?.templateVersion === 'vehicle-acceptance-v1' && !upgrade && current?.status === 'draft' && !await hasFrozenHistory(tx, task.id)) {
          throw createHttpError(409, '请重新打开并使用新版验收表办理该草稿')
        }
        if (current && current.status !== 'draft') throw createHttpError(409, '已冻结的验收内容不能直接修改')
        const review = body.content.templateVersion === 'vehicle-acceptance-v2' ? await buildAcceptanceSnapshot(tx, currentTask) : null
        const contextToken = review ? acceptanceContextToken(task.id, review) : null
        if (review && body.expectedContextToken !== contextToken) throw createHttpError(409, '交接资料已变化，请刷新核对车辆、门店、交接人及费用后再保存')
        if ((current?.version ?? 0) !== body.expectedVersion) {
          // 同一操作者丢失响应后的原请求重试不新增版本。
          if (current?.version === body.expectedVersion + 1 && current.contentHash === hash && current.updatedById === request.user.sub) return current
          throw createHttpError(409, '验收资料已被更新，请刷新后再保存')
        }
        const ids = acceptanceAssetIds(body.content)
        if (ids.length) {
          const assets = await tx.fileAsset.findMany({ where: { id: { in: ids }, kind: acceptanceMediaKind(task.id) }, select: { id: true } })
          if (ids.some(id => !assets.some(asset => asset.id === id))) throw createHttpError(403, '验收附件不存在或无权引用')
        }
        if (upgrade && current && previous) {
          await tx.vehicleAcceptanceRevision.upsert({
            where: { acceptanceId_version: { acceptanceId: current.id, version: current.version } }, update: {},
            create: { acceptanceId: current.id, version: current.version, content: current.content as Prisma.InputJsonValue,
              contentHash: current.contentHash ?? acceptanceContentHash(previous), actorId: current.updatedById, createdAt: current.updatedAt }
          })
        }
        const content = body.content as Prisma.InputJsonValue
        const saved = current
          ? await tx.vehicleAcceptance.update({ where: { id: current.id }, data: { content, contentHash: hash, version: { increment: 1 }, updatedById: request.user.sub } })
          : await tx.vehicleAcceptance.create({ data: { taskId: task.id, content, contentHash: hash, createdById: request.user.sub, updatedById: request.user.sub } })
        await tx.vehicleAcceptanceRevision.create({ data: { acceptanceId: saved.id, version: saved.version, content, contentHash: hash, actorId: request.user.sub } })
        const context = review?.context ?? null
        await tx.fulfillmentTaskLog.create({ data: { taskId: task.id, action: 'acceptance_draft_saved', status: currentTask.status, operatorId: request.user.sub, operatorSource: prefix === '/v1/tasks' ? 'mobile_admin' : 'admin_console', note: `统一验收草稿版本${saved.version}`, metadata: { acceptanceId: saved.id, version: saved.version, contentHash: hash, context, contextToken } } })
        return saved
      })
      return success({ id: record.id, version: record.version, status: record.status, content: record.content, readiness: acceptanceReadiness(body.content, task.taskType, (await readHandoverBaseline(app.prisma, task))?.content) })
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2034'].includes(error.code)) throw createHttpError(409, '验收资料正在更新，请刷新重试')
      throw error
    }
  })

  app.post(`${prefix}/:id/acceptance/freeze`, { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ expectedVersion: z.number().int().positive() }).strict().safeParse(request.body)
    if (!body.success) throw createHttpError(400, '请提交当前验收版本')
    const target = await accessibleTask(app, request, id)
    return success(await app.prisma.$transaction(async tx => {
      await lockAcceptanceParent(tx, target)
      await tx.$queryRaw`SELECT \`id\` FROM \`FulfillmentTask\` WHERE \`id\` = ${id} FOR UPDATE`
      const task = await tx.fulfillmentTask.findUniqueOrThrow({ where: { id }, include: signingTaskInclude })
      if (!signable(task)) throw createHttpError(409, '该业务的正式签署尚未开放')
      if (!openStatuses.includes(task.status) || (request.user.userType === 'staff' && !await canEditAcceptanceTask(tx, request.user.sub, task, request.user.sessionId))) throw createHttpError(409, '订单节点已变化，请刷新')
      await assertSigningOrderOpen(tx, task)
      const record = await tx.vehicleAcceptance.findUnique({ where: { taskId: id } })
      if (!record || record.version !== body.data.expectedVersion) throw createHttpError(409, '验收版本已变化，请重新核对')
      if (record.status !== 'draft') return { id: record.id, version: record.version, status: record.status, contentHash: record.contentHash }
      const content = acceptanceContentSchema.parse(record.content)
      if (content.templateVersion === 'vehicle-acceptance-v1' && !await hasFrozenHistory(tx, id)) throw createHttpError(409, '请先打开并保存新版验收草稿，再冻结签署')
      const snapshot = content.templateVersion === 'vehicle-acceptance-v2' ? await buildAcceptanceSnapshot(tx,task) : null
      if (snapshot) {
        const saved = await tx.fulfillmentTaskLog.findFirst({ where: { taskId: id, action: 'acceptance_draft_saved' }, orderBy: { createdAt: 'desc' }, select: { metadata: true } })
        const savedToken = saved?.metadata && typeof saved.metadata === 'object' && !Array.isArray(saved.metadata) ? saved.metadata.contextToken : null
        if (savedToken !== acceptanceContextToken(task.id, snapshot)) throw createHttpError(409, '交接资料已变化，请刷新核对车辆、门店、交接人及费用，重新保存后再冻结')
      }
      const issues = acceptanceReadiness(content, task.taskType, snapshot?.baseline?.content)
      if (issues.length) throw createHttpError(400, issues.join('；'))
      const contentHash = snapshot ? createHash('sha256').update(JSON.stringify({content,snapshot})).digest('hex') : record.contentHash
      const frozen = await tx.vehicleAcceptance.update({ where: { id: record.id }, data: { contentHash, status: 'awaiting_signatures', updatedById: request.user.sub } })
      await tx.fulfillmentTaskLog.create({ data: { taskId: id, action: 'acceptance_frozen', operatorId: request.user.sub, metadata: { acceptanceId: record.id, version: record.version, contentHash, snapshot } } })
      return { id: frozen.id, version: frozen.version, status: frozen.status, contentHash: frozen.contentHash }
    }))
  })
  app.post(`${prefix}/:id/acceptance/sign`, { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const task = await accessibleTask(app, request, id)
    return success(await signAcceptance(app, request, task, 'staff'))
  })
  app.get(`${prefix}/:id/acceptance/delegations/:delegationId`, { preHandler: [app.authenticate] }, async (request, reply) => {
    ensureAcceptanceEnabled()
    await ensurePlatformStaffPermission(app, request, 'rental.handoff.delegation.request')
    const { id, delegationId } = request.params as { id: string; delegationId: string }
    const review = await app.prisma.$transaction(async tx => {
      await checkApprovedHandoffDelegation(tx, id, delegationId, request.user.sub)
      const record = await tx.vehicleAcceptance.findUnique({ where: { taskId: id }, include: { task: { include: { order: true } } } })
      if (!record?.contentHash || record.status !== 'awaiting_signatures') throw createHttpError(409, '门店尚未提交待签署验收版本')
      const existing = await tx.vehicleAcceptanceSignature.findUnique({ where: { acceptanceId_version_role: { acceptanceId: record.id, version: record.version, role: 'staff' } } })
      if (existing) throw createHttpError(409, '本版本的员工签名已完成')
      const content = acceptanceContentSchema.parse(record.content)
      const ids = acceptanceAssetIds(content)
      const assets = await tx.fileAsset.findMany({ where: { id: { in: ids }, kind: acceptanceMediaKind(id) } })
      if (assets.length !== ids.length) throw createHttpError(409, '本版本的验收照片缺失，请联系门店核对')
      return { record, content, assets, snapshot: await readAcceptanceSnapshot(tx, id, record.version) }
    })
    const { record, content, assets, snapshot } = review
    const photos = Object.fromEntries(await Promise.all(assets.map(async asset => [asset.id, await acceptancePhotoDataUrl(app, asset)])))
    const frozen = frozenPrintFields(snapshot)
    const html = renderAcceptancePrint({ ...frozen, format: 'a4', taskNo: record.task.taskNo, orderNo: String(frozen.orderNo ?? record.task.order?.orderNo ?? ''),
      action: String(frozen.action ?? record.task.taskType), licensePlate: frozen.licensePlate ?? '', version: record.version, contentHash: record.contentHash!,
      content, photos, signatures: [] })
    return reply.header('Cache-Control', 'private, no-store').send(success({ version: record.version, contentHash: record.contentHash, html }))
  })
  app.post(`${prefix}/:id/acceptance/delegations/:delegationId/sign`, { preHandler: [app.authenticate] }, async request => {
    ensureAcceptanceEnabled()
    await ensurePlatformStaffPermission(app, request, 'rental.handoff.delegation.request')
    const { id, delegationId } = request.params as { id: string; delegationId: string }
    const task = await app.prisma.fulfillmentTask.findUnique({ where: { id }, include: signingTaskInclude })
    if (!task?.order || task.intake || task.cooperationServiceId || !['pickup', 'return'].includes(task.taskType)) throw createHttpError(404, '未找到租赁取还车任务')
    return success(await signAcceptance(app, request, task, 'staff', delegationId))
  })
}

async function signAcceptance(app: FastifyInstance, request: FastifyRequest, target: SigningTask, role: 'staff' | 'customer', delegationId?: string) {
  const parsed = acceptanceSignatureSchema.safeParse(request.body)
  if (!parsed.success) throw createHttpError(400, '请确认完整验收内容并手写有效签名')
  const body = parsed.data
  const taskId = target.id
  return app.prisma.$transaction(async tx => {
    await lockAcceptanceParent(tx, target)
    await tx.$queryRaw`SELECT \`id\` FROM \`FulfillmentTask\` WHERE \`id\` = ${taskId} FOR UPDATE`
    const task = await tx.fulfillmentTask.findUniqueOrThrow({ where: { id: taskId }, include: signingTaskInclude })
    if (!signable(task)) throw createHttpError(409, '该节点当前不可签署')
    if (role === 'customer' && customerIdFor(task) !== request.user.sub) throw createHttpError(404, '验收单不存在')
    if (role === 'staff' && !delegationId && request.user.userType === 'staff' && !await canEditAcceptanceTask(tx, request.user.sub, task, request.user.sessionId)) throw createHttpError(409, '订单节点权限已变化')
    const record = await tx.vehicleAcceptance.findUnique({ where: { taskId } })
    if (!record || !['awaiting_signatures', 'completed'].includes(record.status) || record.version !== body.expectedVersion || record.contentHash !== body.contentHash) throw createHttpError(409, '签署版本不一致，请重新阅读确认')
    const existing = await tx.vehicleAcceptanceSignature.findUnique({ where: { acceptanceId_version_role: { acceptanceId: record.id, version: record.version, role } } })
    if (existing) {
      if (delegationId && !await tx.fulfillmentTaskLog.findFirst({ where: { taskId, operatorId: request.user.sub, action: 'acceptance_signed', AND: [
        { metadata: { path: '$.delegationId', equals: delegationId } }, { metadata: { path: '$.version', equals: record.version } },
        { metadata: { path: '$.contentHash', equals: body.contentHash } }
      ] }, select: { id: true } })) throw createHttpError(403, '请使用本人签署时使用的代办申请')
      const stored = acceptanceSignatureSchema.safeParse({ ...body, strokes: existing.strokes })
      const sameStrokes = stored.success && stored.data.strokes.length === body.strokes.length && stored.data.strokes.every((stroke, i) => stroke.length === body.strokes[i].length && stroke.every((point, j) => {
        const submitted = body.strokes[i][j]
        return Math.abs(point.x - submitted.x) <= Number.EPSILON && Math.abs(point.y - submitted.y) <= Number.EPSILON
      }))
      if (existing.actorId !== request.user.sub || !sameStrokes) throw createHttpError(409, '该角色已签署，不能覆盖原签名')
      return { status: record.status, version: record.version }
    }
    if (!openStatuses.includes(task.status)) throw createHttpError(409, '该节点当前不可签署')
    if (delegationId) await consumeHandoffDelegation(tx, taskId, delegationId, request.user.sub)
    await assertSigningOrderOpen(tx, task)
    const frozen = await readAcceptanceSnapshot(tx,task.id,record.version)
    if (frozen && frozen.context && typeof frozen.context === 'object' && !Array.isArray(frozen.context)) {
      const context = await readVehicleContext(tx,task)
      if (frozen.context.vehicleId !== context.vehicleId || frozen.context.storeId !== context.storeId || frozen.context.licensePlate !== context.licensePlate || frozen.context.vin !== context.vin || frozen.context.signerAccountId !== context.signerAccountId || frozen.context.assignedStaffId !== context.assignedStaffId) throw createHttpError(409,'车辆、门店或交接人已变化，请更正验收版本后重新核对')
    }
    await tx.vehicleAcceptanceSignature.create({ data: { acceptanceId: record.id, version: record.version, contentHash: body.contentHash, role, actorId: request.user.sub, strokes: body.strokes } })
    await tx.fulfillmentTaskLog.create({ data: { taskId, action: 'acceptance_signed', operatorId: request.user.sub, metadata: { acceptanceId: record.id, version: record.version, role, contentHash: body.contentHash, ...(delegationId ? { delegationId } : {}) } } })
    return completeAcceptanceIfReady(tx, taskId, request.user.sub)
  })
}

/** 调用者持有任务行锁；员工与客户线上签署共用同一事务完成路径。 */
async function completeAcceptanceIfReady(tx: Prisma.TransactionClient, taskId: string, actorId: string) {
    const task = await tx.fulfillmentTask.findUniqueOrThrow({ where: { id: taskId }, include: signingTaskInclude })
    const record = await tx.vehicleAcceptance.findUniqueOrThrow({ where: { taskId } })
    if (!signable(task) || !openStatuses.includes(task.status)) throw createHttpError(409, '订单节点不可完成')
    const currentOrder = await assertSigningOrderOpen(tx, task)
    const count = await tx.vehicleAcceptanceSignature.count({ where: { acceptanceId: record.id, version: record.version, contentHash: record.contentHash! } })
    const status = count === 2 ? 'completed' : 'awaiting_signatures'
    await tx.vehicleAcceptance.update({ where: { id: record.id }, data: { status, updatedById: actorId } })
    if (status === 'completed') {
      const content = acceptanceContentSchema.parse(record.content)
      const now = new Date()
      await tx.fulfillmentTask.update({ where: { id: taskId }, data: { status: 'completed', completedAt: now, acceptedAt: task.acceptedAt ?? now, startedAt: task.startedAt ?? now } })
      const completionResult = {
        resultType: 'unified_vehicle_acceptance', summary: content.remark || '双方已确认统一车辆验收', mileage: content.mileage ?? undefined,
        checklist: content.checks.map(item => ({ ...item, passed: item.result === 'normal', assetIds: [] })),
        metrics: { vehicleId: task.order?.vehicleId ?? task.cooperationService?.vehicleId ?? null, templateVersion: content.templateVersion, acceptanceId: record.id, version: record.version, contentHash: record.contentHash, photos: content.photos, damages: content.damages },
        assetIds: [], issueReports: content.templateVersion === 'vehicle-acceptance-v2' && task.taskType === 'return' && content.conclusion === 'exception' ? [{type:'inspection',description:content.remark,assetIds:[]}] : []
      }
      await writeFulfillmentTaskCompletionResult(tx, { taskId, taskType: task.taskType, taskStatus: 'completed', operatorId: actorId, completionResult })
      if (task.intake) await completeVehicleIntake(tx, task.intake, actorId, content)
      else if (task.cooperationServiceId) await completeCooperationParkingAcceptance(tx, task.cooperationServiceId, actorId)
      else {
        const staff = ['return', 'pickup'].includes(task.taskType) ? await tx.vehicleAcceptanceSignature.findUnique({
          where: { acceptanceId_version_role: { acceptanceId: record.id, version: record.version, role: 'staff' } },
          select: { actorId: true, createdAt: true }
        }) : null
        const handoffStaffId = staff?.actorId ?? null
        await syncFulfillmentOrderAfterTaskCompletion(tx, { ...task, order: currentOrder, handoffStaffId, completedAt: task.taskType === 'return' ? staff?.createdAt ?? now : now }, '统一车辆验收双方签署完成', completionResult)
      }
      await tx.fulfillmentTaskLog.create({ data: { taskId, action: 'acceptance_completed', status: 'completed', previousStatus: task.status, nextStatus: 'completed', operatorId: actorId, operatorSource: 'system', metadata: { acceptanceId: record.id, version: record.version } } })
    }
    return { status, version: record.version }
}

export async function registerCustomerAcceptanceRoutes(app: FastifyInstance) {
  app.get('/v1/orders/:orderId/vehicle-acceptances', { preHandler: [app.authenticate] }, async request => {
    ensureAcceptanceEnabled()
    const { orderId } = request.params as { orderId: string }
    const order = await app.prisma.order.findFirst({ where: { id: orderId, accountId: request.user.sub } })
    if (!order || request.user.userType !== 'customer') throw createHttpError(404, '订单不存在')
    const records = await app.prisma.vehicleAcceptance.findMany({ where: { task: { orderId }, status: { in: ['awaiting_signatures', 'completed', 'disputed'] } }, include: { task: { select: { taskNo: true, taskType: true } }, signatures: { where: { role: 'customer' }, select: { version: true } } }, orderBy: { createdAt: 'desc' }, take: 50 })
    return success(records.map(record => ({ taskId: record.taskId, taskNo: record.task.taskNo, action: record.task.taskType, status: record.status, version: record.version, signed: record.signatures.some(s => s.version === record.version) })))
  })
  app.get('/v1/vehicle-acceptances/:taskId', { preHandler: [app.authenticate] }, async request => {
    const { taskId } = request.params as { taskId: string }
    const task = await accessibleTask(app, request, taskId, true)
    const record = await app.prisma.vehicleAcceptance.findUnique({ where: { taskId } })
    if (!record || !['awaiting_signatures', 'completed', 'disputed'].includes(record.status)) throw createHttpError(404, '验收单尚未开放确认')
    const signatures = await app.prisma.vehicleAcceptanceSignature.findMany({ where: { acceptanceId: record.id, version: record.version, contentHash: record.contentHash! }, select: { role: true } })
    const signed = signatures.some(signature => signature.role === 'customer')
    const staffSigned = signatures.some(signature => signature.role === 'staff')
    const snapshot = await readAcceptanceSnapshot(app.prisma,task.id,record.version)
    const context = customerAcceptanceContext(snapshot?.context ?? await readVehicleContext(app.prisma, task))
    return success({ definitions: snapshot?.definitions ?? acceptanceDefinitions, baseline: snapshot ? snapshot.baseline : await readHandoverBaseline(app.prisma, task), context, fees: snapshot?.fees ?? [], taskNo: task.taskNo, action: task.taskType, orderId: task.orderId, version: record.version, contentHash: record.contentHash, content: record.content, status: record.status, signed, staffSigned })
  })
  app.get('/v1/vehicle-acceptances/:taskId/photos/:assetId', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { taskId, assetId } = request.params as { taskId: string; assetId: string }
    await accessibleTask(app, request, taskId, true)
    const record = await app.prisma.vehicleAcceptance.findUnique({ where: { taskId } })
    if (!record || !['awaiting_signatures', 'completed', 'disputed'].includes(record.status) || !acceptanceAssetIds(acceptanceContentSchema.parse(record.content)).includes(assetId)) throw createHttpError(404, '照片不存在')
    const asset = await app.prisma.fileAsset.findFirst({ where: { id: assetId, kind: acceptanceMediaKind(taskId) } })
    if (!asset) throw createHttpError(404, '照片不存在')
    return reply.header('Cache-Control', 'private, no-store').header('X-Content-Type-Options', 'nosniff').type(asset.mimeType).send(await acceptancePhotoContent(app, asset))
  })
  app.post('/v1/vehicle-acceptances/:taskId/sign', { preHandler: [app.authenticate] }, async request => {
    const { taskId } = request.params as { taskId: string }
    const task = await accessibleTask(app, request, taskId, true)
    return success(await signAcceptance(app, request, task, 'customer'))
  })
  app.post('/v1/vehicle-acceptances/:taskId/refuse', { preHandler: [app.authenticate] }, async request => {
    const { taskId } = z.object({ taskId: z.string().min(1) }).parse(request.params)
    const body = z.object({ expectedVersion: z.number().int().positive(), contentHash: z.string().regex(/^[a-f0-9]{64}$/), reason: z.string().trim().min(5).max(1000), intent: z.enum(['correction', 'refuse_pickup']).optional() }).strict().safeParse(request.body)
    if (!body.success) throw createHttpError(400, '请说明异议原因（至少5字）')
    const target = await accessibleTask(app, request, taskId, true)
    return success(await app.prisma.$transaction(async tx => {
      await lockAcceptanceParent(tx, target)
      await tx.$queryRaw`SELECT \`id\` FROM \`FulfillmentTask\` WHERE \`id\` = ${taskId} FOR UPDATE`
      const task = await tx.fulfillmentTask.findUniqueOrThrow({ where: { id: taskId }, include: signingTaskInclude })
      const record = await tx.vehicleAcceptance.findUnique({ where: { taskId } })
      if (customerIdFor(task) !== request.user.sub || !record || record.version !== body.data.expectedVersion || record.contentHash !== body.data.contentHash || !['awaiting_signatures', 'disputed'].includes(record.status)) throw createHttpError(409, '验收状态已变化，请刷新；已完成交接请走售后异议流程')
      if (record.status === 'disputed') return { status: record.status, version: record.version }
      if (!openStatuses.includes(task.status)) throw createHttpError(409, '任务已结束，不能提交异议')
      await tx.vehicleAcceptance.update({ where: { id: record.id }, data: { status: 'disputed', updatedById: request.user.sub } })
      await tx.fulfillmentTaskLog.create({ data: { taskId, action: 'acceptance_refused', operatorId: request.user.sub, note: body.data.reason, metadata: { acceptanceId: record.id, version: record.version, contentHash: record.contentHash } } })
      if (task.taskType === 'pickup' && task.orderId && (body.data.intent === 'refuse_pickup' || (!body.data.intent && acceptanceContentSchema.parse(record.content).templateVersion === 'vehicle-acceptance-v1'))) {
        await cancelRentalOrderInTransaction(tx, {
          orderId: task.orderId, actorId: request.user.sub, source: 'pickup_refusal',
          reason: `用户拒绝提车：${body.data.reason}`, allowStatuses: ['ready', 'confirmed']
        })
      }
      return { status: 'disputed', version: record.version }
    }))
  })
}

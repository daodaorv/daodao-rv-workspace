import type { FastifyInstance, FastifyRequest } from 'fastify'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { acceptanceMediaKind, acceptancePaperKind, acceptancePhotoContent, acceptancePhotoDataUrl, saveAcceptancePhoto } from '../services/acceptance-media.js'
import { renderAcceptancePrint } from '../services/acceptance-print.js'
import { acceptanceSignatureSchema } from '../services/acceptance-signature.js'
import { syncFulfillmentOrderAfterTaskCompletion, writeFulfillmentTaskCompletionResult } from '../services/fulfillment-service.js'
import { createHttpError, getAdminDataScope } from './admin-helpers.js'
import { acceptanceAssetIds, acceptanceContentHash, acceptanceContentSchema, acceptanceReadiness, emptyAcceptanceContent } from '../services/vehicle-acceptance-content.js'
import { completeCooperationParkingAcceptance, isCooperationParkingTask } from '../services/cooperation-parking.js'
import { refundWalletOrderPayment } from '../services/wallet-service.js'

const saveSchema = z.object({ expectedVersion: z.number().int().min(0), content: acceptanceContentSchema }).strict()
const openStatuses = ['pending', 'accepted', 'in_progress']
const signingTaskInclude = { order: true, cooperationService: true } as const
type SigningTask = Prisma.FulfillmentTaskGetPayload<{ include: typeof signingTaskInclude }>
const customerIdFor = (task: SigningTask) => task.cooperationService?.signerAccountId ?? task.order?.accountId
const signable = (task: SigningTask) => Boolean(task.order && ['pickup', 'return'].includes(task.taskType) || task.cooperationService && isCooperationParkingTask(task.taskType))
async function assertSigningOrderOpen(tx: Prisma.TransactionClient, task: SigningTask) {
  if (task.cooperationServiceId) {
    await tx.$queryRaw`SELECT \`id\` FROM \`CooperationServiceOrder\` WHERE \`id\` = ${task.cooperationServiceId} FOR UPDATE`
    const service = await tx.cooperationServiceOrder.findUniqueOrThrow({ where: { id: task.cooperationServiceId } })
    if (service.status !== 'in_progress' || !service.signerAccountId) throw createHttpError(409, '合作服务节点已改变，请重新核对')
    return null
  }
  if (!task.orderId) throw createHttpError(409, '该业务的正式签署尚未开放')
  await tx.$queryRaw`SELECT \`id\` FROM \`Order\` WHERE \`id\` = ${task.orderId} FOR UPDATE`
  const order = await tx.order.findUniqueOrThrow({ where: { id: task.orderId } })
  if (!(task.taskType === 'pickup' ? ['ready', 'confirmed'] : ['in_use']).includes(order.status)) throw createHttpError(409, '订单状态不允许当前交接动作')
  return order
}

function ensureAcceptanceEnabled() {
  if (process.env.UNIFIED_ACCEPTANCE_ENABLED !== 'true') throw createHttpError(503, '统一验收功能尚未完成上线验收')
}

async function accessibleTask(app: FastifyInstance, request: FastifyRequest, taskId: string, customer = false) {
  ensureAcceptanceEnabled()
  const task = await app.prisma.fulfillmentTask.findUnique({ where: { id: taskId }, include: { ...signingTaskInclude, hostingOwnerCarApplication: true } })
  if (!task || !['pickup', 'return', 'hosting_verify'].includes(task.taskType) && !isCooperationParkingTask(task.taskType)) throw createHttpError(404, '未找到可验收的订单执行节点')
  if (task.cooperationServiceId && process.env.COOPERATION_MANAGEMENT_ENABLED !== 'true') throw createHttpError(503, '合作业务尚未启用')
  if (task.cooperationServiceId) {
    const actor = await app.prisma.account.findUnique({ where: { id: request.user.sub }, select: { status: true, userType: true } })
    if (!actor || actor.status !== 'active' || actor.userType !== request.user.userType) throw createHttpError(403, '账号已停用或身份已变化，请重新登录')
  }
  if (customer) {
    if (request.user.userType !== 'customer' || customerIdFor(task) !== request.user.sub) throw createHttpError(404, '未找到本人订单验收单')
  } else if (request.user.userType === 'pc_admin') {
    const scope = await getAdminDataScope(app, request)
    const storeId = task.cooperationService?.storeId ?? task.hostingOwnerCarApplication?.storeId ?? (task.taskType === 'return' ? task.order?.returnStoreId : task.order?.pickupStoreId)
    if (scope.type !== 'platform' && (!scope.storeId || scope.storeId !== storeId)) throw createHttpError(404, '未找到可验收的订单执行节点')
  } else if (request.user.userType !== 'mobile_admin' || task.assigneeId !== request.user.sub) {
    throw createHttpError(404, '未找到可验收的订单执行节点')
  }
  if (!task.orderId && !task.hostingOwnerCarApplicationId && !task.cooperationServiceId) throw createHttpError(409, '验收必须关联订单或托管申请')
  return task
}

export async function registerVehicleAcceptanceDraftRoutes(app: FastifyInstance, prefix: '/v1/fulfillment/tasks' | '/v1/tasks') {
  app.post(`${prefix}/:id/acceptance/paper/photos`, { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    await accessibleTask(app, request, id)
    return success(await saveAcceptancePhoto(app, request, id, true))
  })
  app.get(`${prefix}/:id/acceptance/paper/photos/:assetId`, { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id, assetId } = z.object({ id: z.string().min(1), assetId: z.string().min(1) }).parse(request.params)
    await accessibleTask(app, request, id)
    const asset = await app.prisma.fileAsset.findFirst({ where: { id: assetId, kind: acceptancePaperKind(id) } })
    if (!asset) throw createHttpError(404, '纸签资料不存在')
    return reply.header('Cache-Control', 'private, no-store').header('X-Content-Type-Options', 'nosniff').type(asset.mimeType).send(await acceptancePhotoContent(app, asset))
  })
  app.get(`${prefix}/:id/acceptance/paper`, { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    await accessibleTask(app, request, id)
    return success(await app.prisma.vehicleAcceptancePaper.findMany({ where: { acceptance: { taskId: id } }, orderBy: { createdAt: 'desc' }, take: 100 }))
  })
  app.post(`${prefix}/:id/acceptance/paper`, { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const parsed = z.object({ expectedVersion: z.number().int().positive(), contentHash: z.string().regex(/^[a-f0-9]{64}$/), roles: z.array(z.enum(['staff', 'customer'])).min(1).max(2).refine(v => new Set(v).size === v.length), assetIds: z.array(z.string().min(1)).min(1).max(100).refine(v => new Set(v).size === v.length), signedAt: z.string().datetime({ offset: true }), originalLocation: z.string().trim().min(5).max(500), pageCount: z.number().int().min(1).max(100) }).strict().safeParse(request.body)
    if (!parsed.success) throw createHttpError(400, '请完整填写纸签角色、签署时间、全部页面和原件保管位置')
    const body = parsed.data
    if (body.assetIds.length !== body.pageCount || new Date(body.signedAt).getTime() > Date.now()) throw createHttpError(400, '每页必须上传一张清晰照片，签署时间不能晚于现在')
    await accessibleTask(app, request, id)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`FulfillmentTask\` WHERE \`id\` = ${id} FOR UPDATE`
      const task = await tx.fulfillmentTask.findUniqueOrThrow({ where: { id }, include: signingTaskInclude })
      const record = await tx.vehicleAcceptance.findUnique({ where: { taskId: id } })
      if (!record || record.status !== 'awaiting_signatures' || record.version !== body.expectedVersion || record.contentHash !== body.contentHash || !openStatuses.includes(task.status) || !signable(task)) throw createHttpError(409, '待签版本已变化，请核对后重新回传')
      if (request.user.userType === 'mobile_admin' && task.assigneeId !== request.user.sub) throw createHttpError(409, '任务已改派')
      const prior = await tx.vehicleAcceptancePaper.findFirst({ where: { acceptanceId: record.id, version: record.version, status: 'pending' } })
      if (prior) {
        if (prior.submittedById === request.user.sub && JSON.stringify(prior.assetIds) === JSON.stringify(body.assetIds) && JSON.stringify(prior.roles) === JSON.stringify(body.roles) && prior.signedAt.toISOString() === new Date(body.signedAt).toISOString() && prior.originalLocation === body.originalLocation && prior.pageCount === body.pageCount) return prior
        throw createHttpError(409, '当前版本已有待复核纸签，请先处理')
      }
      if (await tx.vehicleAcceptanceSignature.count({ where: { acceptanceId: record.id, version: record.version, role: { in: body.roles } } })) throw createHttpError(409, '所选角色已确认，不得重复提交')
      if (await tx.fileAsset.count({ where: { id: { in: body.assetIds }, kind: acceptancePaperKind(id) } }) !== body.assetIds.length) throw createHttpError(403, '纸签附件不存在或无权引用')
      const paper = await tx.vehicleAcceptancePaper.create({ data: { acceptanceId: record.id, version: record.version, contentHash: record.contentHash, roles: body.roles, assetIds: body.assetIds, signedAt: new Date(body.signedAt), originalLocation: body.originalLocation, pageCount: body.pageCount, submittedById: request.user.sub } })
      await tx.fulfillmentTaskLog.create({ data: { taskId: id, action: 'acceptance_paper_submitted', operatorId: request.user.sub, metadata: { paperId: paper.id, version: record.version, roles: body.roles, pageCount: body.pageCount } } })
      return paper
    }))
  })
  app.post(`${prefix}/:id/acceptance/paper/:paperId/review`, { preHandler: [app.authenticate] }, async request => {
    const { id, paperId } = z.object({ id: z.string().min(1), paperId: z.string().min(1) }).parse(request.params)
    const parsed = z.object({ approved: z.boolean(), note: z.string().trim().min(5).max(1000), checkedAllPages: z.boolean(), checkedSigners: z.boolean(), checkedVersion: z.boolean(), noHandwrittenChanges: z.boolean() }).strict().safeParse(request.body)
    if (!parsed.success) throw createHttpError(400, '请填写复核意见与核验项')
    const body = parsed.data
    if (body.approved && !(body.checkedAllPages && body.checkedSigners && body.checkedVersion && body.noHandwrittenChanges)) throw createHttpError(400, '通过前必须确认全部页面、签署身份、版本与无手工改写')
    await accessibleTask(app, request, id)
    if (request.user.userType !== 'pc_admin') throw createHttpError(403, '纸签复核需由有权限的PC管理人员处理')
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`FulfillmentTask\` WHERE \`id\` = ${id} FOR UPDATE`
      const paper = await tx.vehicleAcceptancePaper.findFirst({ where: { id: paperId, acceptance: { taskId: id } }, include: { acceptance: true } })
      if (!paper) throw createHttpError(404, '纸签回传记录不存在')
      if (paper.submittedById === request.user.sub) throw createHttpError(403, '上传人与复核人必须不同')
      if (paper.status !== 'pending') {
        if (paper.reviewedById === request.user.sub && paper.status === (body.approved ? 'approved' : 'rejected') && paper.reviewNote === body.note) return { status: paper.acceptance.status, paperStatus: paper.status }
        throw createHttpError(409, '该纸签已经复核，不能覆盖')
      }
      if (body.approved) {
        const record = paper.acceptance
        if (record.status !== 'awaiting_signatures' || record.version !== paper.version || record.contentHash !== paper.contentHash) throw createHttpError(409, '原签回版本已失效，请驳回后重新回传')
        const task = await tx.fulfillmentTask.findUniqueOrThrow({ where: { id }, include: signingTaskInclude })
        if (!signable(task) || !customerIdFor(task) || !openStatuses.includes(task.status)) throw createHttpError(409, '订单节点已结束')
        await assertSigningOrderOpen(tx, task)
        const roles = z.array(z.enum(['staff', 'customer'])).parse(paper.roles)
        const assets = z.array(z.string()).parse(paper.assetIds)
        if (assets.length !== paper.pageCount || await tx.fileAsset.count({ where: { id: { in: assets }, kind: acceptancePaperKind(id) } }) !== assets.length) throw createHttpError(409, '纸签页面缺失，不能复核通过')
        if (await tx.vehicleAcceptanceSignature.count({ where: { acceptanceId: record.id, version: record.version, role: { in: roles } } })) throw createHttpError(409, '相关角色已在线确认，请驳回重复纸签资料')
        for (const role of roles) await tx.vehicleAcceptanceSignature.create({ data: { acceptanceId: record.id, version: record.version, contentHash: record.contentHash!, role, actorId: role === 'customer' ? customerIdFor(task)! : paper.submittedById, strokes: [], mode: 'paper', paperId: paper.id } })
      }
      await tx.vehicleAcceptancePaper.update({ where: { id: paper.id }, data: { status: body.approved ? 'approved' : 'rejected', reviewedById: request.user.sub, reviewedAt: new Date(), reviewNote: body.note } })
      await tx.fulfillmentTaskLog.create({ data: { taskId: id, action: 'acceptance_paper_reviewed', operatorId: request.user.sub, note: body.note, metadata: { paperId: paper.id, approved: body.approved, checkedAllPages: body.checkedAllPages, checkedSigners: body.checkedSigners, checkedVersion: body.checkedVersion, noHandwrittenChanges: body.noHandwrittenChanges } } })
      return body.approved ? completeAcceptanceIfReady(tx, id, request.user.sub) : { status: paper.acceptance.status, paperStatus: 'rejected' }
    }))
  })
  app.post(`${prefix}/:id/acceptance/reopen`, { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ expectedVersion: z.number().int().positive(), reason: z.string().trim().min(5).max(1000) }).strict().safeParse(request.body)
    if (!body.success) throw createHttpError(400, '请提交当前版本并说明更正原因（至少5字）')
    await accessibleTask(app, request, id)
    if (request.user.userType !== 'pc_admin') throw createHttpError(403, '更正冻结版本需由有权限的PC管理人员处理')
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`FulfillmentTask\` WHERE \`id\` = ${id} FOR UPDATE`
      const task = await tx.fulfillmentTask.findUniqueOrThrow({ where: { id }, include: signingTaskInclude })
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
    const record = await app.prisma.vehicleAcceptance.findUnique({ where: { taskId: id }, include: { signatures: true } })
    if (!record || !record.contentHash || !['awaiting_signatures', 'completed'].includes(record.status) || record.version !== query.data.version) throw createHttpError(409, '请先冻结当前验收版本后再打印')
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
    const html = renderAcceptancePrint({ format: query.data.format, taskNo: task.taskNo, orderNo: task.cooperationService?.serviceNo ?? task.order?.orderNo ?? '', action: task.taskType, licensePlate: task.cooperationService?.licensePlate ?? vehicle?.licensePlate ?? '', version: record.version, contentHash: record.contentHash, content, photos,
      signatures: record.signatures.filter(s => s.version === record.version && s.contentHash === record.contentHash).map(s => ({ role: s.role, mode: s.mode, paperId: s.paperId, signedAt: s.createdAt.toISOString(), strokes: s.strokes as Array<Array<{x:number;y:number}>> })) })
    return reply.header('Cache-Control', 'private, no-store').send(success({ html, version: record.version, format: query.data.format }))
  })
  app.post(`${prefix}/:id/acceptance/photos`, { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    await accessibleTask(app, request, id)
    return success(await saveAcceptancePhoto(app, request, id))
  })
  app.get(`${prefix}/:id/acceptance/photos/:assetId`, { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id, assetId } = z.object({ id: z.string().min(1), assetId: z.string().min(1) }).parse(request.params)
    await accessibleTask(app, request, id)
    const asset = await app.prisma.fileAsset.findFirst({ where: { id: assetId, kind: acceptanceMediaKind(id) } })
    if (!asset) throw createHttpError(404, '照片不存在或无权访问')
    return reply.header('Cache-Control', 'private, no-store').header('X-Content-Type-Options', 'nosniff').type(asset.mimeType).send(await acceptancePhotoContent(app, asset))
  })
  app.get(`${prefix}/:id/acceptance`, { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const task = await accessibleTask(app, request, id)
    const record = await app.prisma.vehicleAcceptance.findUnique({ where: { taskId: task.id }, include: { signatures: { select: { role: true, version: true } } } })
    const content = record ? acceptanceContentSchema.parse(record.content) : emptyAcceptanceContent()
    const dispute = record?.status === 'disputed' ? await app.prisma.fulfillmentTaskLog.findFirst({ where: { taskId: task.id, action: 'acceptance_refused', metadata: { path: "$.version", equals: record.version } }, orderBy: { createdAt: 'desc' }, select: { note: true } }) : null
    return success({
      taskId: task.id, taskNo: task.taskNo, action: task.taskType,
      orderId: task.orderId, applicationId: task.hostingOwnerCarApplicationId,
      vehicleId: task.order?.vehicleId ?? null,
      record: record ? { id: record.id, version: record.version, status: record.status, contentHash: record.contentHash, content, updatedAt: record.updatedAt, staffSigned: record.signatures.some(s => s.role === 'staff' && s.version === record.version) } : null,
      template: emptyAcceptanceContent(), readiness: acceptanceReadiness(content),
      disputeReason: dispute?.note ?? null,
      editable: openStatuses.includes(task.status) && (!record || record.status === 'draft')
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
        await tx.$queryRaw`SELECT \`id\` FROM \`FulfillmentTask\` WHERE \`id\` = ${task.id} FOR UPDATE`
        const currentTask = await tx.fulfillmentTask.findUniqueOrThrow({ where: { id: task.id } })
        if (!openStatuses.includes(currentTask.status)) throw createHttpError(409, '订单节点已结束，不能修改验收资料')
        if (request.user.userType === 'mobile_admin' && currentTask.assigneeId !== request.user.sub) throw createHttpError(409, '任务已重新指派，请刷新')
        if (task.orderId) {
          const order = await tx.order.findUniqueOrThrow({ where: { id: task.orderId } })
          const statuses = task.taskType === 'pickup' ? ['confirmed', 'ready'] : ['in_use']
          if (!statuses.includes(order.status)) throw createHttpError(409, '订单当前状态不允许执行此验收动作')
        }
        if (task.cooperationServiceId) await assertSigningOrderOpen(tx, task)
        const current = await tx.vehicleAcceptance.findUnique({ where: { taskId: task.id } })
        if (current && current.status !== 'draft') throw createHttpError(409, '已冻结的验收内容不能直接修改')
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
        const content = body.content as Prisma.InputJsonValue
        const saved = current
          ? await tx.vehicleAcceptance.update({ where: { id: current.id }, data: { content, contentHash: hash, version: { increment: 1 }, updatedById: request.user.sub } })
          : await tx.vehicleAcceptance.create({ data: { taskId: task.id, content, contentHash: hash, createdById: request.user.sub, updatedById: request.user.sub } })
        await tx.vehicleAcceptanceRevision.create({ data: { acceptanceId: saved.id, version: saved.version, content, contentHash: hash, actorId: request.user.sub } })
        await tx.fulfillmentTaskLog.create({ data: { taskId: task.id, action: 'acceptance_draft_saved', status: currentTask.status, operatorId: request.user.sub, operatorSource: request.user.userType === 'pc_admin' ? 'admin_console' : 'mobile_admin', note: `统一验收草稿版本${saved.version}`, metadata: { acceptanceId: saved.id, version: saved.version, contentHash: hash } } })
        return saved
      })
      return success({ id: record.id, version: record.version, status: record.status, content: record.content, readiness: acceptanceReadiness(body.content) })
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2034'].includes(error.code)) throw createHttpError(409, '验收资料正在更新，请刷新重试')
      throw error
    }
  })

  app.post(`${prefix}/:id/acceptance/freeze`, { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ expectedVersion: z.number().int().positive() }).strict().safeParse(request.body)
    if (!body.success) throw createHttpError(400, '请提交当前验收版本')
    await accessibleTask(app, request, id)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`FulfillmentTask\` WHERE \`id\` = ${id} FOR UPDATE`
      const task = await tx.fulfillmentTask.findUniqueOrThrow({ where: { id }, include: signingTaskInclude })
      if (!signable(task)) throw createHttpError(409, '该业务的正式签署尚未开放')
      if (!openStatuses.includes(task.status) || (request.user.userType === 'mobile_admin' && task.assigneeId !== request.user.sub)) throw createHttpError(409, '订单节点已变化，请刷新')
      await assertSigningOrderOpen(tx, task)
      const record = await tx.vehicleAcceptance.findUnique({ where: { taskId: id } })
      if (!record || record.version !== body.data.expectedVersion) throw createHttpError(409, '验收版本已变化，请重新核对')
      if (record.status !== 'draft') return { id: record.id, version: record.version, status: record.status, contentHash: record.contentHash }
      const issues = acceptanceReadiness(acceptanceContentSchema.parse(record.content))
      if (issues.length) throw createHttpError(400, issues.join('；'))
      const frozen = await tx.vehicleAcceptance.update({ where: { id: record.id }, data: { status: 'awaiting_signatures', updatedById: request.user.sub } })
      await tx.fulfillmentTaskLog.create({ data: { taskId: id, action: 'acceptance_frozen', operatorId: request.user.sub, metadata: { acceptanceId: record.id, version: record.version, contentHash: record.contentHash } } })
      return { id: frozen.id, version: frozen.version, status: frozen.status, contentHash: frozen.contentHash }
    }))
  })
  app.post(`${prefix}/:id/acceptance/sign`, { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    await accessibleTask(app, request, id)
    return success(await signAcceptance(app, request, id, 'staff'))
  })
}

async function signAcceptance(app: FastifyInstance, request: FastifyRequest, taskId: string, role: 'staff' | 'customer') {
  const parsed = acceptanceSignatureSchema.safeParse(request.body)
  if (!parsed.success) throw createHttpError(400, '请确认完整验收内容并手写有效签名')
  const body = parsed.data
  return app.prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT \`id\` FROM \`FulfillmentTask\` WHERE \`id\` = ${taskId} FOR UPDATE`
    const task = await tx.fulfillmentTask.findUniqueOrThrow({ where: { id: taskId }, include: signingTaskInclude })
    if (!signable(task)) throw createHttpError(409, '该节点当前不可签署')
    if (role === 'customer' && customerIdFor(task) !== request.user.sub) throw createHttpError(404, '验收单不存在')
    if (role === 'staff' && request.user.userType === 'mobile_admin' && task.assigneeId !== request.user.sub) throw createHttpError(409, '任务已改派')
    const record = await tx.vehicleAcceptance.findUnique({ where: { taskId } })
    if (!record || !['awaiting_signatures', 'completed'].includes(record.status) || record.version !== body.expectedVersion || record.contentHash !== body.contentHash) throw createHttpError(409, '签署版本不一致，请重新阅读确认')
    const existing = await tx.vehicleAcceptanceSignature.findUnique({ where: { acceptanceId_version_role: { acceptanceId: record.id, version: record.version, role } } })
    if (existing) {
      if (existing.actorId !== request.user.sub || JSON.stringify(existing.strokes) !== JSON.stringify(body.strokes)) throw createHttpError(409, '该角色已签署，不能覆盖原签名')
      return { status: record.status, version: record.version }
    }
    if (!openStatuses.includes(task.status)) throw createHttpError(409, '该节点当前不可签署')
    await assertSigningOrderOpen(tx, task)
    await tx.vehicleAcceptanceSignature.create({ data: { acceptanceId: record.id, version: record.version, contentHash: body.contentHash, role, actorId: request.user.sub, strokes: body.strokes } })
    await tx.fulfillmentTaskLog.create({ data: { taskId, action: 'acceptance_signed', operatorId: request.user.sub, metadata: { acceptanceId: record.id, version: record.version, role, contentHash: body.contentHash } } })
    return completeAcceptanceIfReady(tx, taskId, request.user.sub)
  })
}

/** 调用者持有任务行锁；线上和纸签复核共用同一事务完成路径。 */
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
        metrics: { acceptanceId: record.id, version: record.version, contentHash: record.contentHash, photos: content.photos, damages: content.damages },
        assetIds: [], issueReports: []
      }
      await writeFulfillmentTaskCompletionResult(tx, { taskId, taskType: task.taskType, taskStatus: 'completed', operatorId: actorId, completionResult })
      if (task.cooperationServiceId) await completeCooperationParkingAcceptance(tx, task.cooperationServiceId, actorId)
      else await syncFulfillmentOrderAfterTaskCompletion(tx, { ...task, order: currentOrder }, '统一车辆验收双方签署完成', completionResult)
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
    const signed = await app.prisma.vehicleAcceptanceSignature.count({ where: { acceptanceId: record.id, version: record.version, role: 'customer' } }) > 0
    const paperEvidence = await app.prisma.vehicleAcceptancePaper.findMany({ where: { acceptanceId: record.id, version: record.version, status: 'approved' }, select: { id: true, assetIds: true, signedAt: true, pageCount: true, roles: true } })
    return success({ taskNo: task.taskNo, action: task.taskType, orderId: task.orderId, version: record.version, contentHash: record.contentHash, content: record.content, status: record.status, signed, paperEvidence })
  })
  app.get('/v1/vehicle-acceptances/:taskId/paper/:paperId/photos/:assetId', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { taskId, paperId, assetId } = z.object({ taskId: z.string().min(1), paperId: z.string().min(1), assetId: z.string().min(1) }).parse(request.params)
    await accessibleTask(app, request, taskId, true)
    const paper = await app.prisma.vehicleAcceptancePaper.findFirst({ where: { id: paperId, status: 'approved', acceptance: { taskId } } })
    if (!paper || !z.array(z.string()).parse(paper.assetIds).includes(assetId)) throw createHttpError(404, '纸签记录不存在')
    const asset = await app.prisma.fileAsset.findFirst({ where: { id: assetId, kind: acceptancePaperKind(taskId) } })
    if (!asset) throw createHttpError(404, '纸签记录不存在')
    return reply.header('Cache-Control', 'private, no-store').header('X-Content-Type-Options', 'nosniff').type(asset.mimeType).send(await acceptancePhotoContent(app, asset))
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
    await accessibleTask(app, request, taskId, true)
    return success(await signAcceptance(app, request, taskId, 'customer'))
  })
  app.post('/v1/vehicle-acceptances/:taskId/refuse', { preHandler: [app.authenticate] }, async request => {
    const { taskId } = z.object({ taskId: z.string().min(1) }).parse(request.params)
    const body = z.object({ expectedVersion: z.number().int().positive(), contentHash: z.string().regex(/^[a-f0-9]{64}$/), reason: z.string().trim().min(5).max(1000) }).strict().safeParse(request.body)
    if (!body.success) throw createHttpError(400, '请说明异议原因（至少5字）')
    await accessibleTask(app, request, taskId, true)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`FulfillmentTask\` WHERE \`id\` = ${taskId} FOR UPDATE`
      const task = await tx.fulfillmentTask.findUniqueOrThrow({ where: { id: taskId }, include: signingTaskInclude })
      const record = await tx.vehicleAcceptance.findUnique({ where: { taskId } })
      if (!openStatuses.includes(task.status) || customerIdFor(task) !== request.user.sub || !record || record.version !== body.data.expectedVersion || record.contentHash !== body.data.contentHash || !['awaiting_signatures', 'disputed'].includes(record.status)) throw createHttpError(409, '验收状态已变化，请刷新；已完成交接请走售后异议流程')
      if (record.status === 'disputed') return { status: record.status, version: record.version }
      await tx.vehicleAcceptance.update({ where: { id: record.id }, data: { status: 'disputed', updatedById: request.user.sub } })
      await tx.fulfillmentTaskLog.create({ data: { taskId, action: 'acceptance_refused', operatorId: request.user.sub, note: body.data.reason, metadata: { acceptanceId: record.id, version: record.version, contentHash: record.contentHash } } })
      if (task.taskType === 'pickup' && task.orderId) {
        await tx.order.update({ where: { id: task.orderId }, data: { status: 'cancelled', inventoryDecisionStatus: 'rejected', inventoryDecisionReason: `用户拒绝提车：${body.data.reason}`, inventoryDecisionAt: new Date() } })
        const order = await tx.order.findUniqueOrThrow({ where: { id: task.orderId } })
        await tx.vehicleLock.updateMany({ where: { orderNo: order.orderNo, releasedAt: null }, data: { releasedAt: new Date() } })
        const payments = await tx.payment.findMany({ where: { orderId: order.id, status: 'success' }, include: { refunds: true } })
        for (const payment of payments) {
          const reserved = payment.refunds.filter(refund => ['pending', 'approved', 'processing', 'succeeded'].includes(refund.status)).reduce((sum, refund) => sum + refund.amount, 0)
          const amount = Math.max(0, payment.amount - reserved)
          if (amount > 0 && payment.paymentMethod === 'balance') {
            await refundWalletOrderPayment(tx, { accountId: order.accountId, orderId: order.id, orderNo: order.orderNo, amount })
            await tx.payment.update({ where: { id: payment.id }, data: { status: 'refunded' } })
          } else if (amount > 0) await tx.paymentRefund.create({ data: { refundNo: `RF${Date.now()}-${payment.id.slice(-8)}`, paymentId: payment.id, paymentNo: payment.paymentNo, orderId: order.id, orderNo: order.orderNo, accountId: order.accountId, amount, reason: `用户拒绝提车：${body.data.reason}`, status: 'pending' } })
        }
        await tx.orderStatusLog.create({ data: { orderId: order.id, status: 'cancelled', message: `用户拒绝提车，订单取消并原路退款：${body.data.reason}` } })
      }
      return { status: 'disputed', version: record.version }
    }))
  })
}

import { createHash } from 'node:crypto'
import { acquireTransactionLock } from '../../lib/transaction-lock.js'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { success } from '../../lib/response.js'
import { createMallInquiry, createMallInquiryInTransaction } from '../../services/mall-reception-service.js'
import { createHttpError, ensureAdminActionPermission } from '../admin-helpers.js'
import { listViewingSlots, validateViewingSlot } from '../../services/mall-viewing-slot-service.js'
import { mallRequestDigest } from '../../services/mall-request-digest.js'
import { persistMultipartUpload } from '../../lib/upload-asset.js'
import { createOssClient, isOssConfigUsable, resolveOssConfig } from '../../services/oss-config-service.js'
import { readOssAssetContent } from '../../services/media-asset-service.js'
import { matchesMediaObjectKey } from '../../lib/media-key.js'

export function matchesMallApplicationAttachmentKey(objectKey: string | null | undefined, applicationId: string, pathPrefix = '') {
  return matchesMediaObjectKey(objectKey, { domain: 'mall', entityId: applicationId, purpose: 'attachment', visibility: 'private' }, pathPrefix)
}

const listingQuery = z.object({
  listingType: z.enum(['new_stock', 'new_preorder', 'used']).optional(),
  storeId: z.string().trim().min(1).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const publicSnapshotSchema = z.object({
  description: z.string().optional(),
  brand: z.string().optional(),
  model: z.string().optional(),
  configuration: z.string().optional(),
  conditionSummary: z.string().optional(),
  mileage: z.number().nonnegative().optional(),
  registrationYear: z.number().int().optional()
})

const publicMedia = (value: unknown) => Array.isArray(value) ? value.flatMap<string | { url: string; alt?: string }>(entry => {
  if (typeof entry === 'string') return [entry]
  const result = z.object({ url: z.string(), alt: z.string().optional() }).safeParse(entry)
  return result.success ? [result.data] : []
}) : []

const publicLead = (lead: { id: string; listingId: string | null; message: string | null; status: string; createdAt: Date; updatedAt: Date }) => ({ id: lead.id, listingId: lead.listingId, message: lead.message, status: lead.status, createdAt: lead.createdAt, updatedAt: lead.updatedAt })

const publicAppointment = (item: { id: string; slotId: string | null; leadId: string | null; listingId: string; storeId: string | null; startsAt: Date; endsAt: Date; status: string; createdAt: Date; updatedAt: Date }) => ({ id: item.id, slotId: item.slotId, leadId: item.leadId, listingId: item.listingId, storeId: item.storeId, startsAt: item.startsAt, endsAt: item.endsAt, status: item.status, createdAt: item.createdAt, updatedAt: item.updatedAt })

const publicListing = (item: any) => ({
  id: item.id,
  listingType: item.listingType,
  title: item.publishedRevision?.title ?? item.title,
  storeId: item.storeId,
  publicSnapshot: publicSnapshotSchema.safeParse(item.publishedRevision?.publicSnapshot ?? item.publicSnapshot).data ?? {},
  media: publicMedia(item.publishedRevision?.media ?? item.media),
  quote: (item.publishedRevision?.quote ?? item.currentQuote) && (item.publishedRevision?.quote ?? item.currentQuote).status === 'published'
    ? { amountCents: (item.publishedRevision?.quote ?? item.currentQuote).amountCents, depositCents: (item.publishedRevision?.quote ?? item.currentQuote).depositCents, validUntil: (item.publishedRevision?.quote ?? item.currentQuote).validUntil }
    : null
})

export async function registerMallRoutes(app: FastifyInstance) {
  app.get('/v1/mall/listings', async request => {
    const query = listingQuery.parse(request.query)
    const where = {
      status: 'published',
      ...(query.listingType ? { listingType: query.listingType } : {}),
      ...(query.storeId ? { storeId: query.storeId } : {})
    }
    const [items, total] = await Promise.all([
      app.prisma.salesListing.findMany({
        where,
        include: { currentQuote: true, publishedRevision: { include: { quote: true } } } as never,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize
      }),
      app.prisma.salesListing.count({ where })
    ])
    return success({ items: items.map(publicListing), total, page: query.page, pageSize: query.pageSize })
  })

  app.get('/v1/mall/listings/:id', async request => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const item = await app.prisma.salesListing.findFirst({ where: { id, status: 'published' }, include: { currentQuote: true, publishedRevision: { include: { quote: true } } } as never })
    if (!item) throw createHttpError(404, '商城车源不存在或已下架')
    return success(publicListing(item))
  })

  app.post('/v1/mall/leads', { preHandler: [app.authenticate] }, async request => {
    const body = z.object({ listingId: z.string().trim().min(1).optional(), message: z.string().trim().max(500).optional() }).strict().parse(request.body)
    const lead = await createMallInquiry(app.prisma, { accountId: request.user.sub, listingId: body.listingId, message: body.message })
    return success(publicLead(lead))
  })

  app.get('/v1/mall/me/leads', { preHandler: [app.authenticate] }, async request => {
    return success((await app.prisma.salesLead.findMany({ where: { accountId: request.user.sub }, orderBy: { createdAt: 'desc' } })).map(publicLead))
  })

  app.get('/v1/mall/listings/:id/viewing-slots', async request => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    return success(await listViewingSlots(app.prisma, id))
  })

  app.post('/v1/mall/viewing-appointments', { preHandler: [app.authenticate] }, async request => {
    const parsed = z.object({ listingId: z.string().trim().min(1), slotId: z.string().trim().min(1), idempotencyKey: z.string().trim().min(8).max(100), leadId: z.string().trim().min(1).optional(), storeId: z.string().trim().min(1).optional(), contact: z.record(z.string(), z.unknown()) }).strict().safeParse(request.body)
    if (!parsed.success) throw createHttpError(400, '预约资料不完整，请刷新页面后重试')
    const body = parsed.data
    const requestDigest = mallRequestDigest({ listingId: body.listingId, slotId: body.slotId, leadId: body.leadId ?? null, storeId: body.storeId ?? null, contact: body.contact })
    const appointment = await app.prisma.$transaction(async tx => {
      await acquireTransactionLock(tx, `mall-booking:${request.user.sub}:${body.idempotencyKey}`)
      const existing = await tx.vehicleViewingAppointment.findUnique({ where: { accountId_idempotencyKey: { accountId: request.user.sub, idempotencyKey: body.idempotencyKey } } })
      if (existing) {
        if (existing.requestDigest !== requestDigest) throw createHttpError(409, '该预约请求标识已用于其他内容，请重新提交')
        return existing
      }
      const listing = await tx.salesListing.findFirst({ where: { id: body.listingId, status: 'published' }, select: { id: true, storeId: true } })
      if (!listing) throw createHttpError(404, '商城车源不存在或已下架')
      if (body.storeId && body.storeId !== listing.storeId) throw createHttpError(400, '请预约车源所在门店')
      const existingLead = body.leadId ? await tx.salesLead.findUnique({ where: { id: body.leadId } }) : null
      if (body.leadId && (!existingLead || existingLead.accountId !== request.user.sub)) throw createHttpError(403, '不能预约其他客户的销售线索')
      if (existingLead && existingLead.listingId !== listing.id) throw createHttpError(400, '销售线索与预约车源不一致')
      if (existingLead && ['won', 'lost'].includes(existingLead.status)) throw createHttpError(409, '该销售线索已结束，请重新发起咨询')
      // Serialize overlapping requests across every listing at the same store.
      const resource = `mall-viewing:${listing.storeId ?? listing.id}`
      await acquireTransactionLock(tx, resource)
      const current = await tx.salesListing.findFirst({ where: { id: listing.id, status: 'published', storeId: listing.storeId }, select: { id: true } })
      if (!current) throw createHttpError(409, '车源状态已变化，请刷新后重新预约')
      const { store, slot } = await validateViewingSlot(tx, body.slotId, listing.id)
      const occupied = await tx.vehicleViewingAppointment.count({ where: { storeId: store.id, status: { in: ['requested', 'confirmed'] }, startsAt: { lt: slot.endsAt }, endsAt: { gt: slot.startsAt } } })
      if (occupied >= store.mallViewingCapacity) throw createHttpError(409, '该门店当前时段预约已满，请选择其他时间')
      const lead = existingLead ?? await createMallInquiryInTransaction(tx, { accountId: request.user.sub, listingId: listing.id, message: '客户预约看车' })
      return tx.vehicleViewingAppointment.create({ data: { accountId: request.user.sub, idempotencyKey: body.idempotencyKey, requestDigest, leadId: lead.id, slotId: slot.id, listingId: listing.id, storeId: store.id, startsAt: slot.startsAt, endsAt: slot.endsAt, contact: body.contact as Prisma.InputJsonValue } })
    })
    return success(publicAppointment(appointment))
  })

  app.get('/v1/mall/me/viewing-appointments', { preHandler: [app.authenticate] }, async request => {
    return success((await app.prisma.vehicleViewingAppointment.findMany({ where: { accountId: request.user.sub }, orderBy: { startsAt: 'desc' } })).map(publicAppointment))
  })

  app.post('/v1/mall/me/viewing-appointments/:id/cancel', { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const appointment = await app.prisma.vehicleViewingAppointment.findFirst({ where: { id, accountId: request.user.sub } })
    if (!appointment) throw createHttpError(404, '看车预约不存在')
    if (appointment.status === 'cancelled') return success(publicAppointment(appointment))
    const result = await app.prisma.vehicleViewingAppointment.updateMany({ where: { id, accountId: request.user.sub, status: { in: ['requested', 'confirmed'] } }, data: { status: 'cancelled' } })
    if (!result.count) throw createHttpError(409, '当前预约状态不允许取消')
    return success(publicAppointment(await app.prisma.vehicleViewingAppointment.findUniqueOrThrow({ where: { id } })))
  })

  app.post('/v1/mall/sell-applications', { preHandler: [app.authenticate] }, async request => {
    const body = z.object({ vehicleId: z.string().trim().min(1).optional(), brandModelText: z.string().trim().max(200).optional(), contact: z.record(z.string(), z.unknown()), vehicleInfo: z.record(z.string(), z.unknown()), storeId: z.string().trim().min(1).optional() }).strict().parse(request.body)
    if (!body.vehicleId && !body.brandModelText) throw createHttpError(400, '请填写车辆或品牌型号资料')
    const application = await app.prisma.$transaction(async tx => {
      if (body.storeId && !await tx.store.findUnique({ where: { id: body.storeId }, select: { id: true } })) throw createHttpError(400, '意向门店不存在')
      if (body.vehicleId) {
        await acquireTransactionLock(tx, `mall-sell:${request.user.sub}:${body.vehicleId}`)
        const vehicle = await tx.vehicle.findUnique({ where: { id: body.vehicleId }, select: { id: true, storeId: true } })
        if (!vehicle) throw createHttpError(400, '提交的车辆不存在')
        if (body.storeId && vehicle.storeId !== body.storeId) throw createHttpError(400, '意向门店必须与车辆所在门店一致')
        const duplicate = await tx.vehicleSaleApplication.findFirst({ where: { accountId: request.user.sub, vehicleId: body.vehicleId, status: { in: ['submitted', 'reviewing'] } }, select: { id: true } })
        if (duplicate) throw createHttpError(409, '该车辆已有待处理的卖车申请，请勿重复提交')
      }
      return tx.vehicleSaleApplication.create({ data: { accountId: request.user.sub, vehicleId: body.vehicleId, brandModelText: body.brandModelText, contact: body.contact as Prisma.InputJsonValue, vehicleInfo: body.vehicleInfo as Prisma.InputJsonValue, imageAssetIds: [] as Prisma.InputJsonValue, storeId: body.storeId } })
    })
    return success(application)
  })

  app.get('/v1/mall/me/sell-applications', { preHandler: [app.authenticate] }, async request => {
    return success(await app.prisma.vehicleSaleApplication.findMany({
      where: { accountId: request.user.sub },
      select: { id: true, status: true, createdAt: true },
      orderBy: { createdAt: 'desc' }
    }))
  })
  app.get('/v1/mall/sell-applications/:applicationId/images/:assetId/content', { preHandler: [app.authenticate] }, async (request, reply) => {
    const params = z.object({ applicationId: z.string().min(1), assetId: z.string().min(1) }).parse(request.params)
    const application = await app.prisma.vehicleSaleApplication.findUnique({ where: { id: params.applicationId }, select: { id: true, accountId: true } })
    if (!application) return reply.status(404).send({ code: 404, message: '卖车申请不存在', data: null })
    let allowed = application.accountId === request.user.sub
    if (!allowed && request.user.userType === 'pc_admin') {
      await ensureAdminActionPermission(app, request, 'mall.consignments.view')
      allowed = true
    }
    if (!allowed) return reply.status(403).send({ code: 403, message: '无权读取卖车申请图片', data: null })
    const reference = await app.prisma.fileAssetReference.findFirst({ where: { assetId: params.assetId, ownerType: 'vehicle_sale_application', ownerId: application.id, field: 'imageAssets', visibility: 'private' }, include: { asset: true } })
    const asset = reference?.asset
    const config = await resolveOssConfig(app.prisma)
    if (!asset || asset.storageProvider !== 'oss' || !asset.objectKey || !matchesMallApplicationAttachmentKey(asset.objectKey, application.id, config.pathPrefix)) return reply.status(404).send({ code: 404, message: '图片资产不存在', data: null })
    const client = createOssClient(config)
    if (!client || !isOssConfigUsable(config)) return reply.status(503).send({ code: 503, message: 'OSS 当前不可用', data: null })
    const content = await readOssAssetContent({ objectKey: asset.objectKey, storage: { get: async key => client.get(key) } })
    reply.header('Content-Type', asset.mimeType).header('Content-Length', content.byteLength).header('Cache-Control', 'private, no-store').header('X-Content-Type-Options', 'nosniff')
    return reply.send(content)
  })
  app.post('/v1/mall/sell-applications/:id/images', { preHandler: [app.authenticate] }, async request => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const accountId = request.user.sub
    const key = request.headers['idempotency-key']
    if (key !== undefined && (typeof key !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(key))) {
      throw createHttpError(400, '图片上传标识无效')
    }
    const maxBytes = 10 * 1024 * 1024
    const receiptWhere = key ? { applicationId_idempotencyKey: { applicationId: id, idempotencyKey: key } } : null
    async function lockApplication(tx: Prisma.TransactionClient) {
      await tx.$queryRaw`SELECT \`id\` FROM \`VehicleSaleApplication\` WHERE \`id\` = ${id} FOR UPDATE`
      const current = await tx.vehicleSaleApplication.findFirst({ where: { id, accountId }, select: { imageAssetIds: true } })
      if (!current) throw createHttpError(404, '卖车申请不存在')
      return Array.isArray(current.imageAssetIds) ? current.imageAssetIds.filter((value): value is string => typeof value === 'string') : []
    }
    function replay(receipt: { digest: string; assetId: string }, digest: string) {
      if (receipt.digest !== digest) throw createHttpError(409, '同一上传标识不能用于不同图片')
      return receipt.assetId
    }
    // 已收图片只读文件核对摘要，不再写入存储。满额也允许重放。
    const known = await app.prisma.$transaction(async tx => {
      const ids = await lockApplication(tx)
      const receipt = receiptWhere && await tx.mallSellImageReceipt.findUnique({ where: receiptWhere })
      if (!receipt && ids.length >= 20) throw createHttpError(400, '卖车资料最多上传20张图片')
      return receipt
    })
    if (known) {
      const part = await request.file({ limits: { fileSize: maxBytes, files: 1 } })
      if (!part) throw createHttpError(400, '缺少上传文件')
      const digest = createHash('sha256').update(await part.toBuffer()).digest('hex')
      return success({ applicationId: id, assetId: replay(known, digest) })
    }
    let digest = ''
    const uploaded = await persistMultipartUpload(app, request, `mall-sell-application-${id}`, {
      mediaOnly: true, imageOnly: true, maxBytes,
      mediaDescriptor: { domain: 'mall', entityId: id, purpose: 'attachment', visibility: 'private' },
      validateFile: ({ buffer }) => { if (key) digest = createHash('sha256').update(buffer).digest('hex') }
    })
    let assetId: string
    try {
      assetId = await app.prisma.$transaction(async tx => {
        const ids = await lockApplication(tx)
        const receipt = receiptWhere && await tx.mallSellImageReceipt.findUnique({ where: receiptWhere })
        if (receipt) return replay(receipt, digest)
        if (ids.length >= 20) throw createHttpError(400, '卖车资料最多上传20张图片')
        await tx.vehicleSaleApplication.update({ where: { id }, data: { imageAssetIds: [...ids, uploaded.id] } })
        await tx.fileAssetReference.create({ data: { assetId: uploaded.id, ownerType: 'vehicle_sale_application', ownerId: id, field: 'imageAssets', purpose: 'attachment', sort: ids.length, visibility: 'private' } })
        if (key) await tx.mallSellImageReceipt.create({ data: { applicationId: id, idempotencyKey: key, digest, assetId: uploaded.id } })
        return uploaded.id
      })
    } catch (error) {
      // 提交响应可能丢失。等待申请锁后复核，核实失败时保留资产，不能误删已绑定内容。
      try {
        const bound = await app.prisma.$transaction(async tx => {
          const ids = await lockApplication(tx)
          return ids.includes(uploaded.id) || !!await tx.fileAssetReference.findFirst({ where: { assetId: uploaded.id } }) ||
            !!await tx.mallSellImageReceipt.findUnique({ where: { assetId: uploaded.id } })
        })
        if (!bound) await uploaded.cleanup?.()
      } catch (cleanupError) { throw new AggregateError([error, cleanupError], '卖车图片绑定或清理结果待核实') }
      throw error
    }
    // 并发同键的另一个请求已提交。本次新建的临时资产未参与绑定。
    if (assetId !== uploaded.id) await uploaded.cleanup?.()
    return success({ applicationId: id, assetId })
  })
}

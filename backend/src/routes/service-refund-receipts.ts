import { createHash, randomUUID } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { Prisma, type ServiceRefundReceipt } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { matchesMediaObjectKey } from '../lib/media-key.js'
import { isActiveUpload } from '../lib/public-upload-policy.js'
import { persistOssAsset, readOssAssetContent } from '../services/media-asset-service.js'
import { createOssClient, resolveOssConfig } from '../services/oss-config-service.js'
import { matchRefund, receiptConflict, refundHistory, verifyRecovery } from '../services/service-refund-recovery.js'
import { createHttpError, getAdminAuthorizationContext } from './admin-helpers.js'

const base = '/v1/finance/service-refund-receipts'
const fields = z.object({ workOrderId: z.string().min(1), refundId: z.string().trim().min(1).max(120),
  bankReference: z.string().trim().min(1).max(120), refundCents: z.number().int().positive().max(2147483647) }).strict()
const params = z.object({ id: z.string().min(1) })
const digest = (data: Buffer) => createHash('sha256').update(data).digest('hex')
const descriptor = (id: string) => ({ domain: 'finance', entityId: id, purpose: 'evidence', visibility: 'private' } as const)
const kind = (id: string) => `service-refund-receipt-${id}`
function requireDifferentVerifier(row: ServiceRefundReceipt, actorId: string) {
  if (row.recordedById === actorId) throw createHttpError(403, '不能核验本人录入的回单，请由另一名有核验权限的财务人员核验')
}
function view(row: ServiceRefundReceipt, actorId: string) {
  const { id, bankReference, recordedAt, verifiedAt, pendingRecoveryCents } = row
  return { id, bankReference, recordedByMe: row.recordedById === actorId, recordedAt, verifiedAt, pendingRecoveryCents, status: verifiedAt ? 'verified' : 'pending' }
}

async function upload(request: FastifyRequest) {
  if (!request.isMultipart()) throw createHttpError(400, '请上传客户银行退款回单原图')
  const values: Record<string, string> = Object.create(null)
  let image: { buffer: Buffer; mimeType: string; filename: string } | undefined
  for await (const part of request.parts({ limits: { files: 1, fields: 3, fileSize: 5 * 1024 * 1024 } })) {
    if (part.type === 'field') {
      if (part.fieldname in values || typeof part.value !== 'string' || part.valueTruncated) throw createHttpError(400, '回单字段无效')
      values[part.fieldname] = part.value
    } else {
      const buffer = await part.toBuffer()
      const png = part.mimetype === 'image/png' && buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
      const jpeg = part.mimetype === 'image/jpeg' && buffer.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))
      if (part.fieldname !== 'file' || image || part.file.truncated || (!png && !jpeg) || isActiveUpload(part.filename, part.mimetype, buffer)) throw createHttpError(400, '请上传不超过5兆的客户退款回单图片')
      image = { buffer, mimeType: part.mimetype, filename: png ? 'receipt.png' : 'receipt.jpg' }
    }
  }
  if (!image || !/^\d+$/.test(values.refundCents ?? '') || 'workOrderId' in values) throw createHttpError(400, '请核对回单和客户退款总额')
  const input = fields.parse({ ...values, workOrderId: params.parse(request.params).id, refundCents: Number(values.refundCents) })
  return { image, input }
}

async function storage(app: FastifyInstance) {
  const config = await resolveOssConfig(app.prisma)
  const client = createOssClient(config)
  if (!client) throw createHttpError(503, '回单存储暂不可用')
  return { client, config }
}

// 即使重新上传了原图，也不能把同工单的分润打款图片当成客户退款回单。
async function rejectPaymentProof(app: FastifyInstance, workOrderId: string, data: Buffer, store: Awaited<ReturnType<typeof storage>>) {
  const rows = await app.prisma.commissionAllocation.findMany({ where: { orderId: workOrderId }, select: { settlementBatchId: true } })
  const kinds = rows.flatMap(row => row.settlementBatchId ? ['commission-settlement-' + row.settlementBatchId] : [])
  if (!kinds.length) return
  const proofs = await app.prisma.fileAsset.findMany({ where: { kind: { in: kinds }, size: data.length }, select: { kind: true, objectKey: true } })
  for (const proof of proofs) {
    const entityId = proof.kind.slice('commission-settlement-'.length)
    if (!proof.objectKey || !matchesMediaObjectKey(proof.objectKey, { domain: 'finance', entityId, purpose: 'transfer-proof', visibility: 'private' }, store.config.pathPrefix)) throw receiptConflict()
    const original = await readOssAssetContent({ objectKey: proof.objectKey, storage: { get: key => store.client.get(key) } })
    if (original.equals(data)) throw createHttpError(409, '分润付款凭证不能作为客户退款回单')
  }
}

async function readReceipt(app: FastifyInstance, id: string) {
  const row = await app.prisma.serviceRefundReceipt.findUnique({ where: { id }, include: { asset: true } })
  if (!row || row.id !== id) throw createHttpError(404, '客户退款回单不存在')
  const { asset } = row
  const { client, config } = await storage(app)
  if (asset.kind !== kind(id) || asset.uploadedBy !== row.recordedById || asset.storageProvider !== 'oss' || !asset.objectKey ||
      !matchesMediaObjectKey(asset.objectKey, descriptor(id), config.pathPrefix)) throw receiptConflict()
  const content = await readOssAssetContent({ objectKey: asset.objectKey, storage: { get: key => client.get(key) } })
  if (digest(content) !== row.digest) throw receiptConflict()
  return { row, content }
}

export function registerServiceRefundReceipts(app: FastifyInstance) {
  async function authorize(request: FastifyRequest, action?: 'record' | 'verify') {
    const context = await getAdminAuthorizationContext(app, request)
    const allowed = (action ? [action] : ['record', 'verify']).some(code => context.permissions.includes(`finance.service_refunds.${code}`))
    if (!allowed || context.dataScope.type !== 'platform') throw createHttpError(403, '没有工单客户退款回单操作权限')
    if (process.env.COMMISSION_MANAGEMENT_ENABLED !== 'true') throw createHttpError(503, '分润管理尚未完成上线验收')
  }
  app.get(base, async request => {
    await authorize(request)
    const { workOrderNo } = z.object({ workOrderNo: z.string().trim().min(1) }).parse(request.query)
    const order = await app.prisma.serviceWorkOrder.findUnique({ where: { workOrderNo }, include: { refundReceipts: true } })
    if (!order || order.workOrderNo !== workOrderNo || order.status !== 'completed') throw createHttpError(404, '未找到已完成的服务工单')
    const history = await refundHistory(app.prisma, order.id)
    return success(history.map(({ refundId, refundCents }) => {
      const row = order.refundReceipts.find(item => item.refundId === refundId)
      return { workOrderNo, workOrderId: order.id, refundId, refundCents, receipt: row ? view(row, request.user.sub) : null }
    }))
  })
  app.get(`${base}/:id/content`, async (request, reply) => {
    await authorize(request)
    const { row, content } = await readReceipt(app, params.parse(request.params).id)
    return reply.header('Cache-Control', 'private, no-store').header('X-Content-Type-Options', 'nosniff').type(row.asset.mimeType).send(content)
  })
  app.post(`${base}/:id`, async request => {
    await authorize(request, 'record')
    const { image, input } = await upload(request)
    const id = randomUUID()
    const actorId = request.user.sub
    const { config, client } = await storage(app)
    await rejectPaymentProof(app, input.workOrderId, image.buffer, { client, config })
    const hash = digest(image.buffer)
    try {
      await persistOssAsset({ ...image, kind: kind(id), descriptor: descriptor(id), uploadedBy: actorId,
        mediaBaseUrl: config.mediaBaseUrl, pathPrefix: config.pathPrefix,
        storage: { put: async (key, data, options) => { await client.put(key, data, options) }, delete: async key => { await client.delete(key) } },
        database: { create: data => app.prisma.$transaction(async tx => {
          const refund = await matchRefund(tx, input)
          const lines = await tx.commissionAllocation.findMany({ where: { orderId: input.workOrderId }, select: { settlementBatchId: true } })
          const batches = await tx.commissionSettlementBatch.findMany({ where: { id: { in: lines.flatMap(line => line.settlementBatchId ? [line.settlementBatchId] : []) } }, select: { paymentReference: true } })
          if (batches.some(batch => batch.paymentReference?.toLowerCase() === input.bankReference.toLowerCase())) throw receiptConflict()
          const asset = await tx.fileAsset.create({ data })
          await tx.serviceRefundReceipt.create({ data: { ...input, id, recordedById: actorId, assetId: asset.id, digest: hash } })
          await tx.adminAuditLog.create({ data: { module: 'finance', action: 'service_refund_receipt.record', targetType: 'service_refund_receipt', targetId: id,
            actorId, after: { ...input, assetId: asset.id, digest: hash, adjustmentAuditId: refund.auditId } } })
          return { ...data, id: asset.id }
        }, { isolationLevel: 'ReadCommitted' }) }
      })
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw createHttpError(409, '该退款、银行流水或回单已登记，请刷新核对')
      throw error
    }
    return success(view(await app.prisma.serviceRefundReceipt.findUniqueOrThrow({ where: { id } }), actorId))
  })
  app.post(`${base}/:id/verify`, async request => {
    await authorize(request, 'verify')
    const { id } = params.parse(request.params)
    const input = fields.parse(request.body)
    const { row, content } = await readReceipt(app, id)
    const actorId = request.user.sub
    requireDifferentVerifier(row, actorId)
    if (!row.verifiedAt) await rejectPaymentProof(app, row.workOrderId, content, await storage(app))
    const result = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM ServiceRefundReceipt WHERE id = ${id} FOR UPDATE`
      const receipt = await tx.serviceRefundReceipt.findUniqueOrThrow({ where: { id } })
      requireDifferentVerifier(receipt, actorId)
      if (receipt.assetId !== row.assetId || receipt.digest !== row.digest || receipt.workOrderId !== input.workOrderId || receipt.refundId !== input.refundId ||
          receipt.refundCents !== input.refundCents || receipt.bankReference !== input.bankReference) throw receiptConflict()
      if (receipt.verifiedAt) return receipt
      const recovery = await verifyRecovery(tx, receipt)
      const updated = await tx.serviceRefundReceipt.update({ where: { id }, data: { verifiedAt: new Date(), verifiedById: actorId, pendingRecoveryCents: recovery.pendingRecoveryCents } })
      await tx.adminAuditLog.create({ data: { module: 'finance', action: 'service_refund_receipt.verify', targetType: 'service_refund_receipt', targetId: id,
        actorId, after: { ...input, ...recovery, recordedById: receipt.recordedById, assetId: receipt.assetId, digest: receipt.digest } } })
      return updated
    }, { isolationLevel: 'ReadCommitted' })
    return success(view(result, actorId))
  })
}

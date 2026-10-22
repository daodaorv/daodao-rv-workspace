import type { FastifyInstance, FastifyRequest } from 'fastify'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import path from 'node:path'
import { createReadStream, existsSync } from 'node:fs'
import { success } from '../lib/response.js'
import { persistMultipartUpload } from '../lib/upload-asset.js'
import { env } from '../config/env.js'
import { createHttpError } from './admin-helpers.js'
import { createOssClient, isOssConfigUsable, resolveOssConfig } from '../services/oss-config-service.js'
import { readOssAssetContent } from '../services/media-asset-service.js'

async function remainingRecovery(tx: Prisma.TransactionClient, id: string) {
  const row = await tx.supplierSettlement.findUnique({ where: { id } })
  if (!row) throw createHttpError(404, '供应商应付不存在')
  const recovered = await tx.supplierSettlementRecovery.aggregate({ where: { settlementId: id, status: 'approved' }, _sum: { amountCents: true } })
  return Math.max(0, row.paidCents - row.approvedCents - (recovered._sum.amountCents ?? 0))
}

export function registerSupplierRecoveryRoutes(app: FastifyInstance, authorize: (request: FastifyRequest) => Promise<void>) {
  const params = z.object({ id: z.string().min(1) })
  const base = '/v1/supplier-settlements/:id'
  app.get(`${base}/recoveries`, { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { id } = params.parse(request.params)
    const rows = await app.prisma.supplierSettlementRecovery.findMany({ where: { settlementId: id }, orderBy: { createdAt: 'desc' } })
    const reversals = await app.prisma.adminAuditLog.findMany({ where: { action: 'supplier.recovery.reverse', targetType: 'supplier_recovery', targetId: { in: rows.map(row => row.id) } }, select: { targetId: true, reason: true, createdAt: true, actorId: true } })
    const byId = new Map(reversals.map(row => [row.targetId, { reason: row.reason, reversedAt: row.createdAt, actorId: row.actorId }]))
    return success(rows.map(row => ({ ...row, reversal: byId.get(row.id) ?? null })))
  })
  app.post(`${base}/recovery-proofs`, { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { id } = params.parse(request.params)
    if (!await app.prisma.supplierSettlement.findUnique({ where: { id }, select: { id: true } })) throw createHttpError(404, '供应商应付不存在')
    const asset = await persistMultipartUpload(app, request, `supplier-recovery-${id}`, { mediaOnly: true, maxBytes: 10 * 1024 * 1024, mediaDescriptor: { domain: 'finance', entityId: id, purpose: 'evidence', visibility: 'private' } })
    return success({ id: asset.id, mimeType: asset.mimeType })
  })
  app.get(`${base}/recovery-proofs/:assetId`, { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request)
    const { id, assetId } = params.extend({ assetId: z.string().min(1) }).parse(request.params)
    const record = await app.prisma.supplierSettlementRecovery.findFirst({ where: { settlementId: id, proofAssetId: assetId }, select: { id: true } })
    const asset = await app.prisma.fileAsset.findFirst({ where: { id: assetId, kind: `supplier-recovery-${id}` } })
    if (!record || !asset) throw createHttpError(404, '退回款凭证不存在')
    if (asset.storageProvider === 'oss' && asset.objectKey) {
      const config = await resolveOssConfig(app.prisma)
      const client = createOssClient(config)
      if (!client || !isOssConfigUsable(config)) throw createHttpError(502, 'OSS 配置不可用')
      const content = await readOssAssetContent({ objectKey: asset.objectKey, storage: { get: key => client.get(key) } })
      return reply.header('Cache-Control', 'private, no-store').header('X-Content-Type-Options', 'nosniff').type(asset.mimeType).send(content)
    }
    const resolved = path.resolve(asset.path)
    if (!resolved.startsWith(path.resolve(env.UPLOAD_BASE_DIR) + path.sep) || !existsSync(resolved)) throw createHttpError(404, '退回款凭证不存在')
    return reply.header('Cache-Control', 'private, no-store').header('X-Content-Type-Options', 'nosniff').type(asset.mimeType).send(createReadStream(resolved))
  })
  app.post(`${base}/recoveries`, { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { id } = params.parse(request.params)
    const body = z.object({ reference: z.string().trim().min(1).max(120), amountCents: z.number().int().positive().max(2147483647), receivedAt: z.string().datetime({ offset: true }), proofAssetId: z.string().min(1), remark: z.string().trim().min(1).max(1000) }).strict().parse(request.body)
    if (new Date(body.receivedAt).getTime() > Date.now()) throw createHttpError(400, '到账时间不能晚于当前时间')
    try {
      return success(await app.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT \`id\` FROM \`SupplierSettlement\` WHERE \`id\` = ${id} FOR UPDATE`
        const existing = await tx.supplierSettlementRecovery.findUnique({ where: { settlementId_reference: { settlementId: id, reference: body.reference } } })
        if (existing) {
          if (existing.status === 'reversed') throw createHttpError(409, '该流水对应记录已冲正，请使用新的可追溯登记编号')
          if (existing.amountCents !== body.amountCents || existing.proofAssetId !== body.proofAssetId || existing.receivedAt.getTime() !== new Date(body.receivedAt).getTime() || existing.remark !== body.remark) throw createHttpError(409, '相同流水号的登记内容不一致')
          return existing
        }
        const globalReference = await tx.supplierSettlementRecovery.findFirst({ where: { reference: body.reference }, select: { settlementId: true } })
        if (globalReference) throw createHttpError(409, '该到账流水已登记到其他供应商应付，不得重复分配')
        if (body.amountCents > await remainingRecovery(tx, id)) throw createHttpError(400, '登记金额超过待追回余额')
        const proof = await tx.fileAsset.findFirst({ where: { id: body.proofAssetId, kind: `supplier-recovery-${id}` }, select: { id: true } })
        if (!proof) throw createHttpError(400, '请上传属于当前应付的到账凭证')
        return tx.supplierSettlementRecovery.create({ data: { ...body, receivedAt: new Date(body.receivedAt), settlementId: id, createdById: request.user.sub } })
      }))
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw createHttpError(409, '流水号或凭证已登记，请核对原记录')
      throw error
    }
  })
  app.post(`${base}/recoveries/:recoveryId/reverse`, { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { id, recoveryId } = params.extend({ recoveryId: z.string().min(1) }).parse(request.params)
    const body = z.object({ reason: z.string().trim().min(1).max(1000) }).strict().parse(request.body)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`SupplierSettlement\` WHERE \`id\` = ${id} FOR UPDATE`
      const recovery = await tx.supplierSettlementRecovery.findFirst({ where: { id: recoveryId, settlementId: id } })
      if (!recovery) throw createHttpError(404, '退回款记录不存在')
      if (recovery.status !== 'approved') throw createHttpError(409, '仅已核销记录可冲正，不能重复冲正')
      await tx.adminAuditLog.create({ data: { module: 'supplier_settlement', action: 'supplier.recovery.reverse', targetType: 'supplier_recovery', targetId: recoveryId, actorId: request.user.sub, reason: body.reason,
        before: { status: recovery.status, settlementId: id, amountCents: recovery.amountCents, reference: recovery.reference, proofAssetId: recovery.proofAssetId, reviewedById: recovery.reviewedById, reviewedAt: recovery.reviewedAt?.toISOString() ?? null }, after: { status: 'reversed' } } })
      return tx.supplierSettlementRecovery.update({ where: { id: recoveryId }, data: { status: 'reversed' } })
    }))
  })
  app.post(`${base}/recoveries/:recoveryId/review`, { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { id, recoveryId } = params.extend({ recoveryId: z.string().min(1) }).parse(request.params)
    const body = z.object({ approved: z.boolean(), reason: z.string().trim().min(1).max(1000) }).strict().parse(request.body)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`SupplierSettlement\` WHERE \`id\` = ${id} FOR UPDATE`
      const recovery = await tx.supplierSettlementRecovery.findFirst({ where: { id: recoveryId, settlementId: id } })
      if (!recovery) throw createHttpError(404, '退回款记录不存在')
      if (recovery.status !== 'pending') throw createHttpError(409, '退回款记录已复核')
      if (body.approved && recovery.amountCents > await remainingRecovery(tx, id)) throw createHttpError(409, '待追回余额已变化，不能超额核销')
      return tx.supplierSettlementRecovery.update({ where: { id: recoveryId }, data: { status: body.approved ? 'approved' : 'rejected', reviewedById: request.user.sub, reviewedAt: new Date(), reviewReason: body.reason } })
    }))
  })
}

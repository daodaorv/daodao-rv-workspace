import type { Prisma, TransferProof } from '@prisma/client'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { BusinessHttpError, createBusinessHttpError as error } from '../lib/http-error.js'
import { matchesMediaObjectKey } from '../lib/media-key.js'
import { success } from '../lib/response.js'
import { lockMediaAssets, runMediaTransaction } from '../services/media-deletion-service.js'
import { readOssAssetContent } from '../services/media-asset-service.js'
import { createOssClient, isOssConfigUsable, resolveOssConfig } from '../services/oss-config-service.js'
import { getAdminAuthorizationContext } from './admin-helpers.js'
import { createAdminAuditLog } from './admin-system.js'

export const confirmedAmountSchema = z.number().int().positive().safe()

export function assertConfirmedAmount(actualAmount: number, confirmedAmount: number) {
  if (actualAmount !== confirmedAmount) {
    throw new BusinessHttpError(409, '企业主订单报价已变更，请刷新后重新确认金额', 'ENTERPRISE_QUOTE_CHANGED')
  }
}

export const enterpriseProofPrefix = 'enterprise:'
const proofKey = (id: string) => enterpriseProofPrefix + id
const asObject = (value: Prisma.JsonValue | undefined): Prisma.JsonObject =>
  value && typeof value === 'object' && !Array.isArray(value) ? value : {}
const freeIds = (value: Prisma.JsonValue) => {
  const ids = asObject(value).freeSubOrderIds
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
}
export function quotedSnapshot(value: Prisma.JsonValue, id: string, isFree: boolean) {
  const ids = new Set(freeIds(value))
  if (isFree) ids.add(id)
  else ids.delete(id)
  return { ...asObject(value), freeSubOrderIds: [...ids] }
}

type Master = {
  id: string; status: string; paymentStatus: string; actualAmount: number; paidAmount: number
  contractSnapshot: Prisma.JsonValue
  enterpriseRequest: { settlementMethod: string } | null
  subOrders: Array<{ id: string; status: string; actualAmount: number; quoteAmount: number }>
}

export function paymentEligibility(master: Master) {
  const free = new Set(freeIds(master.contractSnapshot))
  const active = master.subOrders.filter(sub => !['cancelled', 'refunded'].includes(sub.status))
  const quoted = active.every(sub => sub.actualAmount === sub.quoteAmount &&
    (free.has(sub.id) ? sub.actualAmount === 0 : sub.actualAmount > 0))
  const payable = master.status === 'quoted' && master.paidAmount === 0 && master.actualAmount > 0 && quoted &&
    active.reduce((sum, sub) => sum + sub.actualAmount, 0) === master.actualAmount
  const canPay = payable && master.paymentStatus === 'unpaid'
  const settlementMethod = master.enterpriseRequest?.settlementMethod ?? null
  return { canPay, canSubmitProof: canPay && settlementMethod === 'offline_bank_transfer', settlementMethod }
}

export const paymentRelations = {
  enterpriseRequest: { select: { settlementMethod: true } },
  subOrders: { select: { id: true, status: true, quoteAmount: true, actualAmount: true } }
} as const

function proofSummary(proof: TransferProof) {
  const { id, reviewStatus, remark, reviewRemark, createdAt, reviewedAt } = proof
  return { id, reviewStatus, remark, reviewRemark, createdAt, reviewedAt }
}

export async function enterpriseDetail<T extends Master>(app: FastifyInstance, master: T) {
  const proofs = await app.prisma.transferProof.findMany({ where: { orderNo: proofKey(master.id) }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] })
  const free = new Set(freeIds(master.contractSnapshot))
  return { ...paymentEligibility(master), subOrders: master.subOrders.map(sub => ({ ...sub, isFree: free.has(sub.id) })),
    transferProofs: proofs.map(proofSummary) }
}

async function proofAssets(db: Pick<Prisma.TransactionClient, 'fileAsset' | 'systemConfig'>, master: { id: string; accountId: string }, ids: string[]) {
  const config = await resolveOssConfig(db)
  const assets = await db.fileAsset.findMany({ where: { id: { in: ids }, kind: 'enterprise-transfer-proof',
    uploadedBy: master.accountId, storageProvider: 'oss', mirrorStatus: 'synced' } })
  if (!ids.length || assets.length !== ids.length || assets.some(asset => !asset.objectKey || !matchesMediaObjectKey(asset.objectKey,
    { domain: 'payments', entityId: 'enterprise-' + master.id, purpose: 'transfer-proof', visibility: 'private' }, config.pathPrefix))) {
    throw error(404, '凭证图片不存在或不属于当前主单')
  }
  return { config, assets }
}

export function registerEnterpriseProofSubmission(app: FastifyInstance) {
  app.post('/v1/enterprise-master-orders/:id/transfer-proofs', { preHandler: app.authenticate }, async request => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const { assetIds, remark, confirmedAmount } = z.object({ confirmedAmount: confirmedAmountSchema, assetIds: z.array(z.string().trim().min(1)).min(1).max(9),
      remark: z.string().trim().max(500).optional() }).strict().parse(request.body)
    return success(await runMediaTransaction(app.prisma, async tx => {
      await tx.$queryRaw`SELECT id FROM EnterpriseMasterOrder WHERE id = ${id} FOR UPDATE`
      const master = await tx.enterpriseMasterOrder.findUnique({ where: { id }, include: paymentRelations })
      if (!master || master.accountId !== request.user.sub) throw error(404, '企业主订单不存在')
      assertConfirmedAmount(master.actualAmount, confirmedAmount)
      await lockMediaAssets(tx, assetIds)
      await proofAssets(tx, master, assetIds)
      if (!paymentEligibility(master).canSubmitProof) throw error(409, '主单当前不可送审，请检查报价、支付方式和支付状态')
      const proof = await tx.transferProof.create({ data: { orderNo: proofKey(master.id), assetIds, remark } })
      const snapshot = asObject(master.contractSnapshot)
      await tx.enterpriseMasterOrder.update({ where: { id }, data: { paymentStatus: 'proof_pending',
        contractSnapshot: { ...snapshot, transferAmounts: { ...asObject(snapshot.transferAmounts), [proof.id]: master.actualAmount } } } })
      await createAdminAuditLog({ prisma: tx }, { module: 'enterprise', action: 'enterprise.transfer.submit', actorId: request.user.sub,
        targetType: 'enterprise_transfer_proof', targetId: proof.id, after: { masterOrderId: id, amount: master.actualAmount, reviewStatus: 'pending' } })
      return proofSummary(proof)
    }, { isolationLevel: 'ReadCommitted' }))
  })
}

function lockedAmount(snapshot: Prisma.JsonValue, id: string) {
  const amount = asObject(asObject(snapshot).transferAmounts)[id]
  if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0) throw error(409, '送审金额记录异常，请核查')
  return amount
}

export function registerEnterpriseProofReview(app: FastifyInstance) {
  const authorize = async (request: FastifyRequest) => {
    const { dataScope } = await getAdminAuthorizationContext(app, request, 'payment.review')
    if (dataScope.type !== 'platform') throw error(403, '需要全平台收款审核权限')
  }
  const preHandler = [app.authenticate, authorize]
  const lookup = async (id: string) => {
    const proof = await app.prisma.transferProof.findUnique({ where: { id } })
    if (!proof?.orderNo.startsWith(enterpriseProofPrefix)) throw error(404, '企业凭证不存在')
    return { proof, masterOrderId: proof.orderNo.slice(enterpriseProofPrefix.length) }
  }
  app.get('/v1/enterprise-transfer-proofs', { preHandler }, async request => {
    const { page, pageSize, reviewStatus } = z.object({ page: z.coerce.number().int().positive().default(1),
      pageSize: z.coerce.number().int().min(1).max(50).default(20), reviewStatus: z.enum(['pending', 'approved', 'rejected']).optional() }).strict().parse(request.query)
    const where = { orderNo: { startsWith: enterpriseProofPrefix }, reviewStatus }
    const [proofs, total] = await app.prisma.$transaction([
      app.prisma.transferProof.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
      app.prisma.transferProof.count({ where })
    ])
    const masters = await app.prisma.enterpriseMasterOrder.findMany({ where: { id: { in: proofs.map(p => p.orderNo.slice(enterpriseProofPrefix.length)) } },
      select: { id: true, masterOrderNo: true, contractSnapshot: true } })
    const items = proofs.map(proof => {
      const master = masters.find(row => proofKey(row.id) === proof.orderNo)
      if (!master) throw error(409, '凭证关联的企业主单不存在')
      return { ...proofSummary(proof), assetIds: proof.assetIds, masterOrderId: master.id,
        masterOrderNo: master.masterOrderNo, amount: lockedAmount(master.contractSnapshot, proof.id) }
    })
    return success({ items, total, page, pageSize })
  })
  app.get('/v1/enterprise-transfer-proofs/:id/assets/:assetId/content', { preHandler }, async (request, reply) => {
    const { id, assetId } = z.object({ id: z.string(), assetId: z.string() }).parse(request.params)
    const { proof, masterOrderId } = await lookup(id)
    const master = await app.prisma.enterpriseMasterOrder.findUnique({ where: { id: masterOrderId } })
    if (!master || !Array.isArray(proof.assetIds) || !proof.assetIds.includes(assetId)) throw error(404, '凭证图片不存在')
    const { config, assets: [asset] } = await proofAssets(app.prisma, master, [assetId])
    const client = createOssClient(config)
    if (!client || !isOssConfigUsable(config)) throw error(503, '凭证存储当前不可用')
    const content = await readOssAssetContent({ objectKey: asset.objectKey!, storage: { get: async key => client.get(key) } })
    return reply.header('Cache-Control', 'private, no-store').header('X-Content-Type-Options', 'nosniff').type(asset.mimeType).send(content)
  })
  app.post('/v1/enterprise-transfer-proofs/:id/review', { preHandler }, async request => {
    const { id } = z.object({ id: z.string() }).parse(request.params)
    const remark = z.string().trim().min(1).max(500)
    const body = z.discriminatedUnion('action', [
      z.object({ action: z.literal('approve'), receivedAmount: z.number().int().positive(), remark }).strict(),
      z.object({ action: z.literal('reject'), remark }).strict()
    ]).parse(request.body)
    const { masterOrderId } = await lookup(id)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM EnterpriseMasterOrder WHERE id = ${masterOrderId} FOR UPDATE`
      const master = await tx.enterpriseMasterOrder.findUnique({ where: { id: masterOrderId }, include: paymentRelations })
      const proof = await tx.transferProof.findUnique({ where: { id } })
      if (!master || !proof || proof.orderNo !== proofKey(masterOrderId)) throw error(404, '企业凭证不存在')
      if (master.paymentStatus !== 'proof_pending' || proof.reviewStatus !== 'pending' || master.paidAmount !== 0) throw error(409, '凭证已处理或主单状态已变化')
      const amount = lockedAmount(master.contractSnapshot, id)
      const approved = body.action === 'approve'
      if (approved && (body.receivedAmount !== amount || master.actualAmount !== amount ||
        !paymentEligibility({ ...master, paymentStatus: 'unpaid' }).canSubmitProof)) throw error(409, '实收、锁定应付或当前报价不一致，无法入账')
      const updated = await tx.transferProof.update({ where: { id }, data: { reviewStatus: approved ? 'approved' : 'rejected',
        reviewedAt: new Date(), reviewedById: request.user.sub, reviewRemark: body.remark } })
      await tx.enterpriseMasterOrder.update({ where: { id: masterOrderId }, data: approved
        ? { status: 'paid', paymentStatus: 'paid', paidAmount: amount } : { paymentStatus: 'unpaid' } })
      await createAdminAuditLog({ prisma: tx }, { module: 'enterprise', action: 'enterprise.transfer.' + body.action, actorId: request.user.sub,
        targetType: 'enterprise_transfer_proof', targetId: id, reason: body.remark,
        before: { masterOrderId, amount, reviewStatus: 'pending', paidAmount: 0 },
        after: { masterOrderId, reviewStatus: updated.reviewStatus, paidAmount: approved ? amount : 0 } })
      return proofSummary(updated)
    }))
  })
}

import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import { requireFinanceAccess } from './mobile-access.js'
import { createHttpError } from '../admin-helpers.js'

const campaignSchema = z.object({
  name: z.string().trim().min(1).max(120),
  thresholdCents: z.number().int().positive(),
  rewardType: z.enum(['fixed', 'percentage']),
  rewardCents: z.number().int().positive(),
  rewardCapCents: z.number().int().positive().nullable().optional(),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date().nullable().optional()
}).refine(row => row.rewardType !== 'percentage' || row.rewardCents <= 100, '奖励比例不能超过 100%')
  .refine(row => !row.endsAt || row.endsAt > row.startsAt, '结束时间须晚于开始时间')

export async function registerRechargeCampaignRoutes(app: FastifyInstance, mobile = false) {
  app.get('/v1/finance/wallet-recharge-refunds', { preHandler: app.authenticate }, async request => {
    await requireFinanceAccess(app, request, mobile, 'finance.view')
    const { status, paymentNo, page } = z.object({ status: z.string().max(40).optional(), paymentNo: z.string().max(120).optional(), page: z.coerce.number().int().positive().default(1) }).parse(request.query)
    const where = { businessType: 'wallet', status: status || undefined, payment: paymentNo ? { paymentNo: { contains: paymentNo } } : undefined }
    const [total, rows] = await Promise.all([
      app.prisma.businessOnlineRefund.count({ where }),
      app.prisma.businessOnlineRefund.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 20, skip: (page - 1) * 20,
        select: { id: true, refundNo: true, amount: true, status: true, reason: true, createdAt: true, payment: { select: { paymentNo: true } } } })
    ])
    return success({ refunds: rows.map(({ payment, ...row }) => ({ ...row, paymentNo: payment.paymentNo })), total })
  })
  app.get('/v1/finance/wallet-recharge-campaigns', { preHandler: [app.authenticate] }, async request => {
    await requireFinanceAccess(app, request, mobile, 'finance.view')
    const rows = await app.prisma.walletRechargeCampaign.findMany({ orderBy: [{ startsAt: 'desc' }, { createdAt: 'desc' }] })
    return success(rows)
  })

  app.post('/v1/finance/wallet-recharge-campaigns', { preHandler: [app.authenticate] }, async request => {
    await requireFinanceAccess(app, request, mobile, 'finance.view')
    const body = campaignSchema.parse(request.body)
    const row = await app.prisma.walletRechargeCampaign.create({ data: { name: body.name, thresholdAmount: body.thresholdCents, rewardType: body.rewardType, rewardAmount: body.rewardCents, rewardCap: body.rewardCapCents ?? null, startsAt: body.startsAt, endsAt: body.endsAt ?? null, createdById: request.user.sub } })
    return success(row)
  })

  app.patch('/v1/finance/wallet-recharge-campaigns/:id/status', { preHandler: [app.authenticate] }, async request => {
    await requireFinanceAccess(app, request, mobile, 'finance.view')
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const { status } = z.object({ status: z.enum(['published', 'paused', 'ended']) }).parse(request.body)
    const allowed = { published: ['draft', 'paused'], paused: ['published'], ended: ['paused'] }
    return app.prisma.$transaction(async tx => {
      const updated = await tx.walletRechargeCampaign.updateMany({ where: { id, status: { in: allowed[status] } }, data: { status, ...(status === 'published' ? { approvedById: request.user.sub } : {}) } })
      const row = await tx.walletRechargeCampaign.findUnique({ where: { id } })
      if (!row) throw createHttpError(404, '充值奖励方案不存在')
      if (!updated.count && row.status !== status) throw createHttpError(409, '当前方案状态无法执行此操作')
      return success(row)
    })
  })
}

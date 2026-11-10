import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import { ensurePcAdminUser } from '../admin-helpers.js'

const campaignSchema = z.object({
  name: z.string().trim().min(1).max(120),
  thresholdCents: z.number().int().positive(),
  rewardType: z.enum(['fixed', 'percentage']),
  rewardCents: z.number().int().positive(),
  rewardCapCents: z.number().int().positive().nullable().optional(),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date().nullable().optional()
})

export async function registerRechargeCampaignRoutes(app: FastifyInstance) {
  app.get('/v1/finance/wallet-recharge-campaigns', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    const rows = await app.prisma.walletRechargeCampaign.findMany({ orderBy: [{ startsAt: 'desc' }, { createdAt: 'desc' }] })
    return success(rows)
  })

  app.post('/v1/finance/wallet-recharge-campaigns', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    const body = campaignSchema.parse(request.body)
    const row = await app.prisma.walletRechargeCampaign.create({ data: { name: body.name, thresholdAmount: body.thresholdCents, rewardType: body.rewardType, rewardAmount: body.rewardCents, rewardCap: body.rewardCapCents ?? null, startsAt: body.startsAt, endsAt: body.endsAt ?? null, createdById: request.user.sub } })
    return success(row)
  })

  app.patch('/v1/finance/wallet-recharge-campaigns/:id/status', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const { status } = z.object({ status: z.enum(['draft', 'published', 'paused', 'ended']) }).parse(request.body)
    const existing = await app.prisma.walletRechargeCampaign.findUnique({ where: { id } })
    if (!existing) return { code: 404, message: '充值奖励方案不存在', data: null }
    const row = await app.prisma.walletRechargeCampaign.update({ where: { id }, data: { status, approvedById: status === 'published' ? request.user.sub : existing.approvedById } })
    return success(row)
  })
}

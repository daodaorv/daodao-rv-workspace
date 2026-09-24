import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { buildPagination, createHttpError, ensurePcAdminUser, getAdminDataScope } from './admin-helpers.js'

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}, '日期无效')
export const rentalPriceRuleSchema = z.object({
  name: z.string().trim().min(1).max(100),
  kind: z.enum(['city', 'season', 'custom']),
  amountCents: z.number().int().min(-2147483647).max(2147483647),
  priority: z.number().int().min(0).max(10000),
  startDate: dateKey,
  endDate: dateKey,
  cityId: z.string().trim().min(1).nullable(),
  vehicleIds: z.array(z.string().trim().min(1)).max(1000).transform(ids => [...new Set(ids)]),
  active: z.boolean(),
  reason: z.string().trim().min(1).max(500)
}).strict().superRefine((rule, ctx) => {
  if (rule.endDate < rule.startDate) ctx.addIssue({ code: 'custom', message: '结束日期不得早于开始日期', path: ['endDate'] })
  if (rule.kind === 'city' && !rule.cityId) ctx.addIssue({ code: 'custom', message: '城市系数必须选择城市', path: ['cityId'] })
  if (rule.kind === 'custom' && !rule.vehicleIds.length) ctx.addIssue({ code: 'custom', message: '自定义系数必须选择具体车辆', path: ['vehicleIds'] })
})

export async function registerAdminRentalPricingRoutes(app: FastifyInstance) {
  async function authorize(request: FastifyRequest) {
    ensurePcAdminUser(request)
    // Rules can span stores; scoped operators must not edit shared city/season pricing.
    if ((await getAdminDataScope(app, request)).type !== 'platform') throw createHttpError(403, '跨门店调价规则仅允许平台管理员维护')
  }
  async function validateTargets(input: z.output<typeof rentalPriceRuleSchema>) {
    if (input.cityId && !await app.prisma.city.findUnique({ where: { id: input.cityId } })) throw createHttpError(400, '城市不存在')
    if (input.vehicleIds.length && await app.prisma.vehicle.count({ where: { id: { in: input.vehicleIds } } }) !== input.vehicleIds.length) throw createHttpError(400, '部分车辆不存在')
  }
  app.get('/v1/rental-price-rules', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const query = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    const [total, items] = await Promise.all([
      app.prisma.vehicleRentalPriceRule.count(),
      app.prisma.vehicleRentalPriceRule.findMany({ orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize })
    ])
    return success({ items, pagination: buildPagination({ ...query, total }) })
  })
  app.post('/v1/rental-price-rules', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const input = rentalPriceRuleSchema.parse(request.body)
    await validateTargets(input)
    return success(await app.prisma.vehicleRentalPriceRule.create({ data: { ...input, createdById: request.user.sub } }))
  })
  app.put('/v1/rental-price-rules/:id', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { version, rule } = z.object({ version: z.number().int().positive(), rule: rentalPriceRuleSchema }).strict().parse(request.body)
    await validateTargets(rule)
    const { id } = request.params as { id: string }
    const updated = await app.prisma.$transaction(async tx => {
      const result = await tx.vehicleRentalPriceRule.updateMany({ where: { id, version }, data: { ...rule, version: { increment: 1 } } })
      if (!result.count) throw createHttpError(409, '规则已被修改或不存在，请刷新后重试')
      return tx.vehicleRentalPriceRule.findUniqueOrThrow({ where: { id } })
    })
    return success(updated)
  })
}

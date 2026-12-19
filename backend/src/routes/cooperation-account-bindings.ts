import { cooperationPhoneRequired, hasMainlandMobile } from '../lib/business-phone.js'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { insensitiveWhere } from '../lib/mysql-search.js'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, ensureAdminActionPermission, getAdminDataScope } from './admin-helpers.js'

const accountSelect = { id: true, nickname: true, phone: true, status: true } as const
const bindingSelect = { id: true, accountId: true, status: true, account: { select: accountSelect } } as const
const paramsSchema = z.object({ id: z.string().min(1), bindingId: z.string().min(1).optional() })

async function authorize(app: FastifyInstance, request: FastifyRequest) {
  if (process.env.COOPERATION_MANAGEMENT_ENABLED !== 'true') throw createHttpError(503, '合作业务尚未完成上线验收')
  await ensureAdminActionPermission(app, request, 'cooperation.partners.manage')
  if ((await getAdminDataScope(app, request)).type !== 'platform') throw createHttpError(403, '合作方登录授权由平台授权人员管理')
  const account = await app.prisma.account.findUnique({ where: { id: request.user.sub }, select: { status: true } })
  if (!account || account.status !== 'active') throw createHttpError(403, '当前账号已停用')
  const { id, bindingId } = paramsSchema.parse(request.params)
  if (!await app.prisma.cooperationPartner.findUnique({ where: { id }, select: { id: true } })) throw createHttpError(404, '合作方不存在')
  return { id, bindingId }
}

export async function registerCooperationAccountBindingRoutes(app: FastifyInstance) {
  const base = '/v1/cooperation/partners/:id'
  app.get(base + '/account-options', { preHandler: [app.authenticate] }, async request => {
    const { id } = await authorize(app, request)
    const query = z.object({ keyword: z.string().trim().max(100).default(''), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) }).parse(request.query)
    const where: Prisma.AccountWhereInput = query.keyword ? { OR: [await insensitiveWhere(app.prisma, 'Account', ['nickname'], query.keyword), { phone: { contains: query.keyword } }, { id: query.keyword }] } : {}
    const [accounts, total] = await Promise.all([
      app.prisma.account.findMany({ where, select: { ...accountSelect, cooperationPartnerAccountBinding: { select: { partnerId: true } } }, orderBy: { id: 'asc' }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
      app.prisma.account.count({ where })
    ])
    await app.prisma.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.account_binding.options', actorId: request.user.sub, targetType: 'cooperation_partner', targetId: id } })
    return success({ items: accounts.map(({ cooperationPartnerAccountBinding, ...account }) => ({ ...account, boundPartnerId: cooperationPartnerAccountBinding?.partnerId ?? null })), total, page: query.page, pageSize: query.pageSize })
  })
  app.get(base + '/account-bindings', { preHandler: [app.authenticate] }, async request => {
    const { id } = await authorize(app, request)
    const items = await app.prisma.cooperationPartnerAccountBinding.findMany({ where: { partnerId: id }, select: bindingSelect, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })
    await app.prisma.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.account_binding.list', actorId: request.user.sub, targetType: 'cooperation_partner', targetId: id } })
    return success(items)
  })
  app.post(base + '/account-bindings/batch', { preHandler: [app.authenticate] }, async request => {
    const { id } = await authorize(app, request)
    const { accountIds } = z.object({ accountIds: z.array(z.string().trim().min(1)).min(1).max(100) }).strict().parse(request.body)
    const ids = [...new Set(accountIds)].sort()
    try {
      return success(await app.prisma.$transaction(async tx => {
        // Stable account row locks serialize competing partners, including new bindings.
        await tx.$queryRaw(Prisma.sql`SELECT \`id\` FROM \`Account\` WHERE \`id\` IN (${Prisma.join(ids)}) ORDER BY \`id\` FOR UPDATE`)
        const accounts = await tx.account.findMany({ where: { id: { in: ids } }, select: { phone: true } })
        if (accounts.length !== ids.length) throw createHttpError(400, '所选账号不存在')
        if (accounts.some(account => !hasMainlandMobile(account.phone))) throw createHttpError(400, cooperationPhoneRequired)
        const existing = await tx.cooperationPartnerAccountBinding.findMany({ where: { accountId: { in: ids } } })
        if (existing.some(row => row.partnerId !== id)) throw createHttpError(409, '所选账号已绑定其他合作方')
        const newIds = ids.filter(value => !existing.some(row => row.accountId === value))
        if (newIds.length && await tx.account.count({ where: { id: { in: newIds }, status: 'active' } }) !== newIds.length) throw createHttpError(400, '只能新增绑定有效账号')
        for (const accountId of ids.filter(value => !existing.some(row => row.accountId === value))) {
          await tx.cooperationPartnerAccountBinding.create({ data: { partnerId: id, accountId, createdById: request.user.sub, updatedById: request.user.sub } })
        }
        await tx.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.account_binding.batch', actorId: request.user.sub, targetType: 'cooperation_partner', targetId: id, after: { accountIds: ids } } })
        return tx.cooperationPartnerAccountBinding.findMany({ where: { partnerId: id }, select: bindingSelect, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })
      }))
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2034'].includes(error.code)) throw createHttpError(409, '账号绑定已变更，请刷新重试')
      throw error
    }
  })
  for (const method of ['PATCH', 'DELETE'] as const) {
    app.route({ method, url: base + '/account-bindings/:bindingId', preHandler: [app.authenticate], handler: async request => {
      const { id, bindingId } = await authorize(app, request)
      const body = method === 'PATCH' ? z.object({ status: z.enum(['active', 'inactive']) }).strict().parse(request.body) : null
      return success(await app.prisma.$transaction(async tx => {
        const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT \`id\` FROM \`CooperationPartnerAccountBinding\` WHERE \`id\` = ${bindingId!} AND \`partnerId\` = ${id} FOR UPDATE`
        if (!rows.length) throw createHttpError(404, '登录账号绑定不存在')
        const before = await tx.cooperationPartnerAccountBinding.findUniqueOrThrow({ where: { id: bindingId! } })
        if (body?.status === 'active') {
          const account = await tx.account.findUnique({ where: { id: before.accountId }, select: { status: true, phone: true } })
          if (account?.status !== 'active') throw createHttpError(400, '账号已停用，不能恢复登录授权')
          if (!hasMainlandMobile(account.phone)) throw createHttpError(400, cooperationPhoneRequired)
        }
        const result = body ? await tx.cooperationPartnerAccountBinding.update({ where: { id: bindingId! }, data: { status: body.status, updatedById: request.user.sub }, select: bindingSelect }) : (await tx.cooperationPartnerAccountBinding.delete({ where: { id: bindingId! } }), { deleted: true })
        await tx.adminAuditLog.create({ data: { module: 'cooperation', action: body ? 'cooperation.account_binding.status' : 'cooperation.account_binding.delete', actorId: request.user.sub, targetType: 'cooperation_partner', targetId: id, before: { bindingId: before.id, accountId: before.accountId, status: before.status }, after: body ? { status: body.status } : { deleted: true } } })
        return result
      }))
    } })
  }
}

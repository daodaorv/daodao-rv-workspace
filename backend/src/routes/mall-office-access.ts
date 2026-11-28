import type { FastifyInstance, FastifyRequest } from 'fastify'
import { normalizeRoleValues, resolveRolePermissions } from '../services/system-role-service.js'
import { createHttpError, getAdminAuthorizationContext, resolveDataScope } from './admin-helpers.js'
import { resolveAdminActionCode } from './admin-action-permissions.js'

export async function getMallOfficeScope(app: FastifyInstance, request: FastifyRequest, action?: string) {
  if (!request.url.startsWith('/api/ops/')) return (await getAdminAuthorizationContext(app, request, action)).dataScope
  if (request.user.userType !== 'mobile_admin') throw createHttpError(403, '请使用员工账号')
  const staff = await app.prisma.account.findFirst({ where: { id: request.user.sub, userType: 'mobile_admin', status: 'active' }, select: { roles: true, adminStoreId: true, adminOrganizationId: true } })
  const roles = normalizeRoleValues(staff?.roles)
  const needed = action ?? resolveAdminActionCode(request.method, request.url.slice('/api/ops'.length), request.body)
  if (!staff || !needed || !(await resolveRolePermissions(app.prisma, roles)).includes(needed)) throw createHttpError(403, '当前账号没有此项商城操作权限')
  const scope = resolveDataScope(staff)
  if (scope.type === 'platform' && !roles.some(role => role.code === 'pc_admin')) throw createHttpError(403, '需要平台身份或有效门店绑定')
  if (scope.type === 'store' && !scope.storeId) throw createHttpError(403, '请先配置授权门店')
  if (scope.type === 'store' && (needed.startsWith('mall.consignments.') || needed.startsWith('mall.settlements.'))) throw createHttpError(403, '寄售委托与结算由平台办理')
  return scope
}

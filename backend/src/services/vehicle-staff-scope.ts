import type { FastifyInstance } from 'fastify'
import { createHttpError } from '../routes/admin-helpers.js'
import { rentalStaffStore } from './rental-handoff-scope.js'
import { resolveRolePermissions } from './system-role-service.js'
import { scopedSessionStore, staffScopeRoles } from './staff-scope-roles.js'

export async function vehicleStaffScope(app: FastifyInstance, request: { user: { sub: string; userType?: string; sessionId?: string } }, requireSystemSettings = false) {
  if (request.user.userType !== 'staff') throw createHttpError(403, '请使用员工账号')
  const account = await app.prisma.account.findFirst({ where: { id: request.user.sub, userType: 'staff', status: 'active' }, select: { roles: true, staffScope: true, usesScopedRoleGrants: true } })
  if (!account) throw createHttpError(403, '员工账号不可用')
  const storeId = account.usesScopedRoleGrants ? await scopedSessionStore(app.prisma, request.user.sub, request.user.sessionId)
    : account.staffScope === 'store' ? await rentalStaffStore(app.prisma, request.user.sub, request.user.sessionId) : null
  const scope = storeId ? 'store' : account.staffScope
  const roles = await staffScopeRoles(app.prisma, request.user.sub, account, scope, storeId)
  const permissions = await resolveRolePermissions(app.prisma, roles, scope)
  if (!permissions.includes('vehicles.manage')) throw createHttpError(403, '没有车辆档案权限')
  if (requireSystemSettings && !permissions.includes('system.settings.manage')) throw createHttpError(403, '没有系统设置管理权限')
  if (scope === 'headquarters') return { scopeType: 'platform', storeId: null, cityId: null, where: {} }
  if (!storeId) throw createHttpError(403, '请选择已获授权的工作门店')
  return { scopeType: 'store', storeId, cityId: null, where: { storeId } }
}

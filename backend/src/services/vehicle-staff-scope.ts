import type { FastifyInstance } from 'fastify'
import { normalizeRoleValues, resolveRolePermissions } from './system-role-service.js'
import { createHttpError } from '../routes/admin-helpers.js'

export async function vehicleStaffScope(app: FastifyInstance, request: { user: { sub: string; userType?: string } }, requireSystemSettings = false) {
  if (request.user.userType !== 'mobile_admin') throw createHttpError(403, '请使用移动管理员工账号')
  const staff = await app.prisma.account.findFirst({
    where: { id: request.user.sub, userType: 'mobile_admin', status: 'active' },
    select: { roles: true, adminStoreId: true, adminOrganizationId: true }
  })
  if (!staff) throw createHttpError(403, '员工账号不可用')
  const roles = normalizeRoleValues(staff.roles)
  const permissions = await resolveRolePermissions(app.prisma, roles)
  if (!permissions.includes('vehicles.manage')) throw createHttpError(403, '没有车辆档案权限')
  if (requireSystemSettings && !permissions.includes('system.settings.manage')) throw createHttpError(403, '没有系统设置管理权限')
  if (roles.some(role => role.code === 'pc_admin')) return { scopeType: 'platform', storeId: null, cityId: null, where: {} }
  if (!staff.adminStoreId) throw createHttpError(403, '当前账号未绑定门店')
  return { scopeType: 'store', storeId: staff.adminStoreId, cityId: staff.adminOrganizationId, where: {
    storeId: staff.adminStoreId, ...(staff.adminOrganizationId ? { store: { cityId: staff.adminOrganizationId } } : {})
  } }
}

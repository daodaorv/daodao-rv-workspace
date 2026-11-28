import type { FastifyInstance, FastifyRequest } from 'fastify'
import { normalizeRoleValues, resolveRolePermissions } from '../../services/system-role-service.js'
import { createHttpError, getAdminAuthorizationContext } from '../admin-helpers.js'

type StaffRequest = { user: { sub: string; userType?: string } }

async function getAftersaleStaff(app: FastifyInstance, request: StaffRequest, permission: string) {
  if (request.user.userType !== 'mobile_admin') throw createHttpError(403, '请使用员工账号')
  const staff = await app.prisma.account.findFirst({
    where: { id: request.user.sub, userType: 'mobile_admin', status: 'active' },
    select: { roles: true, adminStoreId: true, adminOrganizationId: true }
  })
  const roles = normalizeRoleValues(staff?.roles)
  if (!staff || !(await resolveRolePermissions(app.prisma, roles)).includes(permission)) {
    throw createHttpError(403, '当前账号没有此项售后权限')
  }
  return { staff, roles }
}

export async function getMobileAftersaleReadScope(app: FastifyInstance, request: FastifyRequest) {
  const { staff } = await getAftersaleStaff(app, request, 'orders.aftersale.view')
  if (!staff.adminStoreId) throw createHttpError(403, '当前员工未绑定门店')
  return { id: staff.adminStoreId, cityId: staff.adminOrganizationId ?? undefined }
}

export async function aftersaleOfficeOrderScope(app: FastifyInstance, request: FastifyRequest, mobile: boolean, permission: string, platformOnly = false) {
  if (!mobile) {
    const { dataScope } = await getAdminAuthorizationContext(app, request, permission)
    if (dataScope.type === 'platform') return {}
    if (platformOnly || !dataScope.storeId) throw createHttpError(403, '当前账号没有该业务范围的办理权限')
    return { order: { OR: [{ pickupStoreId: dataScope.storeId }, { returnStoreId: dataScope.storeId }] } }
  }
  return mobileAftersaleOrderScope(app, request, permission, platformOnly)
}

export async function mobileAftersaleOrderScope(app: FastifyInstance, request: StaffRequest, permission: string, platformOnly = false) {
  const { staff, roles } = await getAftersaleStaff(app, request, permission)
  if (roles.some(role => role.code === 'pc_admin')) return {}
  if (platformOnly || !staff.adminStoreId) throw createHttpError(403, '当前员工没有该业务范围的办理权限')
  return { order: { OR: [{ pickupStoreId: staff.adminStoreId }, { returnStoreId: staff.adminStoreId }] } }
}

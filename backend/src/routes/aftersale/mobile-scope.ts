import type { FastifyInstance, FastifyRequest } from 'fastify'
import { rentalStaffStore } from '../../services/rental-handoff-scope.js'
import { resolveRolePermissions } from '../../services/system-role-service.js'
import { scopedSessionStore, staffScopeRoles } from '../../services/staff-scope-roles.js'
import { createHttpError, getAdminAuthorizationContext } from '../admin-helpers.js'

type StaffRequest = { user: { sub: string; userType?: string; sessionId?: string } }

async function getAftersaleStaff(app: FastifyInstance, request: StaffRequest, permission: string) {
  if (request.user.userType !== 'staff') throw createHttpError(403, '请使用员工账号')
  const staff = await app.prisma.account.findFirst({
    where: { id: request.user.sub, userType: 'staff', status: 'active' },
    select: { roles: true, staffScope: true, usesScopedRoleGrants: true }
  })
  if (!staff) throw createHttpError(403, '当前员工账号不可用')
  const storeId = staff.usesScopedRoleGrants ? await scopedSessionStore(app.prisma, request.user.sub, request.user.sessionId)
    : staff.staffScope === 'store' ? await rentalStaffStore(app.prisma, request.user.sub, request.user.sessionId) : null
  const scope = storeId ? 'store' : staff.staffScope
  const roles = await staffScopeRoles(app.prisma, request.user.sub, staff, scope, storeId)
  if (!(await resolveRolePermissions(app.prisma, roles, scope)).includes(permission)) {
    throw createHttpError(403, '当前账号没有此项售后权限')
  }
  return { scope, storeId }
}

export async function getMobileAftersaleReadScope(app: FastifyInstance, request: FastifyRequest) {
  const { dataScope } = await getAdminAuthorizationContext(app, request, 'orders.aftersale.view')
  if (dataScope.type !== 'store' || !dataScope.storeId) throw createHttpError(403, '请选择已获授权的工作门店')
  return { id: dataScope.storeId, cityId: dataScope.organizationId ?? undefined }
}

export async function aftersaleOfficeOrderScope(app: FastifyInstance, request: FastifyRequest, _mobile: boolean, permission: string, platformOnly = false) {
  const { dataScope } = await getAdminAuthorizationContext(app, request, permission)
  if (dataScope.type === 'platform') return {}
  if (platformOnly || !dataScope.storeId) throw createHttpError(403, '当前账号没有该业务范围的办理权限')
  return { order: { OR: [{ pickupStoreId: dataScope.storeId }, { returnStoreId: dataScope.storeId }] } }
}

export async function mobileAftersaleOrderScope(app: FastifyInstance, request: StaffRequest, permission: string, platformOnly = false) {
  const { scope, storeId } = await getAftersaleStaff(app, request, permission)
  if (scope === 'headquarters') return {}
  if (platformOnly || !storeId) throw createHttpError(403, '当前员工没有该业务范围的办理权限')
  return { order: { OR: [{ pickupStoreId: storeId }, { returnStoreId: storeId }] } }
}

export async function requireAftersaleStore(app: FastifyInstance, request: FastifyRequest, permission: string) {
  const { dataScope } = await getAdminAuthorizationContext(app, request, permission)
  if (dataScope.type !== 'store' || !dataScope.storeId) throw createHttpError(403, '请选择已获授权的工作门店')
  return dataScope.storeId
}

import { canHandleParkingCustody, parkingCustodyPermission } from '../services/static-parking-access.js'
import { canManageHostingCosts, hostingCostManage } from '../services/hosting-cost-access.js'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { createBusinessHttpError } from '../lib/http-error.js'
import type { Prisma } from '@prisma/client'
import { normalizeRoleValues, resolveRolePermissions } from '../services/system-role-service.js'
import { requireActiveCooperationPartner, partnerSelfPermissions } from '../services/cooperation-partner-identity-service.js'

export function centsToYuan(value: number) {
  return Number((value / 100).toFixed(2))
}

export function createHttpError(statusCode: number, message: string) {
  return createBusinessHttpError(statusCode, message)
}

export function ensurePcAdminUser(request: { user: { userType: string } }) {
  if (request.user.userType !== 'pc_admin') {
    throw createHttpError(403, 'pc admin permission required')
  }
}

export interface AdminDataScopeContext {
  type: 'platform' | 'store'
  storeId: string | null
  organizationId: string | null
}

interface AdminAuthorizationContext {
  roles: Array<{ id: number; code: string; name: string; type: string }>
  permissions: string[]
  dataScope: AdminDataScopeContext
}

export function resolveDataScope(input: {
  roles: unknown
  adminStoreId?: string | null
  adminOrganizationId?: string | null
}): AdminDataScopeContext {
  const roles = normalizeRoleValues(input.roles)
  const roleCodes = new Set(roles.map((role) => role.code))

  if (roleCodes.has('pc_admin')) {
    return { type: 'platform', storeId: null, organizationId: null }
  }

  if (roleCodes.has('store_operator') || input.adminStoreId) {
    return {
      type: 'store',
      storeId: input.adminStoreId ?? null,
      organizationId: input.adminOrganizationId ?? null
    }
  }

  return { type: 'platform', storeId: null, organizationId: null }
}

async function createPermissionDeniedAuditLog(
  app: FastifyInstance,
  request: FastifyRequest,
  input: {
    reason: string
    targetType: string
    targetId?: string | null
    metadata?: Prisma.InputJsonValue
  }
) {
  await app.prisma.adminAuditLog.create({
    data: {
      module: 'system',
      action: 'system.permission.denied',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: input.targetType,
      targetId: input.targetId ?? undefined,
      reason: input.reason,
      metadata: input.metadata
    }
  }).catch(() => undefined)
}

export async function getAdminAuthorizationContext(
  app: FastifyInstance,
  request: FastifyRequest,
  actionCode?: string
): Promise<AdminAuthorizationContext> {
  if (actionCode && partnerSelfPermissions.some(action => action === actionCode)) {
    await requireActiveCooperationPartner(app.prisma, request.user.sub)
    return { roles: [], permissions: [...partnerSelfPermissions], dataScope: { type: 'store', storeId: null, organizationId: null } }
  }
  ensurePcAdminUser(request)

  const account = await app.prisma.account.findUnique({
    where: { id: request.user.sub },
    select: {
      userType: true,
      status: true,
      roles: true,
      adminStoreId: true,
      adminOrganizationId: true
    }
  })

  if (account && account.userType !== 'pc_admin') {
    await createPermissionDeniedAuditLog(app, request, {
      reason: 'pc admin permission required',
      targetType: 'admin_route',
      metadata: { actionCode: actionCode ?? null }
    })
    throw createHttpError(403, 'pc admin permission required')
  }

  const roles = normalizeRoleValues(account?.roles ?? request.user.roles)
  const permissions = await resolveRolePermissions(app.prisma, roles)
  if (account && canManageHostingCosts(account)) permissions.push(hostingCostManage)
  if (account && canHandleParkingCustody(account)) permissions.push(parkingCustodyPermission)
  if (actionCode && !permissions.includes(actionCode)) {
    await createPermissionDeniedAuditLog(app, request, {
      reason: 'admin action permission required',
      targetType: 'admin_action',
      targetId: actionCode,
      metadata: {
        actionCode,
        permissions,
        roles: roles.map((role) => role.code)
      }
    })
    throw createHttpError(403, 'admin action permission required')
  }

  return {
    roles,
    permissions,
    dataScope: resolveDataScope({
      roles,
      adminStoreId: account?.adminStoreId ?? null,
      adminOrganizationId: account?.adminOrganizationId ?? null
    })
  }
}

export async function ensurePlatformStaffPermission(app: FastifyInstance, request: { user: { sub: string; userType?: string } }, action: string) {
  if (request.user.userType !== 'mobile_admin') throw createHttpError(403, '请使用员工账号')
  const account = await app.prisma.account.findFirst({
    where: { id: request.user.sub, userType: 'mobile_admin', status: 'active' }, select: { roles: true }
  })
  const roles = normalizeRoleValues(account?.roles)
  if (!roles.some(role => role.code === 'pc_admin') || !(await resolveRolePermissions(app.prisma, roles)).includes(action)) {
    throw createHttpError(403, '当前账号没有平台操作权限')
  }
}

export async function ensureAdminActionPermission(
  app: FastifyInstance,
  request: FastifyRequest,
  actionCode: string
) {
  await getAdminAuthorizationContext(app, request, actionCode)
}

export async function getAdminDataScope(app: FastifyInstance, request: FastifyRequest) {
  const context = await getAdminAuthorizationContext(app, request)
  return context.dataScope
}

export function applyAdminStoreScopeToWhere<T extends { storeId?: unknown }>(
  where: T,
  scope: AdminDataScopeContext
): T {
  if (scope.type === 'platform') {
    return where
  }

  const requestedStoreId = typeof where.storeId === 'string' ? where.storeId : null

  return {
    ...where,
    storeId: requestedStoreId && requestedStoreId !== scope.storeId
      ? '__admin_scope_denied__'
      : scope.storeId ?? '__admin_scope_denied__'
  }
}

export async function ensureAdminStoreScope(
  app: FastifyInstance,
  request: FastifyRequest,
  scope: AdminDataScopeContext,
  target: {
    actionCode: string
    targetType: string
    targetId: string
    storeId: string | null
    organizationId?: string | null
  }
) {
  if (scope.type === 'platform') {
    return
  }

  const storeMatches = Boolean(scope.storeId && target.storeId === scope.storeId)
  const organizationMatches = !scope.organizationId || target.organizationId === scope.organizationId
  if (storeMatches && organizationMatches) {
    return
  }

  await createPermissionDeniedAuditLog(app, request, {
    reason: 'admin data scope denied',
    targetType: target.targetType,
    targetId: target.targetId,
    metadata: {
      actionCode: target.actionCode,
      dataScopeType: scope.type,
      allowedStoreId: scope.storeId,
      allowedOrganizationId: scope.organizationId,
      deniedStoreId: target.storeId,
      deniedOrganizationId: target.organizationId ?? null
    }
  })
  throw createHttpError(403, 'admin data scope denied')
}

export function buildPagination(input: { page: number; pageSize: number; total: number }) {
  return {
    current: input.page,
    pageSize: input.pageSize,
    total: input.total,
    pages: input.total === 0 ? 0 : Math.ceil(input.total / input.pageSize)
  }
}

export function toIsoString(value?: Date | null) {
  return value ? value.toISOString() : null
}

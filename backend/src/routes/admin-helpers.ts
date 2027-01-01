import type { FastifyInstance, FastifyRequest } from 'fastify'
import { createBusinessHttpError } from '../lib/http-error.js'
import type { Prisma } from '@prisma/client'
import { channelDiffManage, resolveRolePermissions } from '../services/system-role-service.js'
import { scopedSessionStore, staffScopeRoles } from '../services/staff-scope-roles.js'
import { rentalStaffStore } from '../services/rental-handoff-scope.js'
import { requireActiveCooperationPartner, partnerSelfPermissions } from '../services/cooperation-partner-identity-service.js'

export function centsToYuan(value: number) {
  return Number((value / 100).toFixed(2))
}

export function createHttpError(statusCode: number, message: string) {
  return createBusinessHttpError(statusCode, message)
}

export function ensurePcAdminUser(request: { user: { userType: string; staffScope?: string | null } }) {
  if (request.user.userType !== 'staff' || request.user.staffScope !== 'headquarters') {
    throw createHttpError(403, '此操作需要总部员工权限')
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
  staffScope?: string | null
  adminStoreId?: string | null
  adminOrganizationId?: string | null
}): AdminDataScopeContext {
  if (input.staffScope === 'headquarters') {
    return { type: 'platform', storeId: null, organizationId: null }
  }

  if (input.staffScope === 'store' && input.adminStoreId) {
    return {
      type: 'store',
      storeId: input.adminStoreId ?? null,
      organizationId: input.adminOrganizationId ?? null
    }
  }

  throw createHttpError(403, '请先选择已获授权的工作门店')
}

export async function createPermissionDeniedAuditLog(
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
  if (request.user.userType !== 'staff') throw createHttpError(403, '请使用员工账号')

  const account = await app.prisma.account.findUnique({
    where: { id: request.user.sub },
    select: {
      userType: true,
      status: true,
      roles: true,
      usesScopedRoleGrants: true,
      staffScope: true,
      adminStoreId: true,
      adminOrganizationId: true
    }
  })

  if (!account || account.userType !== 'staff' || account.status !== 'active') {
    await createPermissionDeniedAuditLog(app, request, {
      reason: 'pc admin permission required',
      targetType: 'admin_route',
      metadata: { actionCode: actionCode ?? null }
    })
    throw createHttpError(403, '当前员工账号不可用')
  }

  let storeId: string | null = null
  if (account.usesScopedRoleGrants) {
    storeId = await scopedSessionStore(app.prisma, request.user.sub, request.user.sessionId)
  } else if (account.staffScope === 'store') storeId = await rentalStaffStore(app.prisma, request.user.sub, request.user.sessionId)
  const effectiveScope = storeId ? 'store' : account.staffScope
  const roles = await staffScopeRoles(app.prisma, request.user.sub, account, effectiveScope, storeId)
  const permissions = await resolveRolePermissions(app.prisma, roles, effectiveScope)
  const ossTest = actionCode === 'system.settings.manage' && request.method === 'POST' &&
    request.routeOptions.url?.endsWith('/media-library/oss/test-connection')
  if (actionCode && (!permissions.includes(actionCode) || (ossTest && effectiveScope !== 'headquarters'))) {
    await createPermissionDeniedAuditLog(app, request, {
      reason: 'admin action permission required',
      targetType: 'admin_action',
      targetId: actionCode,
      metadata: {
        actionCode,
        ...(ossTest || [channelDiffManage, 'orders.aftersale.resolutions.manage', 'orders.aftersale.expenses.review', 'vehicles.manage'].includes(actionCode) ? { method: request.method, path: request.url.split('?')[0] } : {}),
        permissions,
        roles: roles.map((role) => role.code)
      }
    })
    throw createHttpError(403, ossTest ? '没有系统设置管理权限' : 'admin action permission required')
  }

  return {
    roles,
    permissions,
    dataScope: resolveDataScope({
      roles,
      staffScope: effectiveScope,
      adminStoreId: storeId,
      adminOrganizationId: account?.adminOrganizationId ?? null
    })
  }
}

// A temporary switch to a store session does not revoke headquarters eligibility.
export async function hasPlatformStaffPermission(db: Prisma.TransactionClient, accountId: string, action: string | readonly string[], session?: { sessionId?: string }) {
  const account = await db.account.findFirst({
    where: { id: accountId, userType: 'staff', staffScope: 'headquarters', status: 'active' }, select: { roles: true, usesScopedRoleGrants: true }
  })
  if (!account) return false
  if (session && account.usesScopedRoleGrants && await scopedSessionStore(db, accountId, session.sessionId)) throw createHttpError(403, '请先切换到总部工作台')
  const roles = await staffScopeRoles(db, accountId, account, 'headquarters', null)
  const permissions = await resolveRolePermissions(db, roles)
  return typeof action === 'string' ? permissions.includes(action) : action.some(code => permissions.includes(code))
}

export async function ensurePlatformStaffPermission(app: FastifyInstance, request: { user: { sub: string; userType?: string; sessionId?: string } }, action: string | readonly string[]) {
  if (request.user.userType !== 'staff') throw createHttpError(403, '请使用员工账号')
  if (!await hasPlatformStaffPermission(app.prisma, request.user.sub, action, request.user)) {
    throw createHttpError(403, '当前账号没有平台操作权限')
  }
}

export async function ensureAdminActionPermission(
  app: FastifyInstance,
  request: FastifyRequest,
  actionCode: string
) {
  if (actionCode === 'finance.view' && request.method === 'GET' && /^\/api\/admin\/v1\/finance\/guarantees\/?(?:\?|$)/.test(request.url)) {
    const context = await getAdminAuthorizationContext(app, request)
    if (context.dataScope.type === 'store' && context.permissions.includes('finance.guarantees.manage')) return
  }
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

import type { Prisma } from '@prisma/client'
import { normalizeRoleValues } from './system-role-service.js'
import { createBusinessHttpError } from '../lib/http-error.js'

export async function scopedSessionStore(db: Pick<Prisma.TransactionClient, 'session'>, accountId: string, sessionId?: string) {
  const session = sessionId && await db.session.findFirst({ where: { id: sessionId, accountId, revokedAt: null, expiresAt: { gt: new Date() } }, select: { currentStoreId: true, account: { select: { staffStores: { select: { storeId: true } } } } } })
  if (!session || (session.currentStoreId && !session.account.staffStores.some(s => s.storeId === session.currentStoreId))) throw createBusinessHttpError(403, '当前工作范围已失效，请重新选择')
  return session.currentStoreId
}

export async function staffScopeRoles(db: Pick<Prisma.TransactionClient, 'staffStoreRoleGrant' | 'staffHeadquartersRoleGrant'>,
  accountId: string, account: { roles: unknown; usesScopedRoleGrants: boolean }, scope: string | null, storeId: string | null) {
  const catalog = normalizeRoleValues(account.roles)
  if (!account.usesScopedRoleGrants) return catalog
  const select = { roleCode: true } as const
  const grants = scope === 'store' && storeId ? await db.staffStoreRoleGrant.findMany({ where: { accountId, storeId }, select })
    : scope === 'headquarters' ? await db.staffHeadquartersRoleGrant.findMany({ where: { accountId }, select }) : []
  const codes = new Set(grants.map(grant => grant.roleCode))
  return catalog.filter(role => codes.has(role.code))
}

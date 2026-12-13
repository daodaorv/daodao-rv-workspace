import type { Prisma, PrismaClient } from '@prisma/client'
import { resolveRolePermissions } from './system-role-service.js'
import { scopedSessionStore, staffScopeRoles } from './staff-scope-roles.js'

export const RENTAL_HANDOFF_TYPES = ['pickup', 'return']

type TaskScope = {
  taskType: string
  assigneeId: string | null
  cooperationServiceId?: string | null
  intake?: { storeId: string } | null
  order?: { pickupStoreId: string; returnStoreId: string } | null
}

type ScopeDatabase = Pick<PrismaClient, 'session'>
type TaskPermissionDatabase = ScopeDatabase & Pick<PrismaClient, 'account' | 'adminRolePermission' | 'staffStoreRoleGrant' | 'staffHeadquartersRoleGrant'>

export async function rentalStaffStore(db: ScopeDatabase, actorId: string, sessionId?: string) {
  if (!sessionId) return null
  const session = await db.session.findFirst({
    where: {
      id: sessionId, accountId: actorId, revokedAt: null, expiresAt: { gt: new Date() },
      account: { userType: 'staff', status: 'active', OR: [{ staffScope: 'store' }, { usesScopedRoleGrants: true }] }
    },
    select: { currentStoreId: true, account: { select: { staffStores: { select: { storeId: true } } } } }
  })
  if (!session?.currentStoreId) return null
  return session.account.staffStores.some(binding => binding.storeId === session.currentStoreId)
    ? session.currentStoreId : null
}

export function isRentalHandoff(task: TaskScope) {
  return Boolean(task.order && !task.cooperationServiceId && RENTAL_HANDOFF_TYPES.includes(task.taskType))
}

export async function canOperateMobileTask(db: TaskPermissionDatabase, actorId: string, task: TaskScope, sessionId?: string) {
  if (!task.intake && !isRentalHandoff(task)) return task.assigneeId === actorId
  const storeId = await rentalStaffStore(db, actorId, sessionId)
  const taskStoreId = task.intake?.storeId ?? (task.taskType === 'return' ? task.order?.returnStoreId : task.order?.pickupStoreId)
  if (!storeId || storeId !== taskStoreId) return false
  const account = await db.account.findUnique({ where: { id: actorId }, select: { roles: true, usesScopedRoleGrants: true } })
  const permission = task.intake ? 'vehicles.manage' : 'rental.handoff.operate'
  return Boolean(account && (await resolveRolePermissions(db, await staffScopeRoles(db, actorId, account, 'store', storeId))).includes(permission))
}

// Intake acceptance uses the same headquarters/store boundary as intake registration.
// Keep unrelated mobile task assignment rules unchanged.
export async function canEditAcceptanceTask(db: TaskPermissionDatabase, actorId: string, task: TaskScope, sessionId?: string) {
  if (task.intake) {
    const headquarters = await db.account.findFirst({ where: { id: actorId, userType: 'staff', status: 'active', staffScope: 'headquarters' }, select: { roles: true, usesScopedRoleGrants: true } })
    if (headquarters) {
      const storeId = headquarters.usesScopedRoleGrants ? await scopedSessionStore(db, actorId, sessionId) : null
      if (storeId && storeId !== task.intake.storeId) return false
      const scope = storeId ? 'store' : 'headquarters'
      const roles = await staffScopeRoles(db, actorId, headquarters, scope, storeId)
      return (await resolveRolePermissions(db, roles, scope)).includes('vehicles.manage')
    }
  }
  return canOperateMobileTask(db, actorId, task, sessionId)
}
export async function mobileTaskScope(db: ScopeDatabase, actorId: string, sessionId?: string): Promise<Prisma.FulfillmentTaskWhereInput> {
  const storeId = await rentalStaffStore(db, actorId, sessionId)
  const handoff = { taskType: { in: RENTAL_HANDOFF_TYPES }, orderId: { not: null }, cooperationServiceId: null }
  const personal = { assigneeId: actorId, NOT: handoff }
  if (!storeId) return { id: { in: [] } }
  return { OR: [{ ...personal, intake: null, hostingOwnerCarApplicationId: null }, { intake: { storeId } },
    { taskType: 'hosting_verify', hostingOwnerCarApplication: { storeId } },
    { ...handoff, taskType: 'pickup', order: { pickupStoreId: storeId } },
    { ...handoff, taskType: 'return', order: { returnStoreId: storeId } }
  ] }
}

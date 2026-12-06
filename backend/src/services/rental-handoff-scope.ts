import type { Prisma, PrismaClient } from '@prisma/client'

export const RENTAL_HANDOFF_TYPES = ['pickup', 'return']

type TaskScope = {
  taskType: string
  assigneeId: string | null
  cooperationServiceId?: string | null
  intake?: { storeId: string } | null
  order?: { pickupStoreId: string; returnStoreId: string } | null
}

export async function rentalStaffStore(db: Pick<PrismaClient, 'account'>, actorId: string) {
  const account = await db.account.findFirst({
    where: { id: actorId, userType: 'mobile_admin', status: 'active' },
    select: { adminStoreId: true }
  })
  return account?.adminStoreId ?? null
}

export function isRentalHandoff(task: TaskScope) {
  return Boolean(task.order && !task.cooperationServiceId && RENTAL_HANDOFF_TYPES.includes(task.taskType))
}

export async function canOperateMobileTask(db: Pick<PrismaClient, 'account'>, actorId: string, task: TaskScope) {
  if (task.intake) return (await rentalStaffStore(db, actorId)) === task.intake.storeId
  if (!isRentalHandoff(task)) return task.assigneeId === actorId
  const storeId = await rentalStaffStore(db, actorId)
  const taskStoreId = task.taskType === 'return' ? task.order?.returnStoreId : task.order?.pickupStoreId
  return Boolean(storeId && storeId === taskStoreId)
}

export async function mobileTaskScope(db: Pick<PrismaClient, 'account'>, actorId: string): Promise<Prisma.FulfillmentTaskWhereInput> {
  const storeId = await rentalStaffStore(db, actorId)
  const handoff = { taskType: { in: RENTAL_HANDOFF_TYPES }, orderId: { not: null }, cooperationServiceId: null }
  const personal = { assigneeId: actorId, NOT: handoff }
  if (!storeId) return personal
  return { OR: [personal,
    { ...handoff, taskType: 'pickup', order: { pickupStoreId: storeId } },
    { ...handoff, taskType: 'return', order: { returnStoreId: storeId } }
  ] }
}

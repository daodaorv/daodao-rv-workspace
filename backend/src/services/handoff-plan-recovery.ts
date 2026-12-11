import type { PrismaClient } from '@prisma/client'
import { createPlatformHandoffPlan } from './handoff-platform-plan.js'
import { lockRentalOrder } from './rental-payment-progression-service.js'

import { handoffCutoverDate, handoffIntakePaused } from './handoff-cutover.js'

export async function recoverMissingPlatformPlans(db: PrismaClient, after?: string) {
  const failures: string[] = []
  const cutover = handoffCutoverDate()
  if (process.env.HANDOFF_SERVICES_ENABLED !== 'true' || !cutover || handoffIntakePaused()) return { after: undefined, failures }
  const pilotStore = process.env.HANDOFF_PLATFORM_PILOT_STORE_ID?.trim()
  if (pilotStore === '') return { after: undefined, failures }
  const batchSize = 50
  const orders = await db.order.findMany({
    where: { pickupStoreId:pilotStore, returnStoreId:pilotStore, id: after ? { gt: after } : undefined, createdAt: { gte: cutover }, status: 'ready',
      OR: [{ cancellationRequestStatus: null }, { cancellationRequestStatus: { not: 'pending' } }], handoffServiceOrder: null, cooperationServices: { none: {} } },
    select: { id: true }, orderBy: { id: 'asc' }, take: batchSize
  })
  for (const { id } of orders) {
    try {
      await db.$transaction(async tx => {
        const order = await lockRentalOrder(tx, id)
        if (order.status === 'ready' && order.createdAt >= cutover && order.cancellationRequestStatus !== 'pending') {
          await createPlatformHandoffPlan(tx, order)
        }
      })
    } catch {
      failures.push(id)
    }
  }
  return { after: orders.length === batchSize ? orders[batchSize - 1].id : undefined, failures }
}

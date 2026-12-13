import type { Prisma } from '@prisma/client'

// Dispatch can finish the store's work before the delegated rental ends. Only
// an actual return (or a service-only order with no rental dates) is terminal.
export async function releaseFinishedHandoffLock(tx:Prisma.TransactionClient, orderId:string) {
  await tx.$executeRaw`
    UPDATE VehicleLock AS v JOIN HandoffServiceOrder AS o ON o.id = ${orderId}
    SET v.releasedAt = UTC_TIMESTAMP(3)
    WHERE o.source = 'external' AND v.orderNo = CONCAT('HANDOFF:',o.id)
      AND v.lockType = 'handoff_external' AND v.releasedAt IS NULL
      AND NOT EXISTS (SELECT 1 FROM HandoffServiceLine l WHERE l.serviceOrderId=o.id AND l.status NOT IN ('completed','cancelled'))
      AND NOT EXISTS (SELECT 1 FROM HandoffParkingInterval p WHERE p.serviceOrderId=o.id AND p.exitedAt IS NULL)
      AND ((o.plannedPickupAt IS NULL AND o.plannedReturnAt IS NULL) OR EXISTS (
        SELECT 1 FROM HandoffServiceLine l JOIN HandoffProjectRevision r ON r.projectCode=l.projectCode AND r.version=l.projectVersion
        WHERE l.serviceOrderId=o.id AND l.status='completed' AND r.trigger='return'))`
}

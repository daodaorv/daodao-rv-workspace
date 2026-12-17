import type { Prisma } from '@prisma/client'

// Pickup-only and inspection-only orders have no return milestone. A scheduled
// return still requires actual completion, even after the inventory window ends.
export async function releaseFinishedHandoffLock(tx:Prisma.TransactionClient, orderId:string, lockId?:string) {
  return tx.$executeRaw`
    UPDATE VehicleLock AS v JOIN HandoffServiceOrder AS o ON o.id = ${orderId}
    SET v.releasedAt = UTC_TIMESTAMP(3)
    WHERE o.source = 'external' AND v.orderNo = CONCAT('HANDOFF:',o.id)
      AND (${lockId ?? null} IS NULL OR v.id = ${lockId ?? null})
      AND v.lockType = 'handoff_external' AND v.releasedAt IS NULL
      AND NOT EXISTS (SELECT 1 FROM HandoffServiceLine l WHERE l.serviceOrderId=o.id AND l.status NOT IN ('completed','cancelled'))
      AND NOT EXISTS (SELECT 1 FROM HandoffParkingInterval p WHERE p.serviceOrderId=o.id AND p.exitedAt IS NULL)
      AND ((o.plannedReturnAt IS NULL AND NOT EXISTS (
        SELECT 1 FROM HandoffServiceLine l JOIN HandoffProjectRevision r ON r.projectCode=l.projectCode AND r.version=l.projectVersion
        WHERE l.serviceOrderId=o.id AND r.trigger='return')) OR EXISTS (
        SELECT 1 FROM HandoffServiceLine l JOIN HandoffProjectRevision r ON r.projectCode=l.projectCode AND r.version=l.projectVersion
        WHERE l.serviceOrderId=o.id AND l.status='completed' AND r.trigger='return'))`
}

import type { FastifyInstance } from 'fastify'
import type { PrismaClient } from '@prisma/client'

export async function releaseExpiredSalesReservations(prisma: PrismaClient, now = new Date()) {
  const candidates = await prisma.vehicleSalesReservation.findMany({ where: { status: 'active', expiresAt: { lte: now }, order: { paidAmountCents: 0, refundedAmountCents: 0, status: { in: ['draft', 'pending_payment', 'cancelled'] } } }, select: { id: true, orderId: true }, orderBy: { expiresAt: 'asc' }, take: 100 })
  let released = 0
  let requiresReview = await prisma.vehicleSalesReservation.count({ where: { status: 'active', expiresAt: { lte: now }, order: { OR: [{ paidAmountCents: { gt: 0 } }, { refundedAmountCents: { gt: 0 } }, { status: { notIn: ['draft', 'pending_payment', 'cancelled'] } }] } } })
  for (const candidate of candidates) {
    const result = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`SalesTransactionOrder\` WHERE \`id\` = ${candidate.orderId} FOR UPDATE`
      const order = await tx.salesTransactionOrder.findUnique({ where: { id: candidate.orderId } })
      const reservation = await tx.vehicleSalesReservation.findUnique({ where: { id: candidate.id } })
      if (!order || !reservation || reservation.status !== 'active' || reservation.expiresAt > now) return 'skipped'
      if (order.paidAmountCents || order.refundedAmountCents || !['draft', 'pending_payment', 'cancelled'].includes(order.status)) return 'review'
      await tx.$queryRaw`SELECT \`id\` FROM \`Vehicle\` WHERE \`id\` = ${reservation.vehicleId} FOR UPDATE`
      await tx.vehicleSalesReservation.update({ where: { id: reservation.id }, data: { status: 'released', releasedAt: now } })
      if (reservation.listingId) await tx.salesListing.updateMany({ where: { id: reservation.listingId, status: 'reserved' }, data: { status: 'off_shelf' } })
      await tx.adminAuditLog.create({ data: { module: 'sales_order', action: 'sales_order.vehicle.expire', actorId: 'system', targetType: 'sales_transaction_order', targetId: order.id, reason: '未收款销售占用超时释放', after: { reservationId: reservation.id, releasedAt: now.toISOString() } } })
      return 'released'
    })
    if (result === 'released') released++
    if (result === 'review') requiresReview++
  }
  return { released, requiresReview }
}

export function startMallReservationWorker(app: FastifyInstance) {
  let busy = false
  const timer = setInterval(async () => {
    if (busy) return
    busy = true
    try {
      const result = await releaseExpiredSalesReservations(app.prisma)
      if (result.requiresReview) app.log.warn({ count: result.requiresReview }, '销售占用已超时且存在资金或履约义务，请人工复核')
    } catch { app.log.warn('销售占用超时检查失败，将在下一周期重试') }
    finally { busy = false }
  }, 60000)
  timer.unref()
  app.addHook('onClose', async () => { clearInterval(timer) })
}

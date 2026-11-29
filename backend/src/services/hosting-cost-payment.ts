import type { Prisma } from '@prisma/client'
import { createBusinessHttpError as fail } from '../lib/http-error.js'
import { createNotificationMessage } from './notification-service.js'

export const hostingCostPaymentType = 'hosting_cost'
export const hostingCostDetails = {
  vehicle: { select: { name: true, licensePlate: true, storeId: true, store: { select: { name: true } } } }
} as const
type Charge = Prisma.HostingCostChargeGetPayload<{ include: typeof hostingCostDetails }>

export function presentHostingCost(charge: Charge) {
  return {
    id: charge.id,
    chargeNo: charge.chargeNo,
    vehicleId: charge.vehicleId,
    vehicleName: charge.vehicle.name,
    plateNumber: charge.vehicle.licensePlate,
    storeName: charge.vehicle.store.name,
    costType: charge.costType,
    amount: charge.amount / 100,
    reason: charge.reason,
    status: charge.status,
    paidAt: charge.paidAt,
    paymentMethod: charge.paymentMethod,
    serviceStatus: charge.serviceStatus,
    serviceNote: charge.serviceNote,
    updatedAt: charge.updatedAt
  }
}

export async function lockHostingCost(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM HostingCostCharge WHERE id = ${id} FOR UPDATE`
}

export async function readPayableHostingCost(tx: Prisma.TransactionClient, id: string, ownerId: string, requireActiveOwner = true) {
  const charge = await tx.hostingCostCharge.findFirst({
    where: { id, ownerId, ownerConfirmationRequired: true, binding: { accountId: ownerId }, owner: { ...(requireActiveOwner ? { status: 'active' } : {}), userType: 'customer' } },
    include: hostingCostDetails
  })
  if (!charge) throw fail(404, '托管成本单不存在')
  if (charge.amount <= 0 || !['pending', 'paid'].includes(charge.status)) throw fail(409, '成本单状态或金额不可支付')
  return charge
}

export async function recordHostingCostPayment(
  tx: Prisma.TransactionClient,
  charge: Charge,
  paymentMethod: string,
  paidAt: Date,
  transactionId: string
) {
  const updated = await tx.hostingCostCharge.update({
    where: { id: charge.id },
    data: { status: 'paid', paidAt, paymentMethod },
    include: hostingCostDetails
  })
  const metadata = { chargeId: charge.id, chargeNo: charge.chargeNo }
  await createNotificationMessage(tx, {
    storeId: updated.vehicle.storeId,
    type: 'hosting_cost_paid',
    title: '托管成本单已支付',
    content: `成本单 ${charge.chargeNo} 已支付，请安排车辆服务。`,
    metadata
  })
  await tx.adminAuditLog.create({
    data: {
      module: 'hosting', action: 'hosting.cost.owner_payment', actorId: charge.ownerId,
      targetType: 'hosting_cost_charge', targetId: charge.id,
      metadata: { paymentMethod, amountCents: charge.amount, transactionId }
    }
  })
  return updated
}

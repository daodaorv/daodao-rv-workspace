import { capturePartnerSupplyCost } from './vehicle-cost-service.js'
import type { Prisma } from '@prisma/client'

type ContractAtPickup = {
  id: string
  accountId: string
  status: string
  contractStatus: string
  contractStartDate: Date | null
  contractEndDate: Date | null
  revenueSharePercent: number | null
  contractNo: string | null
  updatedAt: Date
  terminatedAt: Date | null
}

function contractBoundary(date: Date, end: boolean) {
  const milliseconds = date.getTime()
  const dayMilliseconds = 24 * 60 * 60 * 1000
  // The contract date pickers persist calendar dates at UTC midnight.
  if (milliseconds % dayMilliseconds !== 0) return milliseconds
  return milliseconds - 8 * 60 * 60 * 1000 + (end ? dayMilliseconds - 1 : 0)
}

export function hostingContractIsEffective(
  binding: Pick<ContractAtPickup, 'status' | 'contractStatus' | 'terminatedAt' | 'contractStartDate' | 'contractEndDate'>,
  at: Date
) {
  return binding.status === 'active' && binding.contractStatus === 'active' && !binding.terminatedAt
    && (!binding.contractStartDate || contractBoundary(binding.contractStartDate, false) <= at.getTime())
    && (!binding.contractEndDate || contractBoundary(binding.contractEndDate, true) >= at.getTime())
}

// The delivery transaction holds the order lock and fixes the actual vehicle and contract together.
export async function captureHostingContractAtPickup(tx: Prisma.TransactionClient, orderId: string) {
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true, vehicleId: true, commissionPlanId: true, pickupStoreId: true, returnStoreId: true, attributionSnapshot: true } })
  if (order.status !== 'in_use') return
  if (await tx.hostingOrderCompletionSnapshot.findUnique({ where: { orderId }, select: { orderId: true } })) return

  // Binding creation, editing, and termination lock the vehicle before its bindings.
  const [vehicle] = await tx.$queryRaw<Array<{ sourceType: string; sourceOwnerId: string | null }>>`SELECT sourceType, sourceOwnerId FROM Vehicle WHERE id = ${order.vehicleId} FOR UPDATE`
  if (!vehicle) throw new Error('实际交车车辆不存在')
  const capturedAt = new Date()
  const previous = order.attributionSnapshot && typeof order.attributionSnapshot === 'object' && !Array.isArray(order.attributionSnapshot) ? order.attributionSnapshot : {}
  if (Array.isArray(previous.rentalFulfillmentSegments)) return
  const plan = order.commissionPlanId && vehicle.sourceType !== 'hosting' ? await tx.commissionPlan.findUnique({ where: { id: order.commissionPlanId }, select: { snapshot: true } }) : null
  const useVehicleCost = (plan?.snapshot as { rentalTerms?: { distributionBasis?: string } } | null)?.rentalTerms?.distributionBasis === 'order_distributable'
  if (useVehicleCost) {
    const sourceType = vehicle.sourceType === 'agency' ? 'partner' : vehicle.sourceType
    const source = sourceType === 'self_operated' ? { partyId: null, role: null } : await capturePartnerSupplyCost(tx, order.vehicleId, vehicle.sourceOwnerId, capturedAt)
    await savePickup({ rentalFulfillmentSegments: [{ vehicleId: order.vehicleId, startedAt: capturedAt.toISOString(), sourceType, ...source }] })
    return
  }
  const bindings = await tx.$queryRaw<ContractAtPickup[]>`
    SELECT id, accountId, status, contractStatus, contractStartDate, contractEndDate,
           revenueSharePercent, contractNo, updatedAt, terminatedAt
    FROM HostingVehicleBinding WHERE vehicleId = ${order.vehicleId} FOR UPDATE
  `
  if (!bindings.length && vehicle.sourceType !== 'hosting') return
  const effective = bindings.filter(binding => hostingContractIsEffective(binding, capturedAt))
  const contract = effective.length === 1 ? effective[0] : null
  const percent = contract?.revenueSharePercent
  let status = 'no_effective_contract'
  if (effective.length > 1) status = 'ambiguous_contract'
  if (contract) status = percent == null || percent < 0 || percent > 100 ? 'missing_share_percent' : 'eligible'

  await tx.hostingOrderCompletionSnapshot.create({ data: {
    orderId, capturedAt, vehicleId: order.vehicleId, status,
    bindingId: contract?.id, ownerAccountId: contract?.accountId,
    revenueSharePercent: percent, contractNo: contract?.contractNo, contractUpdatedAt: contract?.updatedAt
  } })
  await savePickup({})

  async function savePickup(extra: Prisma.InputJsonObject) {
    const stores = await tx.store.findMany({ where: { id: { in: [order.pickupStoreId, order.returnStoreId] } },
      select: { id: true, name: true, storeType: true, ownerPartnerId: true } })
    await tx.order.update({ where: { id: orderId }, data: { attributionSnapshot: {
      ...previous, ...extra, hostingPickup: { vehicleId: order.vehicleId, capturedAt: capturedAt.toISOString(),
        pickup: stores.find(store => store.id === order.pickupStoreId) ?? null,
        dropoff: stores.find(store => store.id === order.returnStoreId) ?? null }
    } as Prisma.InputJsonValue } })
  }
}

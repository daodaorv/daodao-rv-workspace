import type { Prisma } from '@prisma/client'

type ContractAtCompletion = {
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
  binding: Pick<ContractAtCompletion, 'status' | 'contractStatus' | 'terminatedAt' | 'contractStartDate' | 'contractEndDate'>,
  at: Date
) {
  return binding.status === 'active' && binding.contractStatus === 'active' && !binding.terminatedAt
    && (!binding.contractStartDate || contractBoundary(binding.contractStartDate, false) <= at.getTime())
    && (!binding.contractEndDate || contractBoundary(binding.contractEndDate, true) >= at.getTime())
}

// Call after the first transition to completed, inside the same transaction.
export async function captureHostingContractAtCompletion(tx: Prisma.TransactionClient, orderId: string) {
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true, vehicleId: true } })
  if (order.status !== 'completed' && order.status !== 'settled') return
  if (await tx.hostingOrderCompletionSnapshot.findUnique({ where: { orderId }, select: { orderId: true } })) return

  // Binding creation, editing, and termination lock the vehicle before its bindings.
  await tx.$queryRaw`SELECT id FROM Vehicle WHERE id = ${order.vehicleId} FOR UPDATE`
  const bindings = await tx.$queryRaw<ContractAtCompletion[]>`
    SELECT id, accountId, status, contractStatus, contractStartDate, contractEndDate,
           revenueSharePercent, contractNo, updatedAt, terminatedAt
    FROM HostingVehicleBinding WHERE vehicleId = ${order.vehicleId} FOR UPDATE
  `
  const capturedAt = new Date()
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
}

import type { Prisma } from '@prisma/client'
import { createBusinessHttpError } from '../lib/http-error.js'

export const listedHostingBinding = {
  status: 'active',
  contractStatus: 'active',
  terminatedAt: null
} satisfies Prisma.HostingVehicleBindingWhereInput

export const hostingAllowsNewRental = {
  OR: [
    { hostingBindings: { none: {} } },
    { hostingBindings: { some: listedHostingBinding } }
  ]
} satisfies Prisma.VehicleWhereInput

// The caller holds the vehicle row lock. A current locking read also works when
// an earlier query has established a repeatable-read snapshot for other data.
export async function requireListedHostingForRental(tx: Prisma.TransactionClient, vehicleId: string) {
  const bindings = await tx.$queryRaw<Array<{ status: string; contractStatus: string; terminatedAt: Date | null }>>`
    SELECT status, contractStatus, terminatedAt FROM HostingVehicleBinding WHERE vehicleId = ${vehicleId} FOR UPDATE
  `
  if (bindings.length && !bindings.some(binding => binding.status === listedHostingBinding.status &&
    binding.contractStatus === listedHostingBinding.contractStatus && !binding.terminatedAt)) {
    throw createBusinessHttpError(409, '该托管车辆已下架，不接新租赁')
  }
}

import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { createHttpError } from '../routes/admin-helpers.js'

export const vehicleCostSchema = z.object({
  costType: z.enum(['new_vehicle_sale', 'used_vehicle_sale', 'consignment_settlement', 'rental_daily']),
  amountCents: z.number().int().min(0).max(2147483647),
  effectiveFrom: z.string().datetime({ offset: true }).transform(value => new Date(value)),
  effectiveTo: z.string().datetime({ offset: true }).transform(value => new Date(value)).nullable().default(null),
  source: z.string().trim().min(1).max(200),
  remark: z.string().trim().min(1).max(1000)
}).strict().refine(value => !value.effectiveTo || value.effectiveTo > value.effectiveFrom, {
  message: '失效时间必须晚于生效时间', path: ['effectiveTo']
})

/** Half-open intervals allow one version to end exactly when the next begins. */
export function costPeriodsOverlap(a: { effectiveFrom: Date; effectiveTo: Date | null }, b: { effectiveFrom: Date; effectiveTo: Date | null }) {
  return (!a.effectiveTo || b.effectiveFrom < a.effectiveTo) && (!b.effectiveTo || a.effectiveFrom < b.effectiveTo)
}

export async function createVehicleCost(tx: Prisma.TransactionClient, vehicleId: string, createdById: string, input: z.output<typeof vehicleCostSchema>) {
  // Serialize changes for a vehicle so concurrent requests cannot introduce overlapping costs.
  const vehicles = await tx.$queryRaw<Array<{ id: string }>>`SELECT \`id\` FROM \`Vehicle\` WHERE \`id\` = ${vehicleId} FOR UPDATE`
  if (!vehicles.length) throw createHttpError(404, '车辆不存在')
  const records = await tx.vehicleCostRecord.findMany({ where: { vehicleId, costType: input.costType } })
  if (records.some(record => costPeriodsOverlap(record, input))) throw createHttpError(409, '成本生效区间与已有记录重叠')
  return tx.vehicleCostRecord.create({ data: { ...input, vehicleId, createdById } })
}

export async function snapshotVehicleCosts(tx: Prisma.TransactionClient, vehicleId: string, at: Date) {
  const records = await tx.vehicleCostRecord.findMany({ where: {
    vehicleId, effectiveFrom: { lte: at }, OR: [{ effectiveTo: null }, { effectiveTo: { gt: at } }]
  }, orderBy: [{ costType: 'asc' }, { id: 'asc' }] })
  const types = new Set<string>()
  for (const record of records) {
    if (types.has(record.costType)) throw createHttpError(409, '车辆成本存在重叠，请先修正成本记录')
    types.add(record.costType)
  }
  return { capturedAt: at.toISOString(), records: records.map(record => ({
    id: record.id, costType: record.costType, amountCents: record.amountCents,
    effectiveFrom: record.effectiveFrom.toISOString(), effectiveTo: record.effectiveTo?.toISOString() ?? null
  })) }
}

export async function reviseVehicleCost(tx: Prisma.TransactionClient, vehicleId: string, recordId: string, createdById: string, input: z.output<typeof vehicleCostSchema>) {
  await tx.$queryRaw`SELECT \`id\` FROM \`Vehicle\` WHERE \`id\` = ${vehicleId} FOR UPDATE`
  const previous = await tx.vehicleCostRecord.findFirst({ where: { id: recordId, vehicleId } })
  if (!previous) throw createHttpError(404, '成本记录不存在')
  if (previous.costType !== input.costType || previous.effectiveTo !== null || input.effectiveFrom <= previous.effectiveFrom) {
    throw createHttpError(409, '仅可从当前未结束成本创建后续版本，请刷新记录')
  }
  await tx.vehicleCostRecord.update({ where: { id: previous.id }, data: { effectiveTo: input.effectiveFrom } })
  return createVehicleCost(tx, vehicleId, createdById, input)
}

import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { createHttpError } from '../routes/admin-helpers.js'

export const vehicleCostSchema = z.object({
  costType: z.enum(['new_vehicle_sale', 'used_vehicle_sale', 'consignment_settlement', 'rental_daily']),
  pricingMode: z.enum(['fixed', 'percentage']).default('fixed'),
  amountCents: z.number().int().min(0).max(2147483647),
  rateBps: z.number().int().min(0).max(10000).nullable().default(null),
  priority: z.number().int().min(0).max(100000).default(0),
  effectiveFrom: z.string().datetime({ offset: true }).transform(value => new Date(value)),
  effectiveTo: z.string().datetime({ offset: true }).transform(value => new Date(value)).nullable().default(null),
  source: z.string().trim().min(1).max(200),
  remark: z.string().trim().min(1).max(1000)
}).strict().refine(value => !value.effectiveTo || value.effectiveTo > value.effectiveFrom, {
  message: '失效时间必须晚于生效时间', path: ['effectiveTo']
}).refine(value => value.pricingMode === 'fixed' ? value.rateBps == null : value.rateBps != null, {
  message: '固定成本不填写比例，比例成本必须填写比例基点', path: ['rateBps']
})

/** Half-open intervals allow one version to end exactly when the next begins. */
export function costPeriodsOverlap(a: { effectiveFrom: Date; effectiveTo: Date | null }, b: { effectiveFrom: Date; effectiveTo: Date | null }) {
  return (!a.effectiveTo || b.effectiveFrom < a.effectiveTo) && (!b.effectiveTo || a.effectiveFrom < b.effectiveTo)
}

export function calculateVehicleCostAmountCents(record: { pricingMode?: string | null; amountCents: number; rateBps?: number | null }, basisCents: number) {
  if (!Number.isSafeInteger(basisCents) || basisCents < 0) throw new Error('车辆成本计算基数无效')
  if (record.pricingMode === 'percentage') {
    const rateBps = record.rateBps
    if (typeof rateBps !== 'number' || !Number.isInteger(rateBps) || rateBps < 0 || rateBps > 10000) throw new Error('车辆成本比例无效')
    return Number(BigInt(basisCents) * BigInt(rateBps) / 10000n)
  }
  return Math.max(0, Math.trunc(record.amountCents || 0))
}

type VehicleCostInput = Omit<z.output<typeof vehicleCostSchema>, 'pricingMode' | 'rateBps' | 'priority'> & { pricingMode?: 'fixed' | 'percentage'; rateBps?: number | null; priority?: number }
export async function createVehicleCost(tx: Prisma.TransactionClient, vehicleId: string, createdById: string, input: VehicleCostInput) {
  // Serialize changes for a vehicle so concurrent requests cannot introduce overlapping costs.
  const vehicles = await tx.$queryRaw<Array<{ id: string }>>`SELECT \`id\` FROM \`Vehicle\` WHERE \`id\` = ${vehicleId} FOR UPDATE`
  if (!vehicles.length) throw createHttpError(404, '车辆不存在')
  const records = await tx.vehicleCostRecord.findMany({ where: { vehicleId, costType: input.costType } })
  if (records.some(record => costPeriodsOverlap(record, input))) throw createHttpError(409, '成本生效区间与已有记录重叠')
  return tx.vehicleCostRecord.create({ data: { ...input, pricingMode: input.pricingMode ?? 'fixed', rateBps: input.rateBps ?? null, priority: input.priority ?? 0, vehicleId, createdById } })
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
  return { capturedAt: at.toISOString(), records: records.sort((a, b) => b.priority - a.priority || a.costType.localeCompare(b.costType) || a.id.localeCompare(b.id)).map(record => ({
    id: record.id, costType: record.costType, pricingMode: record.pricingMode, amountCents: record.amountCents, rateBps: record.rateBps, priority: record.priority,
    effectiveFrom: record.effectiveFrom.toISOString(), effectiveTo: record.effectiveTo?.toISOString() ?? null
  })) }
}

export async function reviseVehicleCost(tx: Prisma.TransactionClient, vehicleId: string, recordId: string, createdById: string, input: VehicleCostInput) {
  await tx.$queryRaw`SELECT \`id\` FROM \`Vehicle\` WHERE \`id\` = ${vehicleId} FOR UPDATE`
  const previous = await tx.vehicleCostRecord.findFirst({ where: { id: recordId, vehicleId } })
  if (!previous) throw createHttpError(404, '成本记录不存在')
  if (previous.costType !== input.costType || previous.effectiveTo !== null || input.effectiveFrom <= previous.effectiveFrom) {
    throw createHttpError(409, '仅可从当前未结束成本创建后续版本，请刷新记录')
  }
  await tx.vehicleCostRecord.update({ where: { id: previous.id }, data: { effectiveTo: input.effectiveFrom } })
  return createVehicleCost(tx, vehicleId, createdById, input)
}

/** Locks and effective interval are shared with vehicle cost revision. */
export async function capturePartnerSupplyCost(tx: Prisma.TransactionClient, vehicleId: string, partyId: string | null, at: Date): Promise<Prisma.InputJsonObject> {
  const rows = await tx.$queryRaw<Array<{ id: string; pricingMode: string; amountCents: number; rateBps: number | null; effectiveFrom: Date; effectiveTo: Date | null }>>`
    SELECT id, pricingMode, amountCents, rateBps, effectiveFrom, effectiveTo FROM VehicleCostRecord
    WHERE vehicleId = ${vehicleId} AND costType = 'rental_daily' AND effectiveFrom <= ${at}
      AND (effectiveTo IS NULL OR effectiveTo > ${at}) ORDER BY id LIMIT 2 FOR UPDATE
  `
  const record = rows[0]
  if (!partyId || rows.length !== 1 || !record) return { partyId, reviewReason: '交车时缺少唯一有效的合作车辆成本或供车商' }
  const evidence = { partyId, costRecordId: record.id, effectiveFrom: record.effectiveFrom.toISOString(), effectiveTo: record.effectiveTo?.toISOString() ?? null }
  if (record.pricingMode === 'fixed') return { ...evidence, role: 'vehicle_source_floor', dailyCents: record.amountCents }
  if (record.pricingMode === 'percentage' && record.rateBps != null) return { ...evidence, role: 'vehicle_source', basisPoints: record.rateBps }
  return { ...evidence, reviewReason: '合作车辆成本结算方式或比例待核对' }
}

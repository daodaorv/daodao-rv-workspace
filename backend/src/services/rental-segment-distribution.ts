import { z } from 'zod'
import { calculateHostingDistribution, HostingDistributionReview, type HostingDistributionInput } from './rental-hosting-distribution.js'

export interface RentalSupplySegment {
  vehicleId: string
  startedAt: string
  endedAt: string
  sourceType: string
  partyId: string | null
  role: 'hosting_owner' | 'vehicle_source' | 'vehicle_source_floor' | null
  basisPoints?: number
  dailyCents?: number
  costRecordId?: string
  contractNo?: string | null
}

const segmentSchema = z.object({
  vehicleId: z.string().min(1), startedAt: z.string(), endedAt: z.string(), sourceType: z.string(),
  role: z.enum(['hosting_owner', 'vehicle_source', 'vehicle_source_floor']).nullable(), partyId: z.string().min(1).nullable(),
  basisPoints: z.number().int().min(0).max(10000).optional(), dailyCents: z.number().int().nonnegative().optional(),
  contractNo: z.string().nullable().optional()
}).passthrough()

export function readRentalSupplySegments(value: unknown, firstVehicleId: string | undefined, lastVehicleId: string) {
  if (!Array.isArray(value) || !value.length) throw new HostingDistributionReview('缺少实际履约段')
  const result = value.map(item => {
    if (typeof item?.reviewReason === 'string' && item.reviewReason) throw new HostingDistributionReview(item.reviewReason)
    const row = segmentSchema.safeParse(item).data
    if (!row) throw new HostingDistributionReview('履约段车辆、起止时间或协议待核对')
    const valid = row.sourceType === 'hosting' ? row.role === 'hosting_owner' && row.partyId && row.basisPoints != null && row.dailyCents == null
      : row.sourceType === 'self_operated' ? row.role == null && row.partyId == null && !row.dailyCents && !row.basisPoints
      : row.sourceType === 'partner' && row.partyId && ((row.role === 'vehicle_source' && row.basisPoints != null && row.dailyCents == null) || (row.role === 'vehicle_source_floor' && row.dailyCents != null && !row.basisPoints))
    if (!valid) throw new HostingDistributionReview('履约段缺少供车条款或收款主体')
    return row
  })
  if (result[0].vehicleId !== firstVehicleId || result[result.length - 1].vehicleId !== lastVehicleId) throw new HostingDistributionReview('履约段与交车或收车车辆不一致')
  return result
}

export function calculateSegmentedRentalDistribution(input: Omit<HostingDistributionInput, 'ownerId' | 'ownerPercent'>, segments: RentalSupplySegment[]) {
  const result = calculateHostingDistribution(input)
  const base = result.distributableCents
  const allocations = result.allocations
  const platform = allocations.find(item => item.role === 'platform')!
  if (!segments.length) throw new HostingDistributionReview('缺少实际履约段')
  const start = Date.parse(segments[0].startedAt)
  const end = Date.parse(segments[segments.length - 1].endedAt)
  if (!(end > start)) throw new HostingDistributionReview('履约起止时间待核对')
  let cursor = start
  let distributed = 0
  let sourceCents = 0
  let weightedSource = 0n
  const evidence = segments.map(segment => {
    const from = Date.parse(segment.startedAt)
    const to = Date.parse(segment.endedAt)
    if (from !== cursor || !(to > from) || to > end) throw new HostingDistributionReview('车辆履约时间缺失、重叠或不连续')
    cursor = to
    // Cumulative integer division puts every cent into exactly one chronological segment.
    const cumulative = Number(BigInt(base) * BigInt(to - start) / BigInt(end - start))
    const basisCents = cumulative - distributed
    distributed = cumulative
    const bps = segment.basisPoints ?? 0
    if (!Number.isInteger(bps) || bps < 0 || bps > 10000) throw new HostingDistributionReview('车辆履约段供车比例无效')
    if (segment.role && !segment.partyId) throw new HostingDistributionReview('履约段收款归属待核对')
    const roundedBefore = (weightedSource + 5000n) / 10000n
    weightedSource += BigInt(basisCents) * BigInt(bps)
    const amountCents = segment.dailyCents == null ? Number((weightedSource + 5000n) / 10000n - roundedBefore) : segment.costRecordId
      ? Number((BigInt(to - from) * BigInt(segment.dailyCents) + 43200000n) / 86400000n)
      : Math.ceil((to - from) / 86400000) * segment.dailyCents
    if (!Number.isSafeInteger(amountCents) || amountCents < 0 || amountCents > 2147483647) throw new HostingDistributionReview('履约段供车金额无效')
    sourceCents += amountCents
    if (segment.role && segment.partyId) {
      const prior = allocations.find(item => item.role === segment.role && item.partyId === segment.partyId)
      if (prior) prior.amountCents += amountCents
      else allocations.push({ role: segment.role, partyId: segment.partyId, basisPoints: 0, amountCents })
    }
    return { ...segment, basisCents, amountCents }
  })
  const sources = allocations.filter(row => ['hosting_owner', 'vehicle_source', 'vehicle_source_floor'].includes(row.role))
  for (const row of sources) row.basisPoints = base ? Math.round(10000 * row.amountCents / base) : 0
  platform.basisPoints = Math.max(0, platform.basisPoints - sources.reduce((sum, row) => sum + row.basisPoints, 0))
  platform.amountCents -= sourceCents
  if (platform.amountCents < 0) throw new HostingDistributionReview('供车应付与服务分润超过可分配金额，请核对合作条款')
  return { ...result, allocations, sourceCents, platformRemainderCents: platform.amountCents, segments: evidence }
}

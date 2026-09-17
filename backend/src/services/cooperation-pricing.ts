/** 金额统一为整数分。正式出账必须使用已批准并随订单保存的规则快照。 */
export type ParkingLongStayRule = 'calendar_boundary_eight_hours'

export interface CooperationPricingRule {
  version: string
  approved: boolean
  handoverPairCents: number
  parkingDayCents: number
  longStayRule: ParkingLongStayRule | null
}

const HOUR = 3_600_000
const DAY = 24 * HOUR
const SHANGHAI_OFFSET = 8 * HOUR

function money(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('金额必须是非负整数分')
  return value
}

function time(value: string) {
  if (!/(?:Z|[+-]\d{2}:\d{2})$/.test(value)) throw new Error('业务时间必须包含时区')
  const parsed = Date.parse(value)
  if (!Number.isFinite(parsed)) throw new Error('业务时间无效')
  return parsed
}

export function quoteCooperationParking(input: {
  enteredAt: string
  exitedAt: string | null
  rule: CooperationPricingRule
}) {
  const { rule } = input
  if (!rule.version.trim() || !rule.approved) throw new Error('计费规则尚未批准')
  money(rule.parkingDayCents)
  const start = time(input.enteredAt)
  // 开放区间无最终数量或金额，避免把预计离场或当前时间当作事实。
  if (input.exitedAt === null) return { status: 'accruing' as const, days: null, amountCents: null, ruleVersion: rule.version }
  const end = time(input.exitedAt)
  if (end < start) throw new Error('实际离场时间不能早于入场时间')
  const duration = end - start
  let days: number
  if (duration <= 8 * HOUR) days = 0
  else if (duration < DAY) days = 1
  else {
    switch (rule.longStayRule) {
      case 'calendar_boundary_eight_hours': {
        const firstDay = Math.floor((start + SHANGHAI_OFFSET) / DAY)
        const lastDay = Math.floor((end + SHANGHAI_OFFSET) / DAY)
        const firstDuration = (firstDay + 1) * DAY - SHANGHAI_OFFSET - start
        const lastDuration = end - (lastDay * DAY - SHANGHAI_OFFSET)
        days = Math.max(0, lastDay - firstDay - 1)
          + (firstDuration > 8 * HOUR ? 1 : 0)
          + (lastDuration > 8 * HOUR ? 1 : 0)
        break
      }
      default:
        throw new Error('达到24小时后的首尾日规则尚未批准，不能生成正式应收')
    }
  }
  return { status: 'settled' as const, days, amountCents: money(days * rule.parkingDayCents), ruleVersion: rule.version }
}

export function quoteHandoverPair(input: {
  pickupCompleted: boolean
  returnCompleted: boolean
  rule: CooperationPricingRule
}) {
  if (!input.rule.approved || !input.rule.version.trim()) throw new Error('计费规则尚未批准')
  const amount = money(input.rule.handoverPairCents)
  return {
    status: input.pickupCompleted && input.returnCompleted ? 'chargeable' as const : 'pending' as const,
    amountCents: input.pickupCompleted && input.returnCompleted ? amount : null,
    unit: 'pickup_return_pair' as const,
    ruleVersion: input.rule.version
  }
}

/** 最大余数法；相同余数按稳定主体ID排序，输入顺序不影响分配。 */
export function allocateRevenueCents(totalCents: number, participants: Array<{ partyId: string; basisPoints: number }>) {
  money(totalCents)
  if (!participants.length || participants.length > 100) throw new Error('分润参与方数量无效')
  const ids = new Set<string>()
  let sum = 0
  for (const item of participants) {
    if (!item.partyId.trim() || item.partyId !== item.partyId.trim() || ids.has(item.partyId)) throw new Error('分润主体为空或重复')
    ids.add(item.partyId)
    if (!Number.isSafeInteger(item.basisPoints) || item.basisPoints < 0 || item.basisPoints > 10000) throw new Error('分润比例无效')
    sum += item.basisPoints
  }
  if (sum !== 10000) throw new Error('分润比例合计必须为100%')
  const values = participants.map(item => {
    const weighted = BigInt(totalCents) * BigInt(item.basisPoints)
    return { ...item, amountCents: Number(weighted / 10000n), remainder: Number(weighted % 10000n) }
  }).sort((a, b) => b.remainder - a.remainder || (a.partyId < b.partyId ? -1 : a.partyId > b.partyId ? 1 : 0))
  const remaining = totalCents - values.reduce((sum, item) => sum + item.amountCents, 0)
  for (let i = 0; i < remaining; i++) values[i]!.amountCents++
  return values.map(({ partyId, basisPoints, amountCents }) => ({ partyId, basisPoints, amountCents }))
}

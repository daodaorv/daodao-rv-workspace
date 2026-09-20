/**
 * 订单分润纯计算层：只接收已经冻结的收费项目和协议快照，不读取平台成本。
 * 金额为整数分，比例为整数基点。
 */
export interface CommissionFeeItem {
  id: string
  feeType: string
  name: string
  amountCents: number
  excludeFromCommission?: boolean
}

export interface CommissionParticipant {
  partyId: string
  role: string
  basisPoints: number
}

export interface CommissionAllocation extends CommissionParticipant {
  amountCents: number
}

export interface CommissionCalculationInput {
  feeItems: CommissionFeeItem[]
  participants: CommissionParticipant[]
}

export interface ExcludedFeeSummary {
  orderTotalCents: number
  excludedCents: number
  distributableCents: number
  excludedItems: Array<Pick<CommissionFeeItem, 'id' | 'feeType' | 'name' | 'amountCents'>>
}

function assertCents(value: number, message = '金额必须是非负整数分') {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(message)
}

function assertFeeItems(items: CommissionFeeItem[]) {
  if (!Array.isArray(items) || items.length > 200) throw new Error('收费项目数量无效')
  const ids = new Set<string>()
  for (const item of items) {
    if (!item.id.trim() || ids.has(item.id)) throw new Error('收费项目为空或重复')
    if (!item.feeType.trim() || !item.name.trim()) throw new Error('收费项目类型或名称为空')
    assertCents(item.amountCents)
    ids.add(item.id)
  }
}

export function calculateExcludedFeeSummary(feeItems: CommissionFeeItem[]): ExcludedFeeSummary {
  assertFeeItems(feeItems)
  const orderTotalCents = feeItems.reduce((sum, item) => sum + item.amountCents, 0)
  const excludedItems = feeItems
    .filter(item => item.excludeFromCommission === true)
    .map(({ id, feeType, name, amountCents }) => ({ id, feeType, name, amountCents }))
  const excludedCents = excludedItems.reduce((sum, item) => sum + item.amountCents, 0)
  return { orderTotalCents, excludedCents, distributableCents: orderTotalCents - excludedCents, excludedItems }
}

export function calculateCommissionAllocations(input: CommissionCalculationInput) {
  const summary = calculateExcludedFeeSummary(input.feeItems)
  if (!Array.isArray(input.participants) || input.participants.length === 0 || input.participants.length > 100) {
    throw new Error('分润参与方数量无效')
  }
  const participantKeys = new Set<string>()
  let totalBasisPoints = 0
  for (const participant of input.participants) {
    if (!participant.partyId.trim() || !participant.role.trim()) throw new Error('分润主体或角色为空')
    const key = `${participant.partyId}:${participant.role}`
    if (participantKeys.has(key)) throw new Error('同一主体的同一分润角色重复')
    if (!Number.isSafeInteger(participant.basisPoints) || participant.basisPoints < 0 || participant.basisPoints > 10000) {
      throw new Error('分润比例无效')
    }
    participantKeys.add(key)
    totalBasisPoints += participant.basisPoints
  }
  if (totalBasisPoints !== 10000) throw new Error('分润比例合计必须为100%')

  const allocations = input.participants.map(participant => {
    const weighted = BigInt(summary.distributableCents) * BigInt(participant.basisPoints)
    return {
      ...participant,
      amountCents: Number(weighted / 10000n),
      remainder: Number(weighted % 10000n)
    }
  }).sort((left, right) => right.remainder - left.remainder || left.partyId.localeCompare(right.partyId) || left.role.localeCompare(right.role))

  const allocatedCents = allocations.reduce((sum, item) => sum + item.amountCents, 0)
  for (let index = 0; index < summary.distributableCents - allocatedCents; index++) allocations[index]!.amountCents++
  return {
    ...summary,
    allocations: allocations.map(({ remainder: _remainder, ...item }) => item as CommissionAllocation)
  }
}

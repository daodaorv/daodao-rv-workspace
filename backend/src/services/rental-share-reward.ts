import type { Prisma } from '@prisma/client'

/** Order shares are paid through commission allocations; first-order invitations use a separate ledger. */
export async function freezeRentalShareReward(tx: Prisma.TransactionClient, sharerAccountId: string) {
  const at = new Date()
  const rules = await tx.inviteRewardRule.findMany({
    where: {
      triggerEvent: 'hosting_rental_shared_order', active: true,
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: at } }] },
        { OR: [{ endsAt: null }, { endsAt: { gte: at } }] }
      ]
    },
    select: { id: true, updatedAt: true, rewardType: true, rewardMode: true, orderRateBps: true },
    take: 2
  })
  const rule = rules[0]
  if (rules.length !== 1 || rule?.rewardType !== 'cash' || rule.rewardMode !== 'order_rate' || rule.orderRateBps == null) {
    return { status: 'review' as const, reason: rules.length > 1 ? '订单推广规则有效期重叠' : '未找到有效的订单推广比例' }
  }
  return { ruleId: rule.id, ruleUpdatedAt: rule.updatedAt.toISOString(), basisPoints: rule.orderRateBps, sharerAccountId }
}

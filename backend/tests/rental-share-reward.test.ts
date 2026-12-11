import type { Prisma } from '@prisma/client'
import { describe, expect, it, vi } from 'vitest'
import { freezeRentalShareReward } from '../src/services/rental-share-reward.js'

const rule = { id: 'r1', updatedAt: new Date('2026-12-09T00:00:00Z'), rewardType: 'cash', rewardMode: 'order_rate', orderRateBps: 500 }
function database(rules: typeof rule[]) {
  const findMany = vi.fn().mockResolvedValue(rules)
  return { tx: { inviteRewardRule: { findMany } } as unknown as Prisma.TransactionClient, findMany }
}

describe('托管租赁分享订单奖励', () => {
  it('冻结分享人、规则版本及比例，只查有效的租赁推广规则', async () => {
    const { tx, findMany } = database([rule])
    expect(await freezeRentalShareReward(tx, 'user-1')).toEqual({ sharerAccountId: 'user-1', ruleId: 'r1', ruleUpdatedAt: rule.updatedAt.toISOString(), basisPoints: 500 })
    expect(findMany.mock.calls[0]?.[0].where).toMatchObject({ triggerEvent: 'hosting_rental_shared_order', active: true, AND: expect.any(Array) })
  })
  it.each([[], [rule, rule], [{ ...rule, rewardType: 'coupon' }]].map(rules => ({ rules })))('缺少唯一现金比例时保留待核对状态', async ({ rules }) => {
    expect(await freezeRentalShareReward(database(rules).tx, 'user-1')).toMatchObject({ status: 'review' })
  })
})

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { recoverInviteRewardForRefund, retryInviteRewardRecovery } from '../src/services/invite-reward-recovery-service.js'

let inviterId = ''
let invitedId = ''
const source = 'first_order_completed'

async function createLedger(orderId: string, amount: number) {
  return prisma.inviteRewardLedger.create({
    data: {
      inviterAccountId: inviterId,
      invitedAccountId: invitedId,
      rewardAmount: amount,
      rewardStatus: 'granted',
      rewardSource: source,
      rewardType: 'cash',
      orderId,
      orderNo: `REC-${orderId}`,
      settledAt: new Date()
    }
  })
}

async function clean() {
  const ledgers = await prisma.inviteRewardLedger.findMany({ where: { rewardSource: source }, select: { id: true } })
  const ids = ledgers.map(item => item.id)
  if (ids.length) {
    const recoveries = await prisma.inviteRewardRecovery.findMany({ where: { rewardLedgerId: { in: ids } }, select: { id: true } })
    await prisma.walletTransaction.deleteMany({ where: { relatedType: 'invite_reward_recovery', relatedId: { in: recoveries.map(item => item.id) } } })
    await prisma.inviteRewardRecovery.deleteMany({ where: { rewardLedgerId: { in: ids } } })
    await prisma.walletTransaction.deleteMany({ where: { relatedType: 'invite_reward_ledger', relatedId: { in: ids } } })
    await prisma.inviteRewardLedger.deleteMany({ where: { id: { in: ids } } })
  }
}

beforeAll(async () => {
  const [inviter, invited] = await Promise.all([
    prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } }),
    prisma.account.findUniqueOrThrow({ where: { phone: '13600000000' } })
  ])
  inviterId = inviter.id
  invitedId = invited.id
  await clean()
})

beforeEach(async () => {
  await clean()
  await prisma.walletFundingMovement.deleteMany({ where: { accountId: inviterId } })
  await prisma.walletFundingLot.deleteMany({ where: { accountId: inviterId } })
})

afterAll(async () => {
  await clean()
  await prisma.$disconnect()
})

describe('invite reward recovery contract', () => {
  it('recovers partial refunds cumulatively and keeps original ledger/income immutable', async () => {
    const ledger = await createLedger('recovery-order-1', 1000)
    await prisma.account.update({ where: { id: inviterId }, data: { balance: 333 } })
    const lot = await prisma.walletFundingLot.create({ data: { accountId: inviterId, fundingType: 'commission', sourceType: 'invite_reward_fixture', sourceId: `fixture-${Date.now()}`, originalAmount: 333, remainingAmount: 333, refundableAmount: 0, withdrawableAmount: 333, status: 'active' } })
    await prisma.walletFundingMovement.create({ data: { accountId: inviterId, lotId: lot.id, movementType: 'credit', amount: 333, relatedType: 'invite_reward_fixture', relatedId: lot.id, description: '邀请奖励恢复测试资金' } })

    await prisma.$transaction(tx => recoverInviteRewardForRefund(tx, { orderType: 'rental', orderId: ledger.orderId!, orderNo: ledger.orderNo!, refundReference: 'refund-1a', refundAmountCents: 3333, paidAmountCents: 10000 }))
    await prisma.account.update({ where: { id: inviterId }, data: { balance: 1000 } })
    const secondLot = await prisma.walletFundingLot.create({ data: { accountId: inviterId, fundingType: 'commission', sourceType: 'invite_reward_fixture', sourceId: `fixture-${Date.now()}-second`, originalAmount: 667, remainingAmount: 667, refundableAmount: 0, withdrawableAmount: 667, status: 'active' } })
    await prisma.walletFundingMovement.create({ data: { accountId: inviterId, lotId: secondLot.id, movementType: 'credit', amount: 667, relatedType: 'invite_reward_fixture', relatedId: secondLot.id, description: '邀请奖励恢复测试追加资金' } })
    const second = await prisma.$transaction(tx => recoverInviteRewardForRefund(tx, { orderType: 'rental', orderId: ledger.orderId!, orderNo: ledger.orderNo!, refundReference: 'refund-1b', refundAmountCents: 6667, paidAmountCents: 10000 }))

    expect(second.recoveredAmountCents).toBe(667)
    const [recovery, unchanged] = await Promise.all([
      prisma.inviteRewardRecovery.findMany({ where: { rewardLedgerId: ledger.id }, orderBy: { refundReference: 'asc' } }),
      prisma.inviteRewardLedger.findUniqueOrThrow({ where: { id: ledger.id } })
    ])
    expect(recovery.reduce((sum, item) => sum + item.recoveredAmountCents, 0)).toBe(1000)
    expect(unchanged.rewardAmount).toBe(1000)
    expect(await prisma.walletTransaction.count({ where: { relatedType: 'invite_reward_ledger', relatedId: ledger.id } })).toBe(0)
  })

  it('is idempotent and leaves insufficient balance pending for retry', async () => {
    const ledger = await createLedger('recovery-order-2', 500)
    await prisma.account.update({ where: { id: inviterId }, data: { balance: 0 } })
    const input = { orderType: 'sales', orderId: ledger.orderId!, orderNo: ledger.orderNo!, refundReference: 'refund-2', refundAmountCents: 1000, paidAmountCents: 1000 }
    const first = await prisma.$transaction(tx => recoverInviteRewardForRefund(tx, input))
    const duplicate = await prisma.$transaction(tx => recoverInviteRewardForRefund(tx, input))
    expect(first.status).toBe('pending_recovery')
    expect(duplicate.recoveryId).toBe(first.recoveryId)
    expect(await prisma.account.findUniqueOrThrow({ where: { id: inviterId } }).then(account => account.balance)).toBe(0)

    await prisma.account.update({ where: { id: inviterId }, data: { balance: 500 } })
    const retryLot = await prisma.walletFundingLot.create({ data: { accountId: inviterId, fundingType: 'commission', sourceType: 'invite_reward_fixture', sourceId: `fixture-${Date.now()}-retry`, originalAmount: 500, remainingAmount: 500, refundableAmount: 0, withdrawableAmount: 500, status: 'active' } })
    await prisma.walletFundingMovement.create({ data: { accountId: inviterId, lotId: retryLot.id, movementType: 'credit', amount: 500, relatedType: 'invite_reward_fixture', relatedId: retryLot.id, description: '邀请奖励恢复重试测试资金' } })
    const retried = await prisma.$transaction(tx => retryInviteRewardRecovery(tx, first.recoveryId!, 'contract-test'))
    expect(retried.status).toBe('recovered')
    expect(retried.recoveredAmountCents).toBe(500)
    expect(await prisma.walletTransaction.count({ where: { relatedType: 'invite_reward_recovery', relatedId: first.recoveryId } })).toBe(1)
  })

  it('does not recover register rewards or non-granted rewards', async () => {
    const register = await prisma.inviteRewardLedger.create({ data: { inviterAccountId: inviterId, invitedAccountId: invitedId, rewardAmount: 700, rewardStatus: 'granted', rewardSource: 'register_recovery_contract', rewardType: 'cash', orderId: 'register-order' } })
    const pending = await createLedger('recovery-order-pending', 700)
    await prisma.inviteRewardLedger.update({ where: { id: pending.id }, data: { rewardStatus: 'pending' } })
    const a = await prisma.$transaction(tx => recoverInviteRewardForRefund(tx, { orderType: 'rental', orderId: register.orderId!, orderNo: 'register', refundReference: 'refund-register', refundAmountCents: 100, paidAmountCents: 100 }))
    const b = await prisma.$transaction(tx => recoverInviteRewardForRefund(tx, { orderType: 'rental', orderId: pending.orderId!, orderNo: pending.orderNo!, refundReference: 'refund-pending', refundAmountCents: 100, paidAmountCents: 100 }))
    expect(a.status).toBe('none')
    expect(b.status).toBe('none')
    await prisma.inviteRewardLedger.delete({ where: { id: register.id } })
  })
})

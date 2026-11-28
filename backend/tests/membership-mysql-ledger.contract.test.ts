import { expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { recordMembershipOrder, findPublicMembershipPackageById, issueMembershipEntitlementsForPackage, getAdminMembershipBenefits, getAdminMembershipPackages, getAdminMembershipUserEntitlements, listAdminMembershipOrders, createAdminMembershipRefund, listAdminMembershipRefunds, adjustAdminMembershipGrowth, listAdminMembershipGrowthLedgers } from '../src/services/membership-service.js'

it('writes a membership purchase ledger idempotently on MySQL', async () => {
  const account = await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
  const id = `test-membership-ledger-${crypto.randomUUID()}`
  const input = { orderId: id, orderNo: id, accountId: account.id, packageId: 'plus_yearly', orderType: 'purchase' as const, paymentMethod: 'balance', amount: 9900, autoRenew: true, activated: true, occurredAt: new Date() }
  try {
    const membershipPackage = await findPublicMembershipPackageById(prisma, 'plus_yearly')
    const grants = await issueMembershipEntitlementsForPackage(prisma, { accountId: account.id, membershipPackage: membershipPackage!, sourceType: 'membership_purchase', sourceId: id, reason: '会员购买发放', validFrom: input.occurredAt })
    expect(grants.length).toBeGreaterThan(0)
    await recordMembershipOrder(prisma, input)
    await recordMembershipOrder(prisma, input)
    expect(await prisma.membershipOrder.count({ where: { orderNo: id } })).toBe(1)
    expect(await prisma.membershipOrder.findUniqueOrThrow({ where: { id } })).toMatchObject({ autoRenew: true, status: 'active' })
  } finally {
    await prisma.membershipEntitlement.deleteMany({ where: { sourceId: id } })
    await prisma.membershipOrder.deleteMany({ where: { id } })
  }
})

it('keeps benefit, package, user, order, refund and growth keyword searches case insensitive', async () => {
  const account = await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
  const benefit = await prisma.membershipBenefit.findFirstOrThrow()
  const id = `MixedCaseMembership-${crypto.randomUUID()}`
  const originalNickname = account.nickname
  try {
    expect((await getAdminMembershipBenefits(prisma, { keyword: benefit.id.toUpperCase() })).some(row => row.id === benefit.id)).toBe(true)
    expect((await getAdminMembershipPackages(prisma, { keyword: 'PLUS_YEARLY' })).some(row => row.id === 'plus_yearly')).toBe(true)
    await prisma.account.update({ where: { id: account.id }, data: { nickname: id } })
    expect((await getAdminMembershipUserEntitlements(prisma, id.toLowerCase()))?.account.id).toBe(account.id)
    await recordMembershipOrder(prisma, { orderId: id, orderNo: id, accountId: account.id, packageId: 'plus_yearly', orderType: 'purchase', paymentMethod: 'balance', amount: 9900, autoRenew: false, activated: true, occurredAt: new Date() })
    expect((await listAdminMembershipOrders(prisma, { keyword: id.toLowerCase(), page: 1, pageSize: 10 })).orders.map(row => row.id)).toContain(id)
    const refund = await createAdminMembershipRefund(prisma, { orderNo: id, amount: 100, reason: '搜索回归', refundNo: `Refund-${id}` })
    expect((await createAdminMembershipRefund(prisma, { orderNo: id, amount: 100, reason: '搜索回归', refundNo: `Refund-${id}` })).id).toBe(refund.id)
    await expect(createAdminMembershipRefund(prisma, { orderNo: id, amount: 9900, reason: '重复占用额度', refundNo: `Other-${id}` })).rejects.toThrow('剩余可申请金额')
    expect((await listAdminMembershipRefunds(prisma, { keyword: `refund-${id.toLowerCase()}`, page: 1, pageSize: 10 })).refunds.map(row => row.id)).toContain(refund.id)
    const growth = await adjustAdminMembershipGrowth(prisma, { accountId: account.id, points: 1, reason: id, operatorId: account.id, sourceId: id })
    const retry = await adjustAdminMembershipGrowth(prisma, { accountId: account.id, points: 1, reason: id, operatorId: account.id, sourceId: id })
    expect(retry.id).toBe(growth.id)
    expect(retry.balanceAfter).toBe(growth.balanceAfter)
    expect((await listAdminMembershipGrowthLedgers(prisma, { keyword: id.toLowerCase(), page: 1, pageSize: 10 })).ledgers.map(row => row.id)).toContain(growth.id)
  } finally {
    await prisma.membershipGrowthLedger.deleteMany({ where: { sourceId: id } })
    await prisma.membershipRefund.deleteMany({ where: { orderId: id } })
    await prisma.membershipOrder.deleteMany({ where: { id } })
    await prisma.account.update({ where: { id: account.id }, data: { nickname: originalNickname } })
  }
})

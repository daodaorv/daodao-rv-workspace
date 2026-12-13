import { consumeWalletCommission } from '../src/services/wallet-funding-service.js'
import { expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { reviewSegmentedHostingPayout } from '../src/services/hosting-segment-payout.js'
import { applyCommissionRefundAdjustment } from '../src/services/commission-settlement-service.js'

it('两位车主按段各自到账，并发重试不重复；退款按各自原分录累计冲减', async () => {
  const token = crypto.randomUUID().slice(0, 8)
  const owners = await Promise.all([0, 1].map(i => prisma.account.create({ data: { id: 'seg-owner-' + token + i, nickname: '测试车主' + i, phone: 'seg-' + token + i, passwordHash: 'test', userType: 'user', roles: [] } })))
  const vehicles = await Promise.all([0, 1].map(i => prisma.vehicle.create({ data: { id: 'seg-vehicle-' + token + i, storeId: 'store_sh_001', name: '测试车辆' + i, brand: '测试', model: '测试', status: 'available', seats: 2, beds: 1, transmission: 'automatic', fuelType: 'diesel', image: '', images: [], features: [], tags: [] } })))
  const amounts = [35000, 30000]
  const boundaries = ['2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z', '2026-01-03T00:00:00Z']
  const segments = await Promise.all(owners.map(async (owner, index) => {
    const binding = await prisma.hostingVehicleBinding.create({ data: { accountId: owner.id, vehicleId: vehicles[index].id, sourceType: 'test', plateNumber: crypto.randomUUID().slice(0, 8) } })
    return { role: 'hosting_owner', sourceType: 'hosting', vehicleId: binding.vehicleId, bindingId: binding.id, partyId: owner.id, amountCents: amounts[index], basisCents: 50000, startedAt: boundaries[index], endedAt: boundaries[index + 1] }
  }))
  const order = await prisma.order.create({ data: { orderNo: crypto.randomUUID(), accountId: owners[0].id, vehicleId: vehicles[1].id, pickupStoreId: vehicles[0].storeId, returnStoreId: vehicles[1].storeId, pickupTime: new Date(boundaries[0]), returnTime: new Date(boundaries[2]), status: 'completed', actualAmount: 100000, totalAmount: 100000, contactName: '分段验收', contactPhone: '13800000000', attributionSnapshot: { rentalCommissionPostedAt: boundaries[2], rentalCommissionSegments: segments } } })
  await prisma.commissionAllocation.createMany({ data: owners.map((owner, index) => ({ orderId: order.id, planId: 'segment-test', planVersion: 1, partyId: owner.id, partyRole: 'hosting_owner', basisCents: 100000, basisPoints: amounts[index] / 10, amountCents: amounts[index], status: 'approved', feeSnapshot: {}, planSnapshot: { rentalTerms: { hostingBasis: 'order_distributable' } }, attributionSnapshot: { rentalSource: { sourceType: 'hosting' } } })) })
  const settle = () => prisma.$transaction(tx => reviewSegmentedHostingPayout(tx, order.id, owners[0].id))
  await Promise.all([settle(), settle()])
  const postings = () => prisma.walletTransaction.findMany({ where: { relatedId: order.id, relatedType: 'hosting_order_income' }, orderBy: { accountId: 'asc' }, select: { accountId: true, amount: true } })
  expect(await postings()).toEqual(owners.map((owner, i) => ({ accountId: owner.id, amount: amounts[i] })))
  const adjust = (refundId: string) => prisma.$transaction(tx => applyCommissionRefundAdjustment(tx, order.id, refundId, 10000, owners[0].id))
  await adjust('partial-one'); await adjust('partial-one'); await adjust('partial-two')
  expect((await prisma.commissionAllocation.findMany({ where: { orderId: order.id }, orderBy: { partyId: 'asc' } })).map(row => row.adjustmentCents)).toEqual([7000, 6000])
  expect((await prisma.account.findMany({ where: { id: { in: owners.map(owner => owner.id) } }, orderBy: { id: 'asc' } })).map(owner => owner.balance)).toEqual([28000, 24000])
  await prisma.$transaction(tx => consumeWalletCommission(tx, { accountId: owners[0].id, amount: 27500, relatedType: 'test_spend', relatedId: order.id, description: '验收原分润已使用场景' }))
  await Promise.all([adjust('partial-three'), adjust('partial-three')])
  const recovery = await prisma.commissionAdjustment.findMany({ where: { orderId: order.id, sourceReference: 'partial-three' } })
  expect(recovery).toHaveLength(2)
  expect(recovery.find(row => row.amountCents === 3500)?.reason).toContain('剩余3000分待追偿')
  const debits = await prisma.walletTransaction.findMany({ where: { relatedType: 'commission_refund_recovery', relatedId: { in: recovery.map(row => row.id) } }, orderBy: { accountId: 'asc' } })
  expect(debits.map(row => row.amount)).toEqual([500, 3000])
  expect((await prisma.account.findMany({ where: { id: { in: owners.map(owner => owner.id) } }, orderBy: { id: 'asc' } })).map(owner => owner.balance)).toEqual([0, 21000])
  await settle()
  expect(await postings()).toHaveLength(2)
})


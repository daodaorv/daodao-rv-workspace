import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma.js'

describe('static parking database contract', () => {
  it('persists an application and its financial and review evidence atomically', async () => {
    const id = `static-parking-contract-${randomUUID()}`
    const rollback = new Error('rollback test transaction')
    await expect(prisma.$transaction(async (tx) => {
      const plan = await tx.staticParkingPlan.create({ data: {
        id, code: id, name: '露天停放测试套餐', packageFee: 59800, months: 1, vehicleType: 'motorhome_c', parkingType: 'outdoor',
        benefits: ['24h监控', '月度清洁', '电瓶养护', '水电补给', '会员权益']
      } })
      const application = await tx.staticParkingApplication.create({ data: {
        id, applicationNo: id, accountId: id, planId: plan.id, months: 1, totalFee: 59800
      } })
      expect(application.status).toBe('PENDING_REVIEW')
      expect(application.paymentStatus).toBe('UNPAID')
      await tx.staticParkingReview.create({ data: {
        applicationId: id, reviewerId: id, decision: 'APPROVED', remark: '资料审核通过'
      } })
      await tx.staticParkingPayment.create({ data: { applicationId: id, amount: 59800 } })
      await tx.staticParkingRenewal.create({ data: { applicationId: id, months: 1, amount: 59800 } })
      await tx.staticParkingRefund.create({ data: { applicationId: id, amount: 59800, reason: '提前退场' } })
      const stored = await tx.staticParkingApplication.findUniqueOrThrow({ where: { id }, include: {
        plan: true, reviews: true, payments: true, renewals: true, refunds: true
      } })
      expect(stored.totalFee).toBe(stored.plan.packageFee)
      expect(stored.reviews).toHaveLength(1)
      expect(stored.payments[0]).toMatchObject({ amount: 59800, status: 'PENDING' })
      expect(stored.renewals[0]).toMatchObject({ amount: 59800, status: 'PENDING' })
      expect(stored.refunds[0]).toMatchObject({ amount: 59800, status: 'PENDING' })
      throw rollback
    })).rejects.toBe(rollback)
    expect(await prisma.staticParkingApplication.findUnique({ where: { id } })).toBeNull()
    expect(await prisma.staticParkingPlan.findUnique({ where: { id } })).toBeNull()
  })
})

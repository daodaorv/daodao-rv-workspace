import type { PrismaClient } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/services/online-payment-gateway.js', () => ({
  queryOnlinePayment: vi.fn(), queryOnlineRefund: vi.fn()
}))
vi.mock('../src/services/online-payment-service.js', () => ({
  settleOnlinePayment: vi.fn(), settleOnlineRefund: vi.fn(), isLateReceiptRefund: vi.fn(() => false)
}))

import * as gateway from '../src/services/online-payment-gateway.js'
import * as service from '../src/services/online-payment-service.js'
import { nextPaymentPollDelayMs, reconcileOnlinePayments, reconcileOnlineRefunds, refundPollDelayMs } from '../src/services/online-payment-reconciliation-worker.js'

const now = new Date('2026-11-09T02:00:00.000Z')

beforeEach(() => vi.clearAllMocks())

describe('在线支付和退款补偿', () => {
  it('退避间隔有上限，退款五分钟后降低查询频率', () => {
    expect([0, 1, 2, 5, 99].map(nextPaymentPollDelayMs)).toEqual([30_000, 60_000, 180_000, 1_800_000, 1_800_000])
    expect(refundPollDelayMs(new Date(now.getTime() - 60_000), now)).toBe(60_000)
    expect(refundPollDelayMs(new Date(now.getTime() - 6 * 60_000), now)).toBe(300_000)
  })

  it('同一待确认支付单限频，只有渠道查到 SUCCESS 才结算', async () => {
    const payment = { id: 'p1', paymentNo: 'ON-test', paymentMethod: 'wechat', paymentParams: { mode: 'online' } }
    const prisma = { payment: { findMany: vi.fn().mockResolvedValue([payment]) } } as unknown as PrismaClient
    const schedule = new Map()
    vi.mocked(gateway.queryOnlinePayment).mockResolvedValueOnce(null).mockResolvedValueOnce({
      provider: 'wechat', paymentNo: payment.paymentNo, transactionId: 'wx-transaction', amount: 100,
      appId: 'wx-app', merchantId: 'mch', payerId: 'payer', paidAt: now
    })
    expect((await reconcileOnlinePayments(prisma, now, schedule)).queried).toBe(1)
    expect((await reconcileOnlinePayments(prisma, new Date(now.getTime() + 10_000), schedule)).queried).toBe(0)
    expect(service.settleOnlinePayment).not.toHaveBeenCalled()
    expect((await reconcileOnlinePayments(prisma, new Date(now.getTime() + 30_000), schedule)).queried).toBe(1)
    expect(service.settleOnlinePayment).toHaveBeenCalledTimes(1)
  })

  it('退款查单只在 SUCCESS 结算，异常状态不伪造成功', async () => {
    const refund = { id: 'r1', refundNo: 'RF-test', paymentNo: 'ON-test', submittedAt: now,
      lastQueriedAt: null, payment: { paymentMethod: 'wechat' } }
    const updateMany = vi.fn().mockResolvedValue({ count: 1 })
    const prisma = { paymentRefund: { findMany: vi.fn().mockResolvedValue([refund]), updateMany } } as unknown as PrismaClient
    const warn = vi.fn()
    vi.mocked(gateway.queryOnlineRefund).mockResolvedValueOnce({ provider: 'wechat', refundNo: 'RF-test',
      paymentNo: 'ON-test', amount: 100, status: 'ABNORMAL' }).mockResolvedValueOnce({ provider: 'wechat',
      refundNo: 'RF-test', paymentNo: 'ON-test', amount: 100, status: 'SUCCESS' })
    await reconcileOnlineRefunds(prisma, now, warn)
    expect(service.settleOnlineRefund).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledWith('在线退款单 RF-test 渠道状态 ABNORMAL，需要财务核查')
    await reconcileOnlineRefunds(prisma, now, warn)
    expect(service.settleOnlineRefund).toHaveBeenCalledTimes(1)
    expect(updateMany).toHaveBeenCalledTimes(2)
  })

  it('已进入核查的迟到退款查到 CLOSED 时保存渠道终态', async () => {
    const refund = { id: 'r1', paymentId: 'p1', refundNo: 'RF-late', paymentNo: 'ON-test', submittedAt: now,
      channelStatus: 'ABNORMAL', lastQueriedAt: null, payment: { paymentMethod: 'wechat' } }
    const prisma = { paymentRefund: { findMany: vi.fn().mockResolvedValue([refund]),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }) } } as unknown as PrismaClient
    const notice = { provider: 'wechat', refundNo: refund.refundNo, paymentNo: refund.paymentNo, amount: 100, status: 'CLOSED' } as const
    vi.mocked(service.isLateReceiptRefund).mockReturnValueOnce(true)
    vi.mocked(gateway.queryOnlineRefund).mockResolvedValueOnce(notice)
    await reconcileOnlineRefunds(prisma, now)
    expect(service.settleOnlineRefund).toHaveBeenCalledExactlyOnceWith(notice)
  })
})

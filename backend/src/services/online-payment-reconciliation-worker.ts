import type { FastifyInstance } from 'fastify'
import type { PrismaClient } from '@prisma/client'
import { queryOnlinePayment, queryOnlineRefund, type PaymentProvider } from './online-payment-gateway.js'
import { parkingCancellationSource } from './static-parking-lifecycle.js'
import { refreshTourRefund } from './tour-refund-service.js'
import { isLateReceiptRefund, settleOnlinePayment, settleOnlineRefund } from './online-payment-service.js'

const PAYMENT_SCAN_LIMIT = 500
const PAYMENT_QUERY_LIMIT = 20
const PAYMENT_LOOKBACK_MS = 7 * 24 * 60 * 60_000
const PAYMENT_POLL_MS = [30_000, 60_000, 3 * 60_000, 5 * 60_000, 10 * 60_000, 30 * 60_000] as const
const REFUND_SCAN_LIMIT = 20

export function nextPaymentPollDelayMs(attempt: number): number {
  return PAYMENT_POLL_MS[Math.min(Math.max(0, attempt), PAYMENT_POLL_MS.length - 1)]
}

export function refundPollDelayMs(submittedAt: Date | null, now: Date): number {
  return submittedAt && now.getTime() - submittedAt.getTime() > 5 * 60_000 ? 5 * 60_000 : 60_000
}

type PaymentPoll = { attempts: number; nextAt: number }

/** Query uncertain channel attempts. Only a confirmed channel result may settle local money. */
export async function reconcileOnlinePayments(
  prisma: PrismaClient,
  now = new Date(),
  paymentSchedule = new Map<string, PaymentPoll>(),
  onError: (message: string) => void = () => undefined
) {
  const payments = await prisma.payment.findMany({
    where: {
      status: 'pending', paymentMethod: { in: ['wechat', 'alipay'] },
      createdAt: { gte: new Date(now.getTime() - PAYMENT_LOOKBACK_MS) }
    },
    select: { id: true, paymentNo: true, paymentMethod: true, paymentParams: true },
    orderBy: { createdAt: 'desc' }, take: PAYMENT_SCAN_LIMIT
  })
  const activeIds = new Set(payments.map(payment => payment.id))
  for (const id of paymentSchedule.keys()) if (!activeIds.has(id)) paymentSchedule.delete(id)
  let queried = 0
  for (const payment of payments) {
    if (queried >= PAYMENT_QUERY_LIMIT) break
    const params = payment.paymentParams
    if (!params || typeof params !== 'object' || Array.isArray(params) || params.mode !== 'online') continue
    const previous = paymentSchedule.get(payment.id)
    if (previous && previous.nextAt > now.getTime()) continue
    const attempts = previous?.attempts ?? 0
    paymentSchedule.set(payment.id, { attempts: attempts + 1, nextAt: now.getTime() + nextPaymentPollDelayMs(attempts) })
    queried++
    try {
      const notice = await queryOnlinePayment(payment.paymentMethod as PaymentProvider, payment.paymentNo)
      if (notice) {
        await settleOnlinePayment(notice)
        paymentSchedule.delete(payment.id)
      }
    } catch {
      paymentSchedule.set(payment.id, { attempts: attempts + 1, nextAt: now.getTime() + Math.max(5 * 60_000, nextPaymentPollDelayMs(attempts)) })
      onError(`在线支付单 ${payment.paymentNo} 查单暂不可用，将按退避间隔重试`)
    }
  }
  return { scanned: payments.length, queried }
}

/** 补偿统一业务支付（钱包充值、会员购买等），避免只扫描旧 Payment 表导致业务款项长期不入账。 */
export async function reconcileUnifiedBusinessPayments(
  prisma: PrismaClient,
  now = new Date(),
  paymentSchedule = new Map<string, PaymentPoll>(),
  onError: (message: string) => void = () => undefined
) {
  const payments = await prisma.businessOnlinePayment.findMany({
    where: { status: 'pending', provider: { in: ['wechat', 'alipay'] }, createdAt: { gte: new Date(now.getTime() - PAYMENT_LOOKBACK_MS) } },
    select: { id: true, paymentNo: true, provider: true }, orderBy: { createdAt: 'desc' }, take: PAYMENT_SCAN_LIMIT
  })
  const activeIds = new Set(payments.map(payment => `unified:${payment.id}`))
  for (const id of paymentSchedule.keys()) if (id.startsWith('unified:') && !activeIds.has(id)) paymentSchedule.delete(id)
  let queried = 0
  for (const payment of payments) {
    if (queried >= PAYMENT_QUERY_LIMIT) break
    const key = `unified:${payment.id}`
    const previous = paymentSchedule.get(key)
    if (previous && previous.nextAt > now.getTime()) continue
    const attempts = previous?.attempts ?? 0
    paymentSchedule.set(key, { attempts: attempts + 1, nextAt: now.getTime() + nextPaymentPollDelayMs(attempts) })
    queried++
    try {
      const notice = await queryOnlinePayment(payment.provider as PaymentProvider, payment.paymentNo)
      if (notice) {
        const { settleUnifiedBusinessPayment } = await import('./unified-business-payment-service.js')
        await settleUnifiedBusinessPayment(notice)
        paymentSchedule.delete(key)
      }
    } catch {
      paymentSchedule.set(key, { attempts: attempts + 1, nextAt: now.getTime() + Math.max(5 * 60_000, nextPaymentPollDelayMs(attempts)) })
      onError(`统一业务支付单 ${payment.paymentNo} 查单暂不可用，将按退避间隔重试`)
    }
  }
  return { scanned: payments.length, queried }
}

export async function reconcileOnlineRefunds(
  prisma: PrismaClient,
  now = new Date(),
  onError: (message: string) => void = () => undefined
) {
  const refunds = await prisma.paymentRefund.findMany({
    where: { status: 'processing', payment: { paymentMethod: { in: ['wechat', 'alipay'] } } },
    include: { payment: { select: { paymentMethod: true } } },
    orderBy: { lastQueriedAt: 'asc' }, take: REFUND_SCAN_LIMIT
  })
  let queried = 0
  for (const refund of refunds) {
    const delay = refundPollDelayMs(refund.submittedAt, now)
    if (refund.lastQueriedAt && now.getTime() - refund.lastQueriedAt.getTime() < delay) continue
    const claimed = await prisma.paymentRefund.updateMany({
      where: { id: refund.id, status: 'processing', lastQueriedAt: refund.lastQueriedAt },
      data: { lastQueriedAt: now }
    })
    if (!claimed.count) continue
    queried++
    try {
      const notice = await queryOnlineRefund(refund.payment.paymentMethod as PaymentProvider, refund.refundNo, refund.paymentNo)
      if (notice?.status === 'SUCCESS') await settleOnlineRefund(notice)
      else if (notice?.status === 'CLOSED' || notice?.status === 'ABNORMAL') {
        if (isLateReceiptRefund(refund) && (notice.status === 'CLOSED' || refund.channelStatus !== 'ABNORMAL')) await settleOnlineRefund(notice)
        onError(`在线退款单 ${refund.refundNo} 渠道状态 ${notice.status}，需要财务核查`)
      }
    } catch {
      onError(`在线退款单 ${refund.refundNo} 查单暂不可用，将按间隔重试`)
    }
  }
  return { scanned: refunds.length, queried }
}

async function reconcileTourRefunds(db: PrismaClient, now: Date, onError: (message: string) => void) {
  const before = new Date(now.getTime() - 5 * 60_000)
  const refunds = await db.tourBookingRefund.findMany({ where: { status: 'processing', updatedAt: { lte: before } }, orderBy: { updatedAt: 'asc' }, take: REFUND_SCAN_LIMIT, select: { id: true, refundNo: true, updatedAt: true } })
  for (const refund of refunds) {
    const claim = await db.tourBookingRefund.updateMany({ where: { id: refund.id, updatedAt: refund.updatedAt, status: 'processing' }, data: { updatedAt: now } })
    if (!claim.count) continue
    try { await refreshTourRefund(db, refund.refundNo) }
    catch { onError('旅游退款渠道核对待重试：' + refund.refundNo) }
  }
}

export async function reconcileParkingCancellationRefunds(db: PrismaClient, now = new Date(), onError: (message: string) => void = () => undefined) {
  const refunds = await db.businessOnlineRefund.findMany({
    where: {
      businessType: { in: ['static_parking', 'static_parking_renewal'] },
      metadata: { path: '$.source', equals: parkingCancellationSource },
      status: { in: ['APPROVED', 'PROCESSING', 'SUBMITTING', 'ABNORMAL'] },
      updatedAt: { lte: new Date(now.getTime() - 60_000) }
    },
    select: { id: true, refundNo: true, status: true, updatedAt: true },
    orderBy: { updatedAt: 'asc' }, take: REFUND_SCAN_LIMIT
  })
  const { refreshParkingCancellationRefund, submitUnifiedBusinessRefund } = await import('./unified-business-payment-service.js')
  for (const refund of refunds) {
    const claim = await db.businessOnlineRefund.updateMany({
      where: { id: refund.id, updatedAt: refund.updatedAt, status: refund.status }, data: { updatedAt: now }
    })
    if (!claim.count) continue
    try {
      if (refund.status === 'APPROVED') await submitUnifiedBusinessRefund({ refundNo: refund.refundNo })
      else await refreshParkingCancellationRefund(refund.refundNo)
    } catch {
      onError(`静态停放退款单 ${refund.refundNo} 待渠道核对`)
    }
  }
}

export function startOnlinePaymentReconciliationWorker(app: FastifyInstance) {
  const schedule = new Map<string, PaymentPoll>()
  let busy = false
  const timer = setInterval(async () => {
    if (busy) return
    busy = true
    try {
      await reconcileOnlinePayments(app.prisma, new Date(), schedule, message => app.log.warn(message))
      await reconcileUnifiedBusinessPayments(app.prisma, new Date(), schedule, message => app.log.warn(message))
      await reconcileOnlineRefunds(app.prisma, new Date(), message => app.log.warn(message))
      await reconcileTourRefunds(app.prisma, new Date(), message => app.log.warn(message))
      await reconcileParkingCancellationRefunds(app.prisma, new Date(), message => app.log.warn(message))
    } catch {
      app.log.warn('在线支付与退款补偿检查失败，将在下一周期重试')
    } finally {
      busy = false
    }
  }, 30_000)
  timer.unref()
  app.addHook('onClose', async () => { clearInterval(timer) })
}

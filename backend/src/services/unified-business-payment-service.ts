import { lockParkingApplication, notifyParkingStorePaid, parkingCancellationSource, queueParkingChannelCancellation } from './static-parking-lifecycle.js'
import { acquireTransactionLock } from '../lib/transaction-lock.js'
import { hostingCostPaymentType, lockHostingCost, readPayableHostingCost, recordHostingCostPayment } from './hosting-cost-payment.js'
import { randomBytes } from 'node:crypto'
import type { Prisma } from '@prisma/client'
import { advanceRentalAfterIncidentTopUp } from './rental-incident-top-up.js'
import { prisma } from '../lib/prisma.js'
import { addStaticParkingMonths } from '../lib/static-parking-months.js'
import { paymentError, prepareOnlinePayment, queryOnlinePayment, queryOnlineRefund, submitOnlineRefund, type PaymentNotice, type PaymentProvider, type RefundNotice } from './online-payment-gateway.js'
import { issueMembershipEntitlementsForPackage } from './membership-service.js'
import { createWalletTransaction, generateWalletFreezeNo, yuanToCents } from './wallet-service.js'
import { createFinancialPosting } from './financial-posting-service.js'
import { selectRechargeCampaign } from './wallet-recharge-campaign-service.js'
import { creditWalletFunding, FUNDING_TYPES, reserveWalletRechargeFunding, reclaimWalletBonus } from './wallet-funding-service.js'

/** Business payment types intentionally exclude modules that are only reserved for future integration. */
export type UnifiedBusinessType = 'membership' | 'wallet' | 'static_parking' | 'static_parking_renewal' | 'incident_top_up' | 'order_guarantee' | 'enterprise_master' | 'enterprise_guarantee' | 'hosting_cost'
export const unifiedBusinessPaymentTypes = ['membership', 'wallet', 'static_parking', 'static_parking_renewal', 'incident_top_up', 'order_guarantee', 'enterprise_master', 'enterprise_guarantee', hostingCostPaymentType] as const

type Tx = Prisma.TransactionClient

/** 为租赁保证金释放创建原支付渠道退款申请；绝不写入用户钱包。 */
export async function queueOrderGuaranteeRefund(tx: Tx, input: { guaranteeId: string; accountId: string; amount: number; reason: string }) {
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) return null
  const payment = await tx.businessOnlinePayment.findFirst({ where: { businessType: 'order_guarantee', businessId: input.guaranteeId, accountId: input.accountId, status: 'success' }, orderBy: { createdAt: 'desc' } })
  if (!payment) return null
  const existing = await tx.businessOnlineRefund.findFirst({ where: { paymentId: payment.id, businessType: 'order_guarantee', businessId: input.guaranteeId }, orderBy: { createdAt: 'desc' } })
  if (existing) return ['CLOSED', 'REJECTED', 'ABNORMAL'].includes(existing.status) ? null : existing
  return tx.businessOnlineRefund.create({ data: { refundNo: generateBusinessPaymentNo('BR'), paymentId: payment.id, businessType: 'order_guarantee', businessId: input.guaranteeId, accountId: input.accountId, provider: payment.provider, amount: Math.min(input.amount, payment.amount), reason: input.reason, idempotencyKey: `guarantee-release:${input.guaranteeId}:${input.amount}`, metadata: { source: 'guarantee_release' }, status: 'PENDING_REVIEW' } })
}

function generateBusinessPaymentNo(prefix = 'BP') {
  return `${prefix}${randomBytes(15).toString('hex')}`
}

export async function queueCancelledOrderGuaranteeRefunds(tx: Tx, orderId: string) {
  const ledgers = await tx.orderGuaranteeLedger.findMany({ where: { orderId, status: { in: ['frozen', 'partially_deducted'] }, frozenAmount: { gt: 0 } } })
  for (const ledger of ledgers) {
    const refund = await queueOrderGuaranteeRefund(tx, {
      guaranteeId: ledger.id, accountId: ledger.accountId, amount: ledger.frozenAmount, reason: '订单取消，退回已缴保证金'
    })
    await tx.orderGuaranteeLedger.update({ where: { id: ledger.id }, data: {
      status: refund ? 'refund_pending' : 'manual_refund_review',
      operationRemark: refund ? '已登记原支付渠道退款' : '缺少原支付凭证，需财务核查'
    } })
  }
}

export function assertUnifiedBusinessType(value: string): asserts value is UnifiedBusinessType {
  if (!unifiedBusinessPaymentTypes.includes(value as UnifiedBusinessType)) {
    throw paymentError('该业务暂未开通微信/支付宝在线支付', 409)
  }
}

export async function createUnifiedBusinessPayment(input: {
  businessType: UnifiedBusinessType
  businessId: string
  accountId: string
  provider: PaymentProvider
  amount: number
  authCode: string
  metadata?: Record<string, unknown>
}) {
  assertUnifiedBusinessType(input.businessType)
  if (input.businessType === 'enterprise_guarantee') throw paymentError('企业保证金仅支持钱包本金交款', 409)
  if (!Number.isInteger(input.amount) || input.amount <= 0) throw paymentError('支付金额无效', 400)
  const gateway = await prepareOnlinePayment(input.provider, input.authCode)
  const payment = await prisma.$transaction(async tx => {
    if (input.businessType === 'order_guarantee') {
      const [parent] = await tx.$queryRaw<Array<{ status: string }>>`
        SELECT o.status FROM \`Order\` o JOIN OrderGuaranteeLedger g ON g.orderId = o.id
        WHERE g.id = ${input.businessId} AND g.accountId = ${input.accountId} FOR UPDATE
      `
      if (!parent || !['confirmed', 'ready'].includes(parent.status)) throw paymentError('当前订单状态不能支付保证金', 409)
      const ledger = await tx.orderGuaranteeLedger.findUniqueOrThrow({ where: { id: input.businessId } })
      if (ledger.status !== 'pending' || ledger.amount !== input.amount) throw paymentError('保证金状态或金额已变化，请刷新订单', 409)
    }
    if (input.businessType === hostingCostPaymentType) {
      await lockHostingCost(tx, input.businessId)
      const charge = await readPayableHostingCost(tx, input.businessId, input.accountId)
      if (charge.status !== 'pending' || charge.amount !== input.amount) throw paymentError('成本单状态或金额已变化，请刷新后重试', 409)
    }
    if (input.businessType === 'incident_top_up') {
      const [parent] = await tx.$queryRaw<Array<{ status: string }>>`
        SELECT o.status FROM \`Order\` o JOIN OrderIncidentTopUp t ON t.orderId = o.id
        WHERE t.id = ${input.businessId} AND o.accountId = ${input.accountId} FOR UPDATE
      `
      if (!parent || parent.status !== 'settled_pending_payment') throw paymentError('当前订单状态不能支付异常补款', 409)
      const topUp = await tx.orderIncidentTopUp.findUnique({ where: { id: input.businessId } })
      if (!topUp || topUp.accountId !== input.accountId || topUp.amount !== input.amount || topUp.status !== 'pending' || (topUp.expiresAt && topUp.expiresAt <= new Date())) throw paymentError('补款单状态或金额已变化，请刷新订单', 409)
    }
    if (input.businessType === 'static_parking' || input.businessType === 'static_parking_renewal') {
      const renewal = input.businessType === 'static_parking_renewal'
        ? await tx.staticParkingRenewal.findUnique({ where: { id: input.businessId } })
        : null
      const applicationId = renewal?.applicationId ?? input.businessId
      await lockParkingApplication(tx, applicationId)
      const application = await tx.staticParkingApplication.findFirst({ where: { id: applicationId, accountId: input.accountId } })
      const payable = renewal
        ? application && ['APPROVED', 'ACTIVE'].includes(application.status) && application.paymentStatus === 'PAID' && renewal.status === 'PENDING' && renewal.amount === input.amount
        : input.businessType === 'static_parking' && application?.status === 'APPROVED' && application.paymentStatus === 'UNPAID' && application.totalFee === input.amount
      if (!payable) throw paymentError('停放申请状态或金额已变化，请刷新后重试', 409)
    }
    await acquireTransactionLock(tx, `business_payment:${input.businessType}:${input.businessId}`)
    const existing = await tx.businessOnlinePayment.findFirst({ where: { businessType: input.businessType, businessId: input.businessId, status: { in: ['pending', 'success'] } }, orderBy: { createdAt: 'desc' } })
    if (existing) {
      const metadata = existing.paymentParams as Prisma.JsonObject | null
      if (existing.accountId !== input.accountId || existing.provider !== input.provider || existing.amount !== input.amount || metadata?.payerId !== gateway.payerId || metadata?.appId !== gateway.appId || metadata?.merchantId !== gateway.merchantId) throw paymentError('已有支付单处理中，请先确认原支付结果', 409)
      return existing
    }
    const rechargeCampaign = input.businessType === 'wallet' ? await selectRechargeCampaign(tx, input.amount) : null
    return tx.businessOnlinePayment.create({ data: {
      paymentNo: generateBusinessPaymentNo(), businessType: input.businessType, businessId: input.businessId,
      accountId: input.accountId, provider: input.provider, amount: input.amount, status: 'pending',
      paymentParams: { ...(input.metadata as Prisma.InputJsonObject ?? {}), mode: 'online', appId: gateway.appId, merchantId: gateway.merchantId, payerId: gateway.payerId, ...(rechargeCampaign ? { rechargeCampaignSnapshot: rechargeCampaign.snapshot } : {}) }
    } })
  })
  if (payment.status === 'success') return { ...payment, paymentParams: null }
  let client: Record<string, string>
  try { client = await gateway.create(payment.paymentNo, payment.amount) }
  catch { throw paymentError('支付下单结果待确认，请重试原支付单', 502) }
  const updated = await prisma.businessOnlinePayment.update({ where: { id: payment.id }, data: { paymentParams: { ...(payment.paymentParams as Prisma.JsonObject), client } } })
  return { ...updated, paymentParams: client }
}

/** Called by the shared channel callback after signature verification. It is safe to call repeatedly. */
export async function settleUnifiedBusinessPayment(notice: PaymentNotice) {
  const source = await prisma.businessOnlinePayment.findUnique({ where: { paymentNo: notice.paymentNo }, select: { businessType: true, businessId: true } })
  const parentOrderId = source?.businessType === 'order_guarantee'
    ? (await prisma.orderGuaranteeLedger.findUnique({ where: { id: source.businessId }, select: { orderId: true } }))?.orderId
    : source?.businessType === 'incident_top_up'
      ? (await prisma.orderIncidentTopUp.findUnique({ where: { id: source.businessId }, select: { orderId: true } }))?.orderId
      : undefined
  const parkingApplicationId = source?.businessType === 'static_parking'
    ? source.businessId
    : source?.businessType === 'static_parking_renewal'
      ? (await prisma.staticParkingRenewal.findUnique({ where: { id: source.businessId }, select: { applicationId: true } }))?.applicationId
      : undefined
  let cancellationRefundNo: string | undefined
  const settled = await prisma.$transaction(async tx => {
    if (parkingApplicationId) await lockParkingApplication(tx, parkingApplicationId)
    if (parentOrderId) await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${parentOrderId} FOR UPDATE`
    if (source?.businessType === hostingCostPaymentType) await lockHostingCost(tx, source.businessId)
    await acquireTransactionLock(tx, `${notice.provider}:${notice.transactionId}`)
    await tx.$queryRaw`SELECT \`id\` FROM \`BusinessOnlinePayment\` WHERE \`paymentNo\` = ${notice.paymentNo} FOR UPDATE`
    const payment = await tx.businessOnlinePayment.findUnique({ where: { paymentNo: notice.paymentNo } })
    if (!payment) return false
    if (payment.provider !== notice.provider || payment.amount !== notice.amount) throw paymentError('支付通知与业务支付单不匹配', 409)
    const metadata = payment.paymentParams as Prisma.JsonObject | null
    if (metadata?.appId !== notice.appId || metadata?.merchantId !== notice.merchantId || metadata?.payerId !== notice.payerId) throw paymentError('支付通知收款主体不匹配', 409)
    if (payment.status === 'success') {
      if (payment.channelTransactionId !== notice.transactionId) throw paymentError('渠道交易号冲突', 409)
      if (parkingApplicationId) {
        const refund = await tx.businessOnlineRefund.findUnique({ where: { idempotencyKey: `parking-cancel:${payment.id}` } })
        if (refund?.status === 'APPROVED') cancellationRefundNo = refund.refundNo
      }
      return true
    }
    if (payment.status !== 'pending') throw paymentError('支付单状态不可入账', 409)
    const used = await tx.financialPostingLedger.findUnique({ where: { idempotencyKey: `online_payment:${notice.provider}:${notice.transactionId}` } })
    if (used) throw paymentError('渠道交易已用于其他支付单', 409)
    await tx.$queryRaw`SELECT \`id\` FROM \`Account\` WHERE \`id\` = ${payment.accountId} FOR UPDATE`
    await tx.businessOnlinePayment.update({ where: { id: payment.id }, data: { status: 'success', channelTransactionId: notice.transactionId, paidAt: notice.paidAt, paymentParams: { ...metadata, transactionId: notice.transactionId } } })
    if (payment.businessType === 'membership') {
      const order = await tx.membershipOrder.findUniqueOrThrow({ where: { id: payment.businessId }, include: { package: { include: { packageBenefits: { include: { benefit: true } } } } } })
      const account = await tx.account.findUniqueOrThrow({ where: { id: order.accountId } })
      if (order.status !== 'pending' || yuanToCents(order.amount) !== payment.amount) throw paymentError('会员订单状态或金额已变化，请财务核查', 409)
      const base = account.memberEndsAt && account.memberEndsAt > notice.paidAt ? account.memberEndsAt : notice.paidAt
      const duration = Number(metadata?.durationMonths ?? order.package.durationMonths)
      const end = new Date(base); end.setMonth(end.getMonth() + duration)
      await tx.account.update({ where: { id: order.accountId }, data: { memberTagName: 'PLUS会员', memberStartedAt: account.memberStartedAt ?? notice.paidAt, memberEndsAt: end, memberAutoRenew: order.autoRenew, memberPackageId: order.packageId } })
      await tx.membershipOrder.update({ where: { id: order.id }, data: { status: 'active', statusText: '已激活', paidAt: notice.paidAt, activatedAt: notice.paidAt } })
      await tx.businessOnlinePayment.update({ where: { id: payment.id }, data: { paymentParams: { ...metadata, transactionId: notice.transactionId, membershipBefore: { memberTagName: account.memberTagName, memberStartedAt: account.memberStartedAt?.toISOString() ?? null, memberEndsAt: account.memberEndsAt?.toISOString() ?? null, memberPackageId: account.memberPackageId, memberAutoRenew: account.memberAutoRenew }, membershipValidFrom: base.toISOString(), membershipValidUntil: end.toISOString() } } })
      await issueMembershipEntitlementsForPackage(tx, { accountId: order.accountId, membershipPackage: order.package, sourceType: order.orderType === 'renew' ? 'membership_renew' : 'membership_purchase', sourceId: order.orderNo, reason: '在线支付成功发放会员权益', validFrom: notice.paidAt })
    } else if (payment.businessType === 'wallet') {
      const existing = await tx.walletTransaction.findFirst({ where: { relatedType: 'business_online_payment', relatedId: payment.id } })
      if (!existing) {
        const snapshot = metadata?.rechargeCampaignSnapshot as Prisma.JsonObject | undefined
        const claim = snapshot?.id ? await tx.walletRechargeCampaignClaim.create({ data: { campaignId: String(snapshot.id), accountId: payment.accountId, paymentId: payment.id, principalAmount: payment.amount, bonusAmount: Number(snapshot.rewardCents ?? 0), campaignSnapshot: snapshot } }) : null
        await creditWalletFunding(tx, { accountId: payment.accountId, fundingType: FUNDING_TYPES.PRINCIPAL, amount: payment.amount, sourceType: 'wallet_recharge', sourceId: payment.id, refundable: true, description: `在线充值本金 ¥${(payment.amount / 100).toFixed(2)}`, relatedType: 'business_online_payment', relatedId: payment.id })
        if (claim && claim.bonusAmount > 0) await creditWalletFunding(tx, { accountId: payment.accountId, fundingType: FUNDING_TYPES.BONUS, amount: claim.bonusAmount, sourceType: 'wallet_recharge_bonus', sourceId: claim.id, campaignClaimId: claim.id, refundable: false, description: `充值奖励 ¥${(claim.bonusAmount / 100).toFixed(2)}`, relatedType: 'business_online_payment', relatedId: payment.id })
        const account = await tx.account.findUniqueOrThrow({ where: { id: payment.accountId }, select: { balance: true } })
        const balanceAfter = account.balance
        await createWalletTransaction(tx, { accountId: payment.accountId, type: 'INCOME', source: 'RECHARGE', status: 'success', amount: payment.amount, balanceAfter, description: `在线充值 ¥${(payment.amount / 100).toFixed(2)}`, relatedType: 'business_online_payment', relatedId: payment.id })
      }
    } else if (payment.businessType === 'enterprise_master') {
      const master = await tx.enterpriseMasterOrder.findUniqueOrThrow({ where: { id: payment.businessId } })
      if (master.accountId !== payment.accountId || !['quoted', 'pending_payment'].includes(master.status) || master.actualAmount !== payment.amount) throw paymentError('企业主订单状态或金额已变化，请财务核查', 409)
      await tx.enterpriseMasterOrder.update({ where: { id: master.id }, data: { status: 'paid', paymentStatus: 'paid', paidAmount: payment.amount } })
    } else if (payment.businessType === 'order_guarantee') {
      const guarantee = await tx.orderGuaranteeLedger.findUniqueOrThrow({ where: { id: payment.businessId } })
      if (guarantee.accountId !== payment.accountId || guarantee.status !== 'pending' || guarantee.amount !== payment.amount) throw paymentError('保证金支付状态或金额已变化，请财务核查', 409)
      const parent = await tx.order.findUniqueOrThrow({ where: { id: guarantee.orderId }, select: { status: true, pricingSnapshot: true } })
      if (!['confirmed', 'ready'].includes(parent.status)) {
        const refundNo = generateBusinessPaymentNo('BR')
        await tx.orderGuaranteeLedger.update({ where: { id: guarantee.id }, data: { status: 'refund_pending', frozenAmount: payment.amount, operatedAt: notice.paidAt, operationRemark: '订单已不满足保证金支付条件，已生成原路退款待审核' } })
        await tx.businessOnlineRefund.create({ data: { refundNo, paymentId: payment.id, businessType: payment.businessType, businessId: payment.businessId, accountId: payment.accountId, provider: payment.provider, amount: payment.amount, reason: '订单状态已变化，保证金支付自动原路退款', idempotencyKey: `late-guarantee-refund:${payment.id}`, metadata: { autoGenerated: true }, status: 'PENDING_REVIEW' } })
      } else {
        await tx.orderGuaranteeLedger.update({ where: { id: guarantee.id }, data: { status: 'frozen', frozenAmount: guarantee.amount, operatedAt: notice.paidAt } })
      }
      await createFinancialPosting(tx, { postingType: 'guarantee_freeze', direction: 'internal', amount: payment.amount, accountId: guarantee.accountId, orderId: guarantee.orderId, orderNo: guarantee.orderNo, relatedType: 'order_guarantee_ledger', relatedId: guarantee.id, idempotencyKey: `rental-guarantee-freeze:${payment.id}`, description: '租赁保证金到账并冻结', postedAt: notice.paidAt })
    } else if (payment.businessType === 'enterprise_guarantee') {
      const guarantee = await tx.enterpriseGuaranteeLedger.findUniqueOrThrow({ where: { id: payment.businessId } })
      if (guarantee.version || guarantee.accountId !== payment.accountId || guarantee.status !== 'pending' || guarantee.amount !== payment.amount) throw paymentError('企业保证金支付状态或金额已变化，请财务核查', 409)
      await tx.enterpriseGuaranteeLedger.update({ where: { id: guarantee.id }, data: { status: 'frozen', frozenAmount: guarantee.amount, operatedAt: notice.paidAt } })
    } else if (payment.businessType === 'incident_top_up') {
      await tx.$queryRaw`SELECT o.id FROM \`Order\` o JOIN \`OrderIncidentTopUp\` t ON t.orderId = o.id WHERE t.id = ${payment.businessId} FOR UPDATE`
      const topUp = await tx.orderIncidentTopUp.findUniqueOrThrow({ where: { id: payment.businessId } })
      if (topUp.accountId !== payment.accountId || topUp.status !== 'pending' || topUp.amount !== payment.amount) throw paymentError('补款单状态或金额已变化，请财务核查', 409)
      await tx.orderIncidentTopUp.update({ where: { id: topUp.id }, data: { status: 'paid', paidAt: notice.paidAt } })
      const pending = await tx.orderIncidentTopUp.count({ where: { resolutionId: topUp.resolutionId, status: { in: ['pending', 'expired'] } } })
      if (pending === 0) {
        const resolution = await tx.orderIncidentResolutionLedger.update({ where: { id: topUp.resolutionId }, data: { status: 'settled', settledAt: notice.paidAt }, select: { orderId: true } })
        await advanceRentalAfterIncidentTopUp(tx, resolution.orderId)
      }
    } else if (payment.businessType === hostingCostPaymentType) {
      const charge = await readPayableHostingCost(tx, payment.businessId, payment.accountId, false)
      if (charge.status !== 'pending' || charge.amount !== payment.amount) throw paymentError('成本单状态或金额已变化，请财务核查', 409)
      await recordHostingCostPayment(tx, charge, notice.provider, notice.paidAt, payment.id)
    } else if (payment.businessType === 'static_parking' || payment.businessType === 'static_parking_renewal') {
      if (!parkingApplicationId) throw paymentError('停放申请不存在，请财务核查', 409)
      const renewal = payment.businessType === 'static_parking_renewal'
        ? await tx.staticParkingRenewal.findUniqueOrThrow({ where: { id: payment.businessId } })
        : null
      const application = await tx.staticParkingApplication.findUniqueOrThrow({ where: { id: parkingApplicationId } })
      if (application.accountId !== payment.accountId || (renewal?.amount ?? application.totalFee) !== payment.amount) {
        throw paymentError('停放支付金额或归属不匹配，请财务核查', 409)
      }
      if (['CANCELLED', 'REFUNDED'].includes(application.status) && !application.startAt) {
        const refund = await queueParkingChannelCancellation(tx, application.id, payment)
        cancellationRefundNo = refund.refundNo
        await tx.staticParkingApplication.update({ where: { id: application.id }, data: { status: 'CANCELLED', paymentStatus: 'PAID', refundStatus: 'PROCESSING' } })
      } else {
        const payable = renewal
          ? ['APPROVED', 'ACTIVE'].includes(application.status) && application.paymentStatus === 'PAID' && renewal.status === 'PENDING'
          : application.status === 'APPROVED' && application.paymentStatus === 'UNPAID'
        if (!payable) throw paymentError('停放申请状态已变化，请财务核查', 409)
        if (renewal) {
          await tx.staticParkingRenewal.update({ where: { id: renewal.id }, data: { status: 'PAID' } })
          if (application.endAt) {
            const next = addStaticParkingMonths(application.endAt, renewal.months)
            await tx.staticParkingApplication.update({ where: { id: application.id }, data: { endAt: next, nextRenewalAt: next } })
          }
        } else {
          await tx.staticParkingApplication.update({ where: { id: application.id }, data: { paymentStatus: 'PAID' } })
          await notifyParkingStorePaid(tx, application)
        }
      }
      await tx.staticParkingPayment.create({ data: { applicationId: application.id, amount: payment.amount, status: 'PAID', transactionNo: notice.transactionId } })
    }
    await createFinancialPosting(tx, { postingType: 'online_payment', direction: 'inbound', amount: payment.amount, accountId: payment.accountId, relatedType: `${payment.businessType}_payment`, relatedId: payment.id, channel: notice.provider, channelTransactionNo: notice.transactionId, idempotencyKey: `online_payment:${notice.provider}:${notice.transactionId}`, description: '在线支付到账', postedAt: notice.paidAt })
    return true
  }, { timeout: 5000, maxWait: 1000 })
  if (cancellationRefundNo) {
    try { await submitUnifiedBusinessRefund({ refundNo: cancellationRefundNo }) } catch {
      // 收款已入账。渠道退款状态由退款回调或车主查询原退款单核对。
    }
  }
  return settled
}

/** 主动回查钱包充值渠道状态，覆盖真实支付回调延迟或回调丢失场景。 */
export async function refreshUnifiedWalletPayment(payment: { paymentNo: string; accountId: string; businessType: string; provider: string; status: string }) {
  if (payment.businessType !== 'wallet' || payment.status === 'success') return
  const notice = await queryOnlinePayment(payment.provider as PaymentProvider, payment.paymentNo)
  if (!notice) return
  await settleUnifiedBusinessPayment(notice)
}

export async function createUnifiedBusinessRefundRequest(input: { paymentNo: string; accountId: string; amount?: number; reason: string; idempotencyKey: string }) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT \`id\` FROM \`BusinessOnlinePayment\` WHERE \`paymentNo\` = ${input.paymentNo} FOR UPDATE`
    const payment = await tx.businessOnlinePayment.findUnique({ where: { paymentNo: input.paymentNo } })
    if (!payment || payment.accountId !== input.accountId || payment.status !== 'success') throw paymentError('支付单不存在或尚未支付', 409)
    if (payment.businessType === 'enterprise_guarantee') throw paymentError('历史企业保证金请人工核对', 409)
    if (payment.businessType === 'order_guarantee') throw paymentError('租赁保证金按订单履约结果原路退回，不能在此申请退款', 409)
    if (payment.businessType === 'static_parking' || payment.businessType === 'static_parking_renewal') {
      const applicationId = payment.businessType === 'static_parking' ? payment.businessId
        : (await tx.staticParkingRenewal.findUnique({ where: { id: payment.businessId } }))?.applicationId
      const parked = applicationId && await tx.staticParkingVehicle.count({ where: { applicationId } })
      if (!parked) throw paymentError('入场前请通过取消订单办理全额原路退款', 409)
    }
    if (payment.businessType === 'incident_top_up') throw paymentError('异常补款退款须通过原异常结算更正单办理', 409)
    if (payment.businessType === hostingCostPaymentType) throw paymentError('托管成本退款暂未开放，请联系管理人员', 409)
    const existing = await tx.businessOnlineRefund.findUnique({ where: { idempotencyKey: input.idempotencyKey } })
    if (existing) {
      if (existing.paymentId !== payment.id || existing.accountId !== input.accountId || (input.amount !== undefined && existing.amount !== input.amount) || existing.reason !== input.reason) throw paymentError('幂等键已用于其他退款申请', 409)
      return existing
    }
    const requestedAmount = input.amount
    const reserved = await tx.businessOnlineRefund.aggregate({ where: { paymentId: payment.id, status: { notIn: ['REJECTED', 'CLOSED'] } }, _sum: { amount: true } })
    if (payment.businessType !== 'wallet' && (!Number.isSafeInteger(requestedAmount) || requestedAmount! <= 0)) throw paymentError('退款金额必须为正整数分')
    if (requestedAmount !== undefined && requestedAmount > payment.amount - (reserved._sum.amount ?? 0)) throw paymentError('退款金额超过可退金额', 409)
    await tx.$queryRaw`SELECT \`id\` FROM \`Account\` WHERE \`id\` = ${payment.accountId} FOR UPDATE`
    const metadata: Record<string, unknown> = {}
    let refundAmount = requestedAmount ?? 0
    if (payment.businessType === 'wallet') {
      const reservation = await reserveWalletRechargeFunding(tx, { accountId: payment.accountId, paymentId: payment.id, relatedType: 'business_online_refund', relatedId: input.idempotencyKey, description: '充值退款预留本金' })
      refundAmount = reservation.amount
      const freeze = await tx.walletFreezeLedger.create({ data: { freezeNo: generateWalletFreezeNo(), accountId: payment.accountId, freezeType: 'recharge_refund', amount: refundAmount, remainingAmount: refundAmount, reason: input.reason, relatedType: 'business_online_refund', relatedId: input.idempotencyKey } })
      metadata.walletFreezeId = freeze.id
      metadata.fundingLotIds = reservation.lotIds
    } else if (payment.businessType === 'membership') {
      const order = await tx.membershipOrder.findUniqueOrThrow({ where: { id: payment.businessId } })
      const entitlements = await tx.membershipEntitlement.findMany({ where: { accountId: payment.accountId, sourceId: order.orderNo } })
      if (entitlements.some(row => row.usedQuantity > 0 || !['active', 'frozen'].includes(row.status))) throw paymentError('会员权益已使用或撤销，请按已使用权益规则人工核算', 409)
      const another = await tx.businessOnlineRefund.count({ where: { paymentId: payment.id, status: { in: ['PENDING_REVIEW', 'APPROVED', 'SUBMITTING', 'PROCESSING'] } } })
      if (another) throw paymentError('该会员订单已有退款处理中', 409)
      metadata.entitlementIds = entitlements.filter(row => row.status === 'active').map(row => row.id)
      await tx.membershipEntitlement.updateMany({ where: { id: { in: metadata.entitlementIds as string[] } }, data: { status: 'frozen' } })
    }
    return tx.businessOnlineRefund.create({ data: { refundNo: generateBusinessPaymentNo('BR'), paymentId: payment.id, businessType: payment.businessType, businessId: payment.businessId, accountId: payment.accountId, provider: payment.provider, amount: refundAmount, reason: input.reason, idempotencyKey: input.idempotencyKey, metadata: metadata as Prisma.InputJsonObject, status: 'PENDING_REVIEW' } })
  })
}

export async function previewWalletRechargeRefund(input: { paymentNo: string; accountId: string }) {
  const payment = await prisma.businessOnlinePayment.findUnique({ where: { paymentNo: input.paymentNo } })
  if (!payment || payment.accountId !== input.accountId || payment.businessType !== 'wallet' || payment.status !== 'success') throw paymentError('充值支付单不存在或尚未支付', 409)
  const lots = await prisma.walletFundingLot.findMany({ where: { accountId: input.accountId, sourceType: 'wallet_recharge', sourceId: payment.id, fundingType: 'recharge_principal', status: 'active' } })
  const refundablePrincipal = lots.reduce((sum, lot) => sum + lot.refundableAmount, 0)
  const claim = await prisma.walletRechargeCampaignClaim.findUnique({ where: { paymentId: payment.id } })
  const bonusLots = claim ? await prisma.walletFundingLot.findMany({ where: { campaignClaimId: claim.id, fundingType: 'recharge_bonus', status: 'active' } }) : []
  const bonusToReclaim = bonusLots.reduce((sum, lot) => sum + lot.remainingAmount, 0)
  return { paymentNo: payment.paymentNo, refundablePrincipal: refundablePrincipal / 100, bonusToReclaim: bonusToReclaim / 100, channelRefundAmount: refundablePrincipal / 100, walletDeduction: (refundablePrincipal + bonusToReclaim) / 100, blockedReason: refundablePrincipal > 0 ? null : '该充值本金已消费或已退款' }
}

export async function reviewUnifiedBusinessRefund(input: { refundNo: string; approved: boolean; reviewerId: string; remark?: string; expectedBusinessType?: 'order_guarantee' | 'rental_incident_correction'; expectedBusinessTypes?: readonly UnifiedBusinessType[] }) {
  const result = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT \`id\` FROM \`BusinessOnlineRefund\` WHERE \`refundNo\` = ${input.refundNo} FOR UPDATE`
    const refund = await tx.businessOnlineRefund.findUnique({ where: { refundNo: input.refundNo } })
    if (!refund || refund.status !== 'PENDING_REVIEW') throw paymentError('退款申请不存在或已审核', 409)
    const expectedTypes = input.expectedBusinessTypes ?? (input.expectedBusinessType ? [input.expectedBusinessType] : undefined)
    if (refund.businessType === 'enterprise_guarantee') throw paymentError('历史企业保证金请人工核对', 409)
    if (expectedTypes ? !expectedTypes.some(type => type === refund.businessType) : ['order_guarantee', 'rental_incident_correction'].includes(refund.businessType)) {
      throw paymentError('退款单不属于当前业务入口', 409)
    }
    if (refund.businessType === 'order_guarantee') {
      const [ledger] = await tx.$queryRaw<Array<{ accountId: string; status: string; frozenAmount: number }>>`
        SELECT accountId, status, frozenAmount FROM OrderGuaranteeLedger WHERE id = ${refund.businessId} FOR UPDATE
      `
      if (!ledger || ledger.accountId !== refund.accountId || ledger.status !== 'refund_pending' || ledger.frozenAmount < refund.amount) {
        throw paymentError('保证金退款金额或台账状态已变化，请核查后处理', 409)
      }
    }
    const metadata = refund.metadata as Prisma.JsonObject ?? {}
    if (!input.approved) await releaseRefundReservation(tx, refund.accountId, metadata)
    if (!input.approved && refund.businessType === 'order_guarantee') {
      await tx.orderGuaranteeLedger.update({ where: { id: refund.businessId }, data: { status: 'manual_refund_review', operationRemark: '退款审核未通过，需财务核查' } })
    }
    return tx.businessOnlineRefund.updateMany({ where: { id: refund.id, status: 'PENDING_REVIEW' }, data: { status: input.approved ? 'APPROVED' : 'REJECTED', reviewedById: input.reviewerId, reviewedAt: new Date(), metadata: { ...metadata, reviewRemark: input.remark ?? null } } })
  })
  if (!result.count) throw paymentError('退款申请不存在或已审核', 409)
  if (input.approved) await submitUnifiedBusinessRefund({ refundNo: input.refundNo })
  return prisma.businessOnlineRefund.findUniqueOrThrow({ where: { refundNo: input.refundNo } })
}

async function releaseRefundReservation(tx: Tx, accountId: string, metadata: Prisma.JsonObject) {
  if (typeof metadata.walletFreezeId === 'string') await tx.walletFreezeLedger.updateMany({ where: { id: metadata.walletFreezeId, accountId, status: 'active' }, data: { status: 'released', remainingAmount: 0, releaseReason: '原路退款未执行，释放预留余额' } })
  if (Array.isArray(metadata.fundingLotIds)) {
    for (const lotId of metadata.fundingLotIds.filter((id): id is string => typeof id === 'string')) {
      const lot = await tx.walletFundingLot.findFirst({ where: { id: lotId, accountId, status: 'reserved' } })
      if (!lot) continue
      const lotMetadata = (lot.metadata as Prisma.JsonObject | null) ?? {}
      const reservedAmount = typeof lotMetadata.refundReservedAmount === 'number' ? lotMetadata.refundReservedAmount : 0
      const nextMetadata = { ...lotMetadata }
      delete nextMetadata.refundReservedAmount
      delete nextMetadata.refundReservationId
      await tx.walletFundingLot.update({ where: { id: lot.id }, data: { status: 'active', refundableAmount: { increment: reservedAmount }, metadata: nextMetadata } })
      await tx.walletFundingMovement.create({ data: { accountId, lotId: lot.id, movementType: 'release_refund', amount: reservedAmount, relatedType: 'business_online_refund', relatedId: String(metadata.walletFreezeId ?? lot.id), description: '充值退款未执行，释放本金预留' } })
    }
  }
  if (Array.isArray(metadata.entitlementIds)) await tx.membershipEntitlement.updateMany({ where: { id: { in: metadata.entitlementIds.filter((id): id is string => typeof id === 'string') }, accountId, status: 'frozen' }, data: { status: 'active' } })
}

export async function submitUnifiedBusinessRefund(input: { refundNo: string }) {
  const refund = await prisma.businessOnlineRefund.findUnique({ where: { refundNo: input.refundNo }, include: { payment: true } })
  if (!refund || !['APPROVED', 'PROCESSING', 'SUBMITTING'].includes(refund.status)) throw paymentError('退款尚未审核通过或已完成', 409)
  const claimed = await prisma.businessOnlineRefund.updateMany({
    where: { id: refund.id, status: refund.status, updatedAt: refund.updatedAt },
    data: { status: 'SUBMITTING', submittedAt: refund.submittedAt ?? new Date() }
  })
  if (claimed.count !== 1) throw paymentError('退款状态已变化，请查询原退款单', 409)
  try {
    const result = await submitOnlineRefund({ provider: refund.provider as PaymentProvider, paymentNo: refund.payment.paymentNo, refundNo: refund.refundNo, amount: refund.amount, totalAmount: refund.payment.amount, reason: refund.reason })
    return await settleUnifiedBusinessRefund({ provider: refund.provider as PaymentProvider, refundNo: refund.refundNo, paymentNo: refund.payment.paymentNo, amount: refund.amount, totalAmount: refund.payment.amount, channelRefundNo: result.channelRefundNo, status: result.status, succeededAt: result.status === 'SUCCESS' ? new Date() : undefined })
  } catch {
    await prisma.businessOnlineRefund.updateMany({ where: { id: refund.id, status: 'SUBMITTING' }, data: { status: 'PROCESSING', failureMessage: '退款提交结果待渠道查询确认' } })
    throw paymentError('退款结果待确认，请查询原退款单，禁止重复退款', 502)
  }
}

async function refreshScopedBusinessRefund(refundNo: string, businessType: 'order_guarantee' | 'rental_incident_correction' | 'static_parking' | 'static_parking_renewal') {
  const refund = await prisma.businessOnlineRefund.findFirst({ where: { refundNo, businessType }, include: { payment: true } })
  if (!refund) throw paymentError('退款单不存在', 404)
  if (['SUBMITTING', 'PROCESSING', 'ABNORMAL'].includes(refund.status)) {
    if (refund.provider !== 'wechat' && refund.provider !== 'alipay') throw paymentError('退款渠道无效', 409)
    const notice = await queryOnlineRefund(refund.provider, refund.refundNo, refund.payment.paymentNo)
    if (notice && notice.refundNo !== refund.refundNo) throw paymentError('渠道查询结果与退款单不匹配', 409)
    if (notice && notice.status !== 'PROCESSING' && (refund.status !== 'ABNORMAL' || notice.status === 'SUCCESS')) {
      await settleUnifiedBusinessRefund(notice)
    }
  }
  return prisma.businessOnlineRefund.findUniqueOrThrow({ where: { id: refund.id } })
}

export async function refreshParkingCancellationRefund(refundNo: string) {
  const refund = await prisma.businessOnlineRefund.findUnique({ where: { refundNo } })
  const metadata = refund?.metadata as Prisma.JsonObject | null
  if (!refund || metadata?.source !== parkingCancellationSource || (refund.businessType !== 'static_parking' && refund.businessType !== 'static_parking_renewal')) {
    throw paymentError('原路退款单不存在', 404)
  }
  return refreshScopedBusinessRefund(refundNo, refund.businessType)
}

export const refreshOrderGuaranteeRefund = (refundNo: string) => refreshScopedBusinessRefund(refundNo, 'order_guarantee')
export const refreshRentalIncidentCorrectionRefund = (refundNo: string) => refreshScopedBusinessRefund(refundNo, 'rental_incident_correction')

export async function settleUnifiedBusinessRefund(notice: RefundNotice) {
  const reference = await prisma.businessOnlineRefund.findUnique({ where: { refundNo: notice.refundNo }, select: { metadata: true } })
  const metadata = reference?.metadata as Prisma.JsonObject | null
  const parkingCancellationId = metadata?.source === parkingCancellationSource && typeof metadata.applicationId === 'string'
    ? metadata.applicationId : undefined
  return prisma.$transaction(async tx => {
    if (parkingCancellationId) await lockParkingApplication(tx, parkingCancellationId)
    await tx.$queryRaw`SELECT \`id\` FROM \`BusinessOnlineRefund\` WHERE \`refundNo\` = ${notice.refundNo} FOR UPDATE`
    const refund = await tx.businessOnlineRefund.findUnique({ where: { refundNo: notice.refundNo }, include: { payment: true } })
    if (!refund) return false
    if (refund.provider !== notice.provider || refund.payment.paymentNo !== notice.paymentNo || refund.amount !== notice.amount) throw paymentError('退款通知与原退款单不匹配', 409)
    if (refund.status === 'SUCCEEDED') return true
    const recoveredRefund = (parkingCancellationId || ['order_guarantee', 'rental_incident_correction'].includes(refund.businessType)) && refund.status === 'ABNORMAL' && notice.status === 'SUCCESS'
    if (!recoveredRefund && !['SUBMITTING', 'PROCESSING', 'APPROVED'].includes(refund.status)) throw paymentError('退款单状态不可入账', 409)
    await tx.$queryRaw`SELECT \`id\` FROM \`BusinessOnlinePayment\` WHERE \`id\` = ${refund.paymentId} FOR UPDATE`
    await tx.$queryRaw`SELECT \`id\` FROM \`Account\` WHERE \`id\` = ${refund.accountId} FOR UPDATE`
    const reservation = refund.metadata as Prisma.JsonObject ?? {}
    if (notice.totalAmount !== undefined && notice.totalAmount !== refund.payment.amount) throw paymentError('退款通知原支付金额不匹配', 409)
    await tx.businessOnlineRefund.update({ where: { id: refund.id }, data: { status: notice.status === 'SUCCESS' ? 'SUCCEEDED' : notice.status, channelRefundNo: notice.channelRefundNo, notifyReceivedAt: new Date(), ...(notice.status === 'SUCCESS' ? { succeededAt: notice.succeededAt ?? new Date(), failureCode: null, failureMessage: null } : {}) } })
    if (notice.status === 'CLOSED') await releaseRefundReservation(tx, refund.accountId, reservation)
    if (parkingCancellationId && ['CLOSED', 'ABNORMAL'].includes(notice.status)) {
      await tx.staticParkingApplication.update({ where: { id: parkingCancellationId }, data: { refundStatus: 'ABNORMAL' } })
    }
    if (refund.businessType === 'order_guarantee' && ['CLOSED', 'ABNORMAL'].includes(notice.status)) {
      await tx.orderGuaranteeLedger.update({ where: { id: refund.businessId }, data: { status: 'manual_refund_review', operationRemark: '渠道退款未成功，需财务核查' } })
    }
    if (notice.status === 'SUCCESS') {
      if (refund.businessType === 'wallet') {
        const account = await tx.account.findUniqueOrThrow({ where: { id: refund.accountId } })
        const freeze = typeof reservation.walletFreezeId === 'string' ? await tx.walletFreezeLedger.findUnique({ where: { id: reservation.walletFreezeId } }) : null
        if (!freeze || freeze.status !== 'active' || freeze.remainingAmount !== refund.amount || account.balance < refund.amount) throw paymentError('退款预留余额不匹配，需财务核查', 409)
        const lotIds = Array.isArray(reservation.fundingLotIds) ? reservation.fundingLotIds.filter((id): id is string => typeof id === 'string') : []
        for (const lotId of lotIds) {
          const lot = await tx.walletFundingLot.findUnique({ where: { id: lotId } })
          if (!lot || lot.accountId !== refund.accountId || lot.status !== 'reserved') throw paymentError('充值资金批次预留不匹配，需财务核查', 409)
          const lotMetadata = (lot.metadata as Prisma.JsonObject | null) ?? {}
          const reservedAmount = typeof lotMetadata.refundReservedAmount === 'number' ? lotMetadata.refundReservedAmount : 0
          const nextMetadata = { ...lotMetadata }
          delete nextMetadata.refundReservedAmount
          delete nextMetadata.refundReservationId
          const nextRemaining = lot.remainingAmount - reservedAmount
          await tx.walletFundingLot.update({ where: { id: lot.id }, data: { remainingAmount: { decrement: reservedAmount }, status: nextRemaining <= 0 ? 'depleted' : 'active', metadata: nextMetadata } })
          await tx.walletFundingMovement.create({ data: { accountId: refund.accountId, lotId: lot.id, movementType: 'refund', amount: -reservedAmount, relatedType: 'business_online_refund', relatedId: refund.id, description: '充值本金原路退款' } })
        }
        const reclaimedBonus = await reclaimWalletBonus(tx, { accountId: refund.accountId, relatedType: 'business_online_refund', relatedId: refund.id, description: '充值退款回收剩余充值奖励' })
        await tx.account.update({ where: { id: refund.accountId }, data: { balance: { decrement: refund.amount } } })
        await tx.walletFreezeLedger.update({ where: { id: freeze.id }, data: { status: 'deducted', remainingAmount: 0, deductedAmount: refund.amount, deductReason: '充值渠道退款成功' } })
        const balanceAfter = account.balance - refund.amount - reclaimedBonus
        await createWalletTransaction(tx, { accountId: refund.accountId, type: 'EXPENSE', source: 'RECHARGE_REFUND', status: 'success', amount: refund.amount + reclaimedBonus, balanceAfter, description: '充值原路退款（本金原路退款，奖励回收）', relatedType: 'business_online_refund', relatedId: refund.id })
      } else if (refund.businessType === 'order_guarantee') {
        const guarantee = await tx.orderGuaranteeLedger.findUniqueOrThrow({ where: { id: refund.businessId } })
        if (guarantee.accountId !== refund.accountId || guarantee.orderId === '') throw paymentError('保证金退款台账不匹配，需财务核查', 409)
        const remaining = guarantee.frozenAmount
        if (refund.amount > remaining) throw paymentError('保证金退款金额超过台账可释放余额', 409)
        const nextFrozen = guarantee.frozenAmount - refund.amount
        const nextReleased = guarantee.releasedAmount + refund.amount
        await tx.orderGuaranteeLedger.update({ where: { id: guarantee.id }, data: {
          frozenAmount: nextFrozen,
          releasedAmount: nextReleased,
          status: nextFrozen === 0 ? 'released' : 'refund_pending',
          operatedAt: notice.succeededAt ?? new Date(),
          operationRemark: '原支付渠道退款成功，保证金台账已释放'
        } })
        await createFinancialPosting(tx, { postingType: 'guarantee_release', direction: 'internal', amount: refund.amount, accountId: guarantee.accountId, orderId: guarantee.orderId, orderNo: guarantee.orderNo, relatedType: 'order_guarantee_ledger', relatedId: guarantee.id, idempotencyKey: `rental-guarantee-release:${refund.id}`, description: '租赁保证金原路退款到账并释放', postedAt: notice.succeededAt ?? new Date() })
      } else if (refund.businessType === 'membership') {
        const order = await tx.membershipOrder.findUniqueOrThrow({ where: { id: refund.businessId } })
        const total = await tx.businessOnlineRefund.aggregate({ where: { paymentId: refund.paymentId, status: 'SUCCEEDED' }, _sum: { amount: true } })
        const fullyRefunded = (total._sum.amount ?? 0) === refund.payment.amount
        if (fullyRefunded) {
          await tx.membershipOrder.update({ where: { id: order.id }, data: { status: 'refunded', statusText: '退款完成', refundedAt: notice.succeededAt ?? new Date() } })
          await tx.membershipEntitlement.updateMany({ where: { accountId: refund.accountId, sourceId: order.orderNo }, data: { status: 'revoked', remainingQuantity: 0 } })
          const snapshot = refund.payment.paymentParams as Prisma.JsonObject ?? {}
          const before = snapshot.membershipBefore as Prisma.JsonObject | undefined
          const account = await tx.account.findUniqueOrThrow({ where: { id: refund.accountId } })
          if (before && account.memberEndsAt?.toISOString() === snapshot.membershipValidUntil) await tx.account.update({ where: { id: refund.accountId }, data: { memberTagName: typeof before.memberTagName === 'string' ? before.memberTagName : null, memberStartedAt: typeof before.memberStartedAt === 'string' ? new Date(before.memberStartedAt) : null, memberEndsAt: typeof before.memberEndsAt === 'string' ? new Date(before.memberEndsAt) : null, memberPackageId: typeof before.memberPackageId === 'string' ? before.memberPackageId : null, memberAutoRenew: before.memberAutoRenew === true } })
        } else await releaseRefundReservation(tx, refund.accountId, reservation)
      } else if (parkingCancellationId) {
        const remaining = await tx.businessOnlineRefund.count({
          where: { businessType: { in: ['static_parking', 'static_parking_renewal'] }, metadata: { path: '$.applicationId', equals: parkingCancellationId }, status: { not: 'SUCCEEDED' } }
        })
        if (!remaining) await tx.staticParkingApplication.update({
          where: { id: parkingCancellationId },
          data: { status: 'REFUNDED', paymentStatus: 'REFUNDED', refundStatus: 'COMPLETED' }
        })
      } else if (refund.businessType !== 'incident_top_up' && refund.businessType !== 'rental_incident_correction') {
        const applicationId = refund.businessType === 'static_parking' ? refund.businessId : (await tx.staticParkingRenewal.findUniqueOrThrow({ where: { id: refund.businessId } })).applicationId
        const total = await tx.businessOnlineRefund.aggregate({ where: { paymentId: refund.paymentId, status: 'SUCCEEDED' }, _sum: { amount: true } })
        const fullyRefunded = (total._sum.amount ?? 0) === refund.payment.amount
        await tx.staticParkingApplication.update({ where: { id: applicationId }, data: { refundStatus: fullyRefunded ? 'COMPLETED' : 'PARTIAL', ...(fullyRefunded && refund.businessType === 'static_parking' ? { paymentStatus: 'REFUNDED', status: 'REFUNDED' } : {}) } })
      }
      const correctionPosting = refund.businessType === 'rental_incident_correction' ? {
        orderId: typeof reservation.orderId === 'string' ? reservation.orderId : undefined,
        orderNo: typeof reservation.orderNo === 'string' ? reservation.orderNo : undefined
      } : {}
      await createFinancialPosting(tx, { postingType: 'refund_channel', direction: 'outbound', amount: refund.amount, accountId: refund.accountId, ...correctionPosting, relatedType: `${refund.businessType}_refund`, relatedId: refund.id, channel: notice.provider, channelTransactionNo: notice.channelRefundNo, idempotencyKey: `business_refund:${refund.refundNo}`, description: '渠道原路退款成功', postedAt: notice.succeededAt ?? new Date() })
    }
    return true
  })
}

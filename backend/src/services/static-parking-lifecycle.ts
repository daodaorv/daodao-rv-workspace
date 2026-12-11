import { resolveRolePermissions } from './system-role-service.js'
import { parkingCustodyPermission } from './static-parking-access.js'
import { randomUUID } from 'node:crypto'
import type { BusinessOnlinePayment, Prisma } from '@prisma/client'
import { z } from 'zod'
import { createBusinessHttpError } from '../lib/http-error.js'
import { createNotificationMessage } from './notification-service.js'
import { createFinancialPosting } from './financial-posting-service.js'

type Tx = Prisma.TransactionClient
export const parkingCancellationSource = 'static_parking_before_intake'
const cancellationReason = '车主取消入场前静态停放'

export const parkingDeliverySchema = z.object({
  storeId: z.string().min(1),
  ownerName: z.string().trim().min(1).max(40),
  contactPhone: z.string().regex(/^1[3-9]\d{9}$/),
  licensePlate: z.string().trim().toUpperCase().min(5).max(15),
  vehicleName: z.string().trim().min(1).max(80),
  expectedUpdatedAt: z.string().datetime().optional()
})

export async function lockParkingApplication(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM StaticParkingApplication WHERE id = ${id} FOR UPDATE`
}

async function ensureActiveParkingOwner(tx: Tx, accountId: string) {
  const [owner] = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM Account WHERE id = ${accountId} AND status = 'active' AND userType = 'customer' FOR UPDATE`
  if (!owner) throw createBusinessHttpError(403, '车主账号当前不可用')
}

export async function updateParkingDelivery(tx: Tx, input: {
  id: string
  accountId?: string
  scopedStoreId?: string
  delivery: z.infer<typeof parkingDeliverySchema>
}) {
  const { id, accountId, scopedStoreId, delivery: { expectedUpdatedAt, ...data } } = input
  await lockParkingApplication(tx, id)
  const application = await tx.staticParkingApplication.findFirst({
    where: { id, accountId, storeId: scopedStoreId },
    include: { plan: true, vehicle: true }
  })
  if (!application) throw createBusinessHttpError(404, '托管申请不存在或无权访问')
  if (accountId) await ensureActiveParkingOwner(tx, accountId)
  if (expectedUpdatedAt && application.updatedAt.toISOString() !== expectedUpdatedAt) throw createBusinessHttpError(409, '申请已变化，请刷新后重试')
  if (!['PENDING_REVIEW', 'APPROVED'].includes(application.status) || application.vehicle || application.paymentStatus !== 'UNPAID') {
    throw createBusinessHttpError(409, '仅付款前可修改交车资料')
  }
  if (scopedStoreId && data.storeId !== scopedStoreId) throw createBusinessHttpError(403, '不能变更到其他门店')
  const parkingType = application.parkingType || application.plan.parkingType
  const [store] = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM Store WHERE id = ${data.storeId} AND status = 'active' AND IF(${parkingType} = 'indoor', staticParkingIndoor, staticParkingOutdoor) FOR UPDATE`
  if (!store) throw createBusinessHttpError(400, '门店不支持该场地服务')
  return tx.staticParkingApplication.update({ where: { id }, data: { ...data, parkingType, assigneeId: null } })
}

export async function notifyParkingStorePaid(tx: Tx, application: { id: string; applicationNo: string; storeId: string | null }) {
  if (!application.storeId) throw createBusinessHttpError(409, '缺少交付门店，请联系客服')
  await createNotificationMessage(tx, {
    storeId: application.storeId,
    type: 'static_parking_paid',
    title: '静态停放已支付',
    content: '申请 {{applicationNo}} 已付款，请在静态停放工作台验车入场',
    metadata: { applicationId: application.id, applicationNo: application.applicationNo }
  })
  const staff = await tx.account.findMany({ where: { userType: 'staff', status: 'active', staffScope: 'store', staffStores: { some: { storeId: application.storeId } } }, select: { roles: true } })
  for (const employee of staff) {
    if ((await resolveRolePermissions(tx, employee.roles)).includes(parkingCustodyPermission)) return
  }
  const headquarters = await tx.account.findMany({ where: { userType: 'staff', status: 'active', staffScope: 'headquarters' }, select: { id: true, roles: true } })
  for (const coordinator of headquarters) {
    if (!(await resolveRolePermissions(tx, coordinator.roles)).includes('fulfillment.dispatch')) continue
    await createNotificationMessage(tx, {
      recipientAccountId: coordinator.id, type: 'static_parking_needs_staff', title: '门店缺少入场验车人员',
      content: '静态停放申请 {{applicationNo}} 已付款，交付门店暂无可办理员工，请安排人员。',
      metadata: { applicationId: application.id, applicationNo: application.applicationNo, storeId: application.storeId }
    })
  }
}

export async function queueParkingChannelCancellation(tx: Tx, applicationId: string, payment: BusinessOnlinePayment) {
  if (payment.provider !== 'wechat' && payment.provider !== 'alipay') throw createBusinessHttpError(409, '原支付渠道无法核实')
  const existing = await tx.businessOnlineRefund.findMany({
    where: { paymentId: payment.id, status: { notIn: ['REJECTED', 'CLOSED'] } }
  })
  const cancellation = existing.find(refund => refund.idempotencyKey === `parking-cancel:${payment.id}`)
  if (cancellation) return cancellation
  if (existing.length) throw createBusinessHttpError(409, '原支付已有退款记录，请联系客服核对')
  return tx.businessOnlineRefund.create({
    data: {
      refundNo: `BR${randomUUID().replaceAll('-', '')}`,
      paymentId: payment.id,
      businessType: payment.businessType,
      businessId: payment.businessId,
      accountId: payment.accountId,
      provider: payment.provider,
      amount: payment.amount,
      reason: cancellationReason,
      idempotencyKey: `parking-cancel:${payment.id}`,
      metadata: { source: parkingCancellationSource, applicationId },
      status: 'APPROVED'
    }
  })
}

const walletAllocationSchema = z.array(z.object({
  lotId: z.string().min(1),
  amount: z.number().int().positive(),
  refundable: z.number().int().nonnegative(),
  withdrawable: z.number().int().nonnegative()
})).min(1)

async function refundParkingWallet(tx: Tx, input: {
  accountId: string
  paymentId: string
  amount: number
  sourceType: string
  sourceId: string
  allocationSnapshot: Prisma.JsonValue | null
}) {
  const { accountId, paymentId, amount, sourceType, sourceId, allocationSnapshot } = input
  const movements = await tx.walletFundingMovement.findMany({
    where: { accountId, relatedType: sourceType, relatedId: sourceId, movementType: 'consume', amount: { lt: 0 } },
    select: { lotId: true, amount: true }
  })
  const originalAmounts = new Map(movements.map(movement => [movement.lotId, -movement.amount]))
  if (movements.length !== originalAmounts.size || movements.reduce((sum, item) => sum - item.amount, 0) !== amount) {
    throw createBusinessHttpError(409, '原余额支付资金批次无法核实，请联系客服')
  }
  // Old movements identify the amount and original lot, but do not prove special withdrawal/refund rights.
  const allocations = allocationSnapshot === null
    ? movements.map(movement => ({ lotId: movement.lotId, amount: -movement.amount, refundable: 0, withdrawable: 0 }))
    : walletAllocationSchema.safeParse(allocationSnapshot).data
  if (!allocations || allocations.length !== originalAmounts.size || new Set(allocations.map(item => item.lotId)).size !== allocations.length ||
    allocations.some(item => originalAmounts.get(item.lotId) !== item.amount || item.refundable + item.withdrawable > item.amount)) {
    throw createBusinessHttpError(409, '原余额支付资金凭证不一致，请联系客服')
  }
  for (const allocation of allocations) {
    const restored = await tx.walletFundingLot.updateMany({
      where: {
        id: allocation.lotId, accountId, status: { in: ['active', 'depleted', 'reclaimed'] },
        consumedAmount: { gte: allocation.amount },
        ...(allocation.refundable ? { fundingType: 'recharge_principal' } : allocation.withdrawable ? { fundingType: 'commission' } : {})
      },
      data: {
        remainingAmount: { increment: allocation.amount }, consumedAmount: { decrement: allocation.amount },
        refundableAmount: { increment: allocation.refundable }, withdrawableAmount: { increment: allocation.withdrawable },
        status: 'active'
      }
    })
    if (!restored.count) throw createBusinessHttpError(409, '原余额支付资金批次暂不可退款，请稍后重试')
    await tx.walletFundingMovement.create({
      data: {
        accountId, lotId: allocation.lotId, movementType: 'refund', amount: allocation.amount,
        description: cancellationReason, relatedType: parkingCancellationSource, relatedId: paymentId
      }
    })
  }
  const { balance } = await tx.account.update({ where: { id: accountId }, data: { balance: { increment: amount } }, select: { balance: true } })
  await tx.walletTransaction.create({
    data: {
      accountId, type: 'income', source: 'static_parking', status: 'completed', amount, balanceAfter: balance,
      description: cancellationReason, relatedType: parkingCancellationSource, relatedId: paymentId
    }
  })
  await createFinancialPosting(tx, {
    postingType: 'refund_wallet', direction: 'outbound', amount, accountId, channel: 'balance',
    relatedType: parkingCancellationSource, relatedId: paymentId, idempotencyKey: `parking-wallet-refund:${paymentId}`,
    description: cancellationReason
  })
}

export async function cancelParkingBeforeIntake(tx: Tx, id: string, accountId: string) {
  await lockParkingApplication(tx, id)
  const application = await tx.staticParkingApplication.findFirst({
    where: { id, accountId }, include: { vehicle: true, renewals: true, payments: { where: { status: 'PAID' } } }
  })
  if (!application) throw createBusinessHttpError(404, '申请不存在')
  await ensureActiveParkingOwner(tx, accountId)
  if (application.vehicle || application.startAt) throw createBusinessHttpError(409, '车辆已入场，不能办理入场前取消')
  if (['CANCELLED', 'REFUNDED'].includes(application.status)) return
  if (!['PENDING_REVIEW', 'APPROVED'].includes(application.status)) throw createBusinessHttpError(409, '当前申请状态不可取消')
  if (application.paymentStatus === 'UNPAID') {
    await tx.staticParkingApplication.update({ where: { id }, data: { status: 'CANCELLED' } })
    return
  }
  if (application.paymentStatus !== 'PAID' || !application.payments.length) throw createBusinessHttpError(409, '原支付记录无法核实，请联系客服')

  const renewals = application.renewals.filter(renewal => renewal.status === 'PAID')
  const channelPayments = await tx.businessOnlinePayment.findMany({
    where: {
      accountId, status: 'success', OR: [
        { businessType: 'static_parking', businessId: id },
        { businessType: 'static_parking_renewal', businessId: { in: renewals.map(renewal => renewal.id) } }
      ]
    }
  })
  const expected = application.totalFee + renewals.reduce((total, renewal) => total + renewal.amount, 0)
  if (application.payments.reduce((total, payment) => total + payment.amount, 0) !== expected) {
    throw createBusinessHttpError(409, '原支付金额无法核实，请联系客服')
  }
  for (const payment of application.payments) {
    const channel = channelPayments.find(channel => channel.channelTransactionId && channel.channelTransactionId === payment.transactionNo && channel.amount === payment.amount)
    if (channel) {
      await queueParkingChannelCancellation(tx, id, channel)
      continue
    }
    const wallet = await tx.walletTransaction.findFirst({
      where: { accountId, amount: payment.amount, type: 'expense', status: 'completed', source: 'static_parking', OR: [
        { relatedType: 'static_parking_payment', relatedId: payment.id },
        { relatedType: 'static_parking_renewal', relatedId: { in: renewals.filter(renewal => payment.transactionNo === `BAL-RENEW-${renewal.id}`).map(renewal => renewal.id) } }
      ] }
    })
    const renewal = renewals.find(renewal => payment.transactionNo === `BAL-RENEW-${renewal.id}`)
    const movementId = renewal ? renewal.idempotencyKey : id
    if (!wallet || !movementId || !wallet.relatedType) throw createBusinessHttpError(409, '原余额支付记录无法核实，请联系客服')
    await refundParkingWallet(tx, {
      accountId, paymentId: payment.id, amount: payment.amount,
      sourceType: wallet.relatedType, sourceId: movementId, allocationSnapshot: payment.walletAllocationSnapshot
    })
  }
  await tx.staticParkingApplication.update({
    where: { id },
    data: channelPayments.length
      ? { status: 'CANCELLED', refundStatus: 'PROCESSING' }
      : { status: 'REFUNDED', paymentStatus: 'REFUNDED', refundStatus: 'COMPLETED' }
  })
}

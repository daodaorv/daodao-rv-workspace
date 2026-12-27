import { randomBytes } from 'node:crypto'
import { prisma } from '../lib/prisma.js'
import { createWechatMerchantTransfer, prepareWechatMerchantTransfer, queryWechatMerchantTransfer } from './online-payment-gateway.js'
import { paymentError, wechatConfig } from './online-payment-gateway.js'
import { createWalletTransaction } from './wallet-service.js'
import { creditWalletFunding, FUNDING_TYPES } from './wallet-funding-service.js'

const terminal = new Set(['SUCCESS', 'CLOSED', 'FAILED'])
const channelStates = new Set(['ACCEPTED', 'PROCESSING', 'WAIT_USER_CONFIRM', 'TRANSFERING', 'SUCCESS', 'CANCELING', 'CANCELLED', 'CLOSED', 'FAIL', 'FAILED', 'ABNORMAL'])
const transferNo = () => `WT${randomBytes(15).toString('hex')}`

export async function submitWalletWechatTransfer(input: { withdrawalId: string; actorId: string }) {
  const { transfer, prepared } = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM WalletWithdrawal WHERE id = ${input.withdrawalId} FOR UPDATE`
    const withdrawal = await tx.walletWithdrawal.findUnique({ where: { id: input.withdrawalId } })
    if (!withdrawal || withdrawal.status !== 'approved') throw paymentError('提现尚未审核通过或已处理', 409)
    if (withdrawal.accountType !== 'wechat') throw paymentError('当前提现账户不是微信账户', 409)
    if (!withdrawal.reviewedById || withdrawal.reviewedById === input.actorId) throw paymentError('审核与出金必须由不同人员操作', 403)
    const existing = await tx.walletTransfer.findUnique({ where: { withdrawalId: withdrawal.id } })
    if (existing) throw paymentError('提现已提交，请查询转账结果', 409)
    const config = await wechatConfig(tx)
    const prepared = prepareWechatMerchantTransfer(config)
    const identity = await tx.customerIdentity.findFirst({
      where: { accountId: withdrawal.accountId, channel: 'wechat', metadata: { path: "$.appId", equals: config.appId } },
      orderBy: { updatedAt: 'desc' }
    })
    if (!identity?.externalId) throw paymentError('未绑定当前支付小程序的微信身份，请重新授权后申请提现', 409)
    const created = await tx.walletTransfer.create({ data: { transferNo: transferNo(), withdrawalId: withdrawal.id, accountId: withdrawal.accountId, openId: identity.externalId, amount: withdrawal.amount, status: 'SUBMITTING' } })
    await tx.adminAuditLog.create({ data: {
      module: 'wallet', action: 'wallet.withdrawal.transfer', actorId: input.actorId,
      targetType: 'wallet_withdrawal', targetId: withdrawal.id,
      metadata: { transferNo: created.transferNo, reviewerId: withdrawal.reviewedById, amountCents: withdrawal.amount }
    } })
    return { transfer: created, prepared }
  })
  try {
    const result = await createWechatMerchantTransfer(prepared, { transferNo: transfer.transferNo, openId: transfer.openId, amount: transfer.amount, remark: '钱包提现' })
    if (!channelStates.has(result.state)) throw paymentError('微信转账返回未知状态，需核查渠道结果', 502)
    if (terminal.has(result.state) || ['FAIL', 'CANCELLED'].includes(result.state)) {
      return settleWalletWechatTransfer({ transferNo: transfer.transferNo, state: result.state, channelBillNo: result.channelBillNo })
    }
    await prisma.walletTransfer.updateMany({ where: { id: transfer.id, status: 'SUBMITTING' }, data: { status: result.state, channelBillNo: result.channelBillNo, packageInfo: result.packageInfo } })
    return prisma.walletTransfer.findUniqueOrThrow({ where: { id: transfer.id } })
  } catch (error) {
    await prisma.walletTransfer.updateMany({ where: { id: transfer.id, status: 'SUBMITTING' }, data: { status: 'PROCESSING', failureMessage: '渠道受理结果待查询' } })
    throw error
  }
}

export async function refreshWalletWechatTransfer(transferNoValue: string) {
  const transfer = await prisma.walletTransfer.findUnique({ where: { transferNo: transferNoValue } })
  if (!transfer || terminal.has(transfer.status)) return transfer
  const result = await queryWechatMerchantTransfer(transferNoValue)
  return settleWalletWechatTransfer({ transferNo: transferNoValue, state: result.state, channelBillNo: result.channelBillNo })
}

export async function settleWalletWechatTransfer(input: { transferNo: string; state: string; channelBillNo?: string }) {
  if (!channelStates.has(input.state)) throw paymentError('微信转账返回未知状态，需核查渠道结果', 502)
  return prisma.$transaction(async tx => {
    const transfer = await tx.walletTransfer.findUnique({ where: { transferNo: input.transferNo }, include: { withdrawal: true } })
    if (!transfer) return null
    // A terminal financial fact must never be reversed by a delayed notification.
    if (terminal.has(transfer.status)) return transfer
    const status = input.state === 'FAIL' ? 'FAILED' : input.state === 'CANCELLED' ? 'CLOSED' : input.state
    const claimed = await tx.walletTransfer.updateMany({
      where: { id: transfer.id, status: transfer.status },
      data: { status, channelBillNo: input.channelBillNo ?? transfer.channelBillNo, notifyReceivedAt: new Date(), ...(status === 'SUCCESS' ? { succeededAt: new Date() } : {}) }
    })
    if (claimed.count !== 1) return tx.walletTransfer.findUnique({ where: { id: transfer.id } })
    const updated = await tx.walletTransfer.findUniqueOrThrow({ where: { id: transfer.id } })
    if (status === 'SUCCESS') await tx.walletWithdrawal.update({ where: { id: transfer.withdrawalId }, data: { status: 'paid' } })
    // An abnormal/unknown result does not prove that no money left the merchant.
    if (['CLOSED', 'FAILED'].includes(status)) {
      await creditWalletFunding(tx, { accountId: transfer.accountId, fundingType: FUNDING_TYPES.COMMISSION, amount: transfer.amount, sourceType: 'wallet_withdrawal_transfer_failure', sourceId: transfer.id, refundable: false, withdrawable: true, description: '微信提现失败退回可提现分润', relatedType: 'wallet_withdrawal', relatedId: transfer.withdrawalId })
      const account = await tx.account.findUniqueOrThrow({ where: { id: transfer.accountId }, select: { balance: true } })
      await createWalletTransaction(tx, { accountId: transfer.accountId, type: 'INCOME', source: 'REFUND', status: 'success', amount: transfer.amount, balanceAfter: account.balance, description: '微信提现失败退回余额', relatedType: 'wallet_withdrawal', relatedId: transfer.withdrawalId })
      await tx.walletWithdrawal.update({ where: { id: transfer.withdrawalId }, data: { status: 'transfer_failed' } })
    }
    return updated
  })
}

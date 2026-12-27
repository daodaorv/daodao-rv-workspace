import type { PrismaClient } from '@prisma/client'
import { createBusinessHttpError } from '../lib/http-error.js'
import { createWalletTransaction, generateWalletFreezeNo, getWalletAvailability } from './wallet-service.js'
import { consumeWalletFunds } from './wallet-funding-service.js'

export function payEnterpriseGuaranteeWithWallet(prisma: PrismaClient, id: string, operatorId: string) {
  return prisma.$transaction(async tx => {
    // Read the ledger only after acquiring its lock so retries cannot debit it twice.
    await tx.$queryRaw`SELECT id FROM EnterpriseGuaranteeLedger WHERE id = ${id} FOR UPDATE`
    const guarantee = await tx.enterpriseGuaranteeLedger.findUnique({ where: { id } })
    if (!guarantee) throw createBusinessHttpError(404, '企业保证金台账不存在')
    if (guarantee.status === 'frozen') return guarantee
    if (guarantee.status !== 'pending' || guarantee.amount <= 0) throw createBusinessHttpError(409, '企业保证金当前不可支付')
    await tx.$queryRaw`SELECT id FROM Account WHERE id = ${guarantee.accountId} FOR UPDATE`
    const availability = await getWalletAvailability(tx, guarantee.accountId)
    if (!availability || availability.availableBalance < guarantee.amount) throw createBusinessHttpError(409, '企业账户余额不足')
    const frozen = await tx.enterpriseGuaranteeLedger.update({ where: { id }, data: { status: 'frozen', frozenAmount: guarantee.amount, operatedAt: new Date(), operatedById: operatorId } })
    const consumed = await consumeWalletFunds(tx, { accountId: guarantee.accountId, amount: guarantee.amount, relatedType: 'enterprise_guarantee_ledger', relatedId: guarantee.id, description: `企业共享保证金 ${guarantee.guaranteeNo}` })
    const freeze = await tx.walletFreezeLedger.create({ data: { freezeNo: generateWalletFreezeNo(), accountId: guarantee.accountId, freezeType: `enterprise_${guarantee.guaranteeType}`, status: 'active', amount: guarantee.amount, remainingAmount: guarantee.amount, reason: `企业主订单共享${guarantee.guaranteeType === 'vehicle' ? '车辆' : '违章'}保证金`, relatedType: 'enterprise_guarantee_ledger', relatedId: guarantee.id, operatedAt: new Date(), operatedById: operatorId } })
    await createWalletTransaction(tx, { accountId: guarantee.accountId, type: 'EXPENSE', source: 'ORDER_PAYMENT', status: 'success', amount: guarantee.amount, balanceAfter: consumed.balanceAfter, description: `企业共享保证金 ${guarantee.guaranteeNo}`, relatedType: 'enterprise_guarantee_ledger', relatedId: guarantee.id })
    return { ...frozen, freezeNo: freeze.freezeNo }
  }, { isolationLevel: 'ReadCommitted' })
}

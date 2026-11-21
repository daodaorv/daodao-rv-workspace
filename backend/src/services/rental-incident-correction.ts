import { randomBytes } from 'node:crypto'
import type { Prisma, PrismaClient } from '@prisma/client'
import { allocateIncidentCorrection, type IncidentRefundSource } from './rental-incident-correction-allocation.js'
import { creditWalletFunding, FUNDING_TYPES, type FundingType } from './wallet-funding-service.js'
import { createWalletTransaction } from './wallet-service.js'
import { createFinancialPosting } from './financial-posting-service.js'

const correctionInclude = { lines: { include: { refund: true } } } satisfies Prisma.RentalIncidentCorrectionInclude
const correctionError = (statusCode: number, message: string) => Object.assign(new Error(message), { statusCode })

type Source = IncidentRefundSource & {
  sourceType: 'guarantee_deduction' | 'incident_top_up'
  sourceId: string
  paymentId?: string
}

export async function createRentalIncidentCorrection(db: PrismaClient, input: {
  resolutionId: string
  amount: number
  reason: string
  operatorId: string
  idempotencyKey: string
}) {
  const reason = input.reason.trim()
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0 || input.amount > 2147483647 || !reason || reason.length > 500 || !input.idempotencyKey.trim() || input.idempotencyKey.length > 191) {
    throw correctionError(400, '更正金额、原因或幂等键无效')
  }
  return db.$transaction(async tx => {
    const [target] = await tx.$queryRaw<Array<{ orderId: string }>>`SELECT orderId FROM OrderIncidentResolutionLedger WHERE id = ${input.resolutionId}`
    if (!target) throw correctionError(404, '异常结算单不存在')
    await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${target.orderId} FOR UPDATE`
    const [row] = await tx.$queryRaw<Array<{ id: string; orderId: string; orderNo: string; accountId: string; status: string; settledAt: Date | null }>>`
      SELECT id, orderId, orderNo, accountId, status, settledAt FROM OrderIncidentResolutionLedger WHERE id = ${input.resolutionId} FOR UPDATE`
    if (!row) throw correctionError(404, '异常结算单不存在')
    // Claims for the same order serialize with settlement and top-up writes.
    const existing = await tx.rentalIncidentCorrection.findUnique({ where: { resolutionId_idempotencyKey: { resolutionId: row.id, idempotencyKey: input.idempotencyKey } }, include: correctionInclude })
    if (existing) {
      if (existing.amount !== input.amount || existing.reason !== reason || existing.operatorId !== input.operatorId) throw correctionError(409, '幂等键已用于其他更正')
      return existing
    }
    if (!row.settledAt || row.status !== 'settled') throw correctionError(409, '仅已执行的异常结算可更正退款')
    const sources = await getCorrectionSources(tx, row)
    let allocations: ReturnType<typeof allocateIncidentCorrection>
    try {
      allocations = allocateIncidentCorrection(input.amount, sources)
    } catch (error) {
      if (!(error instanceof RangeError)) throw error
      throw correctionError(409, error.message)
    }
    const correction = await tx.rentalIncidentCorrection.create({ data: { resolutionId: row.id, amount: input.amount, reason, operatorId: input.operatorId, idempotencyKey: input.idempotencyKey } })
    for (const allocation of allocations) {
      const source = sources.find(candidate => candidate.id === allocation.sourceId)!
      const { amount, method } = allocation
      const relatedType = 'rental_incident_correction'
      const idempotencyKey = `incident-correction:${correction.id}:${source.sourceType}:${source.sourceId}`
      const line = { correctionId: correction.id, sourceId: source.sourceId, sourceType: source.sourceType, amount, method }
      if (method === 'wallet') {
        const description = `异常结算更正，退回原余额付款：${reason}`
        await tx.$queryRaw`SELECT id FROM Account WHERE id = ${row.accountId} FOR UPDATE`
        await restoreWalletTopUpFunding(tx, { accountId: row.accountId, source, amount, correctionId: correction.id, description })
        const { balance } = await tx.account.findUniqueOrThrow({ where: { id: row.accountId }, select: { balance: true } })
        const transaction = await createWalletTransaction(tx, { accountId: row.accountId, type: 'INCOME', source: 'REFUND', status: 'success', amount, balanceAfter: balance, description, relatedType, relatedId: correction.id })
        await createFinancialPosting(tx, { postingType: 'refund_wallet', direction: 'outbound', amount, accountId: row.accountId, orderId: row.orderId, orderNo: row.orderNo, relatedType, relatedId: correction.id, channel: 'wallet', channelTransactionNo: transaction.id, idempotencyKey, description })
        await tx.rentalIncidentCorrectionLine.create({ data: { ...line, walletTransactionId: transaction.id } })
      } else {
        if (!source.paymentId) throw correctionError(409, '原渠道支付单无法核实')
        const refund = await tx.businessOnlineRefund.create({ data: { refundNo: `BR${randomBytes(15).toString('hex')}`, paymentId: source.paymentId, accountId: row.accountId, provider: method, businessType: relatedType, businessId: correction.id, amount, reason, idempotencyKey, metadata: { orderId: row.orderId, orderNo: row.orderNo }, status: 'PENDING_REVIEW' } })
        await tx.rentalIncidentCorrectionLine.create({ data: { ...line, refundId: refund.id } })
      }
    }
    return tx.rentalIncidentCorrection.findUniqueOrThrow({ where: { id: correction.id }, include: correctionInclude })
  }, { isolationLevel: 'ReadCommitted' })
}

async function restoreWalletTopUpFunding(tx: Prisma.TransactionClient, input: { accountId: string; source: Source; amount: number; correctionId: string; description: string }) {
  const movements = await tx.walletFundingMovement.findMany({
    where: { accountId: input.accountId, relatedType: 'order_incident_top_up', relatedId: input.source.sourceId, movementType: 'consume', amount: { lt: 0 } },
    include: { lot: { select: { fundingType: true } } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
  })
  if (movements.reduce((sum, row) => sum - row.amount, 0) !== input.source.collected) throw correctionError(409, '原余额付款资金批次无法核实')
  let skip = input.source.reserved
  let remaining = input.amount
  const relatedType = 'rental_incident_correction'
  for (const movement of movements) {
    if (!remaining) break
    const skipped = Math.min(skip, -movement.amount)
    skip -= skipped
    const refund = Math.min(remaining, -movement.amount - skipped)
    if (!refund) continue
    const fundingType = movement.lot.fundingType as FundingType
    if (!Object.values(FUNDING_TYPES).includes(fundingType)) throw correctionError(409, '原余额付款资金类型无法核实')
    await creditWalletFunding(tx, { accountId: input.accountId, amount: refund, fundingType, sourceType: relatedType, sourceId: input.correctionId, refundable: false, description: input.description, relatedType, relatedId: input.correctionId, metadata: { originalLotId: movement.lotId, originalMovementId: movement.id } })
    remaining -= refund
  }
  if (remaining) throw correctionError(409, '原余额付款可退资金不足')
}

async function getCorrectionSources(tx: Prisma.TransactionClient, row: { id: string; orderId: string; accountId: string }): Promise<Source[]> {
  const deductions = await tx.financialPostingLedger.findMany({ where: { postingType: 'guarantee_deduct', relatedType: 'order_guarantee_ledger', accountId: row.accountId, orderId: row.orderId, idempotencyKey: { startsWith: `order_incident_resolution_ledger:${row.id}:guarantee_deduct:` } } })
  const topUps = await tx.orderIncidentTopUp.findMany({ where: { resolutionId: row.id, orderId: row.orderId, accountId: row.accountId, status: 'paid' } })
  const sources: Source[] = []
  for (const source of [
    ...deductions.map(item => ({ sourceType: 'guarantee_deduction' as const, paymentType: 'order_guarantee', sourceId: item.relatedId, amount: item.amount })),
    ...topUps.map(item => ({ sourceType: 'incident_top_up' as const, paymentType: 'incident_top_up', sourceId: item.id, amount: item.amount }))
  ]) {
    const { sourceType, sourceId, paymentType, amount } = source
    if (sourceType === 'guarantee_deduction') {
      const guarantee = await tx.orderGuaranteeLedger.findFirst({ where: { id: sourceId, orderId: row.orderId, accountId: row.accountId }, select: { deductedAmount: true } })
      if (!guarantee || guarantee.deductedAmount < amount) throw correctionError(409, '原保证金扣款台账无法核实')
    }
    const id = `${sourceType}:${sourceId}`
    const prior = await tx.rentalIncidentCorrectionLine.aggregate({ where: { correction: { resolutionId: row.id }, sourceType, sourceId, OR: [{ refundId: null }, { refund: { status: { notIn: ['REJECTED', 'CLOSED'] } } }] }, _sum: { amount: true } })
    const reserved = prior._sum.amount ?? 0
    const payments = await tx.businessOnlinePayment.findMany({ where: { businessType: paymentType, businessId: sourceId, accountId: row.accountId, status: 'success' }, take: 2 })
    if (payments.length === 1) {
      const payment = payments[0]
      await tx.$queryRaw`SELECT id FROM BusinessOnlinePayment WHERE id = ${payment.id} FOR UPDATE`
      if (payment.provider !== 'wechat' && payment.provider !== 'alipay') throw correctionError(409, '原付款渠道无法核实')
      const usage = await tx.businessOnlineRefund.aggregate({ where: { paymentId: payment.id, status: { notIn: ['REJECTED', 'CLOSED'] } }, _sum: { amount: true } })
      const capacity = Math.min(amount - reserved, payment.amount - (usage._sum.amount ?? 0))
      sources.push({ id, method: payment.provider, collected: amount, reserved: amount - Math.max(0, capacity), paymentId: payment.id, sourceType, sourceId })
      continue
    }
    if (payments.length > 1 || sourceType !== 'incident_top_up') throw correctionError(409, '原付款记录无法唯一核实')
    const wallet = await tx.walletTransaction.findMany({ where: { accountId: row.accountId, relatedType: 'order_incident_top_up', relatedId: sourceId, type: 'EXPENSE', source: 'ORDER_PAYMENT', status: 'success', amount }, take: 2 })
    if (wallet.length !== 1) throw correctionError(409, '原余额付款记录无法唯一核实')
    sources.push({ id, method: 'wallet', collected: amount, reserved, sourceType, sourceId })
  }
  return sources
}

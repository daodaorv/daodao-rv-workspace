import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  const accounts = await prisma.account.findMany({ select: { id: true } })
  let changed = 0
  for (const account of accounts) {
    await prisma.$transaction(async (tx) => {
      const lots = await tx.walletFundingLot.findMany({
        where: { accountId: account.id, fundingType: { in: ['recharge_principal', 'recharge_bonus', 'commission'] }, originalAmount: { gt: 0 } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
      })
      const expenses = await tx.walletTransaction.findMany({
        where: { accountId: account.id, type: 'EXPENSE', status: { in: ['success', 'pending'] }, amount: { gt: 0 } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
      })
      let lotIndex = 0
      let remainingLot = lots[0]?.originalAmount ?? 0
      for (const expense of expenses) {
        let remainingExpense = expense.amount
        while (remainingExpense > 0 && lotIndex < lots.length) {
          const lot = lots[lotIndex]
          const amount = Math.min(remainingExpense, remainingLot)
          if (amount > 0) {
            const relatedType = 'legacy_wallet_transaction'
            const relatedId = expense.id
            const exists = await tx.walletFundingMovement.findFirst({ where: { lotId: lot.id, movementType: 'consume', relatedType, relatedId } })
            if (!exists) {
              await tx.walletFundingLot.update({ where: { id: lot.id }, data: {
                remainingAmount: { decrement: amount },
                consumedAmount: { increment: amount },
                refundableAmount: lot.fundingType === 'recharge_principal' ? { decrement: Math.min(amount, lot.refundableAmount) } : undefined,
                withdrawableAmount: lot.fundingType === 'commission' ? { decrement: Math.min(amount, lot.withdrawableAmount) } : undefined,
                status: remainingLot === amount ? 'depleted' : lot.status
              } })
              await tx.walletFundingMovement.create({ data: { accountId: account.id, lotId: lot.id, movementType: 'consume', amount: -amount, relatedType, relatedId, description: `历史钱包支出回填：${expense.description}`, createdAt: expense.createdAt } })
              changed += 1
            }
          }
          remainingExpense -= amount
          remainingLot -= amount
          if (remainingLot <= 0) {
            lotIndex += 1
            remainingLot = lots[lotIndex]?.originalAmount ?? 0
          }
        }
        if (remainingExpense > 0) throw new Error(`账户 ${account.id} 的历史支出超过可追溯资金批次：${expense.id}`)
      }
    })
  }
  console.log(`wallet funding consumption backfill complete: ${changed} movements`)
}

main().finally(() => prisma.$disconnect())

import { requireFinanceAccess } from './mobile-access.js'
import type { FastifyInstance } from 'fastify'
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { success } from "../../lib/response.js";
import { buildPagination } from ".././admin-helpers.js";
import { walletTransactionInclude, toWalletTransactionPayload } from './shared.js'

const listWalletTransactionsQuerySchema = z.object({
  type: z.string().trim().optional(),
  status: z.string().trim().optional(),
  source: z.string().trim().optional(),
  fundingType: z.enum(['recharge_principal', 'recharge_bonus', 'commission']).optional(),
  accountId: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

function buildWalletTransactionWhere(query: z.infer<typeof listWalletTransactionsQuerySchema>) {
  const where: Prisma.WalletTransactionWhereInput = {}

  if (query.type) {
    where.type = query.type
  }
  if (query.status) {
    where.status = query.status
  }
  if (query.source) {
    where.source = query.source
  }
  if (query.fundingType) {
    const sourceGroups: Record<string, string[]> = {
      recharge_principal: ['RECHARGE', 'RECHARGE_ADMIN', 'RECHARGE_REVERSAL', 'RECHARGE_REFUND'],
      recharge_bonus: ['RECHARGE_BONUS', 'WALLET_RECHARGE_BONUS'],
      commission: ['COMMISSION', 'INVITE_REWARD', 'HOSTING_INCOME']
    }
    where.source = { in: sourceGroups[query.fundingType] }
  }
  if (query.accountId) {
    where.accountId = query.accountId
  }

  return where
}

export function registerFinanceGetV1FinanceWalletTransactionsRoute(app: FastifyInstance, mobile = false) {


  app.get('/v1/finance/wallet-transactions', { preHandler: [app.authenticate] }, async (request) => {
    await requireFinanceAccess(app, request, mobile, 'finance.view')
    const query = listWalletTransactionsQuerySchema.parse(request.query)
    const where = buildWalletTransactionWhere(query)
    const skip = (query.page - 1) * query.pageSize

    const [total, transactions] = await Promise.all([
      app.prisma.walletTransaction.count({ where }),
      app.prisma.walletTransaction.findMany({
        where,
        include: walletTransactionInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      transactions: transactions.map(toWalletTransactionPayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })
}

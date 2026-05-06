import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import {
  approveWalletWithdrawal,
  rejectWalletWithdrawal,
  toWalletWithdrawalPayload,
  WALLET_WITHDRAWAL_PENDING_STATUSES
} from '../services/wallet-service.js'

const listWalletWithdrawalsQuerySchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const reviewWalletWithdrawalSchema = z.object({
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().max(200).optional()
})

function ensurePcAdminUser(request: { user: { userType: string } }) {
  if (request.user.userType !== 'pc_admin') {
    throw new Error('pc admin permission required')
  }
}

export async function registerAdminWalletWithdrawalRoutes(app: FastifyInstance) {
  app.get('/v1/wallet/withdrawals', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      ensurePcAdminUser(request)
    } catch (error) {
      return reply.status(403).send({ code: 403, message: error instanceof Error ? error.message : 'forbidden', data: null })
    }

    const query = listWalletWithdrawalsQuerySchema.parse(request.query)
    const skip = (query.page - 1) * query.pageSize
    const where = query.status
      ? { status: query.status }
      : {
          status: {
            in: WALLET_WITHDRAWAL_PENDING_STATUSES as unknown as string[]
          }
        }

    const [total, withdrawals] = await Promise.all([
      app.prisma.walletWithdrawal.count({ where }),
      app.prisma.walletWithdrawal.findMany({
        where,
        include: {
          account: {
            select: {
              id: true,
              nickname: true,
              phone: true
            }
          }
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      withdrawals: withdrawals.map(toWalletWithdrawalPayload),
      pagination: {
        current: query.page,
        pageSize: query.pageSize,
        total,
        pages: total === 0 ? 0 : Math.ceil(total / query.pageSize)
      }
    })
  })

  app.post('/v1/wallet/withdrawals/:id/review', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      ensurePcAdminUser(request)
    } catch (error) {
      return reply.status(403).send({ code: 403, message: error instanceof Error ? error.message : 'forbidden', data: null })
    }

    const { id } = request.params as { id: string }
    const body = reviewWalletWithdrawalSchema.parse(request.body)

    try {
      const withdrawal = await app.prisma.$transaction((tx) =>
        body.action === 'approve'
          ? approveWalletWithdrawal(tx, {
              withdrawalId: id,
              reviewerId: request.user.sub,
              reviewRemark: body.remark
            })
          : rejectWalletWithdrawal(tx, {
              withdrawalId: id,
              reviewerId: request.user.sub,
              reviewRemark: body.remark
            })
      )

      return success({
        id: withdrawal.id,
        withdrawalNo: withdrawal.withdrawalNo,
        action: body.action,
        status: withdrawal.status,
        reviewRemark: withdrawal.reviewRemark,
        reviewedAt: withdrawal.reviewedAt?.toISOString() ?? null,
        restoredAmount: body.action === 'reject' ? Number((withdrawal.amount / 100).toFixed(2)) : 0
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : '提现审核失败'
      const statusCode = message === 'pc admin permission required' ? 403 : message === '提现单不存在' ? 404 : 409
      return reply.status(statusCode).send({
        code: statusCode,
        message,
        data: null
      })
    }
  })
}

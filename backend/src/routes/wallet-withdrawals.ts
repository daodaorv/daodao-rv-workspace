import { BusinessHttpError } from '../lib/http-error.js'
import type { FastifyInstance } from 'fastify'
import type { Prisma, WalletWithdrawal } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import {
  approveWalletWithdrawal,
  rejectWalletWithdrawal,
  toWalletWithdrawalPayload,
  WALLET_WITHDRAWAL_PENDING_STATUSES
} from '../services/wallet-service.js'
import { submitWalletWechatTransfer } from '../services/wechat-transfer-service.js'

import { requireFinanceAccess } from './finance/mobile-access.js'

export const WALLET_WITHDRAWAL_APPROVE_SECOND_CONFIRM_TEXT = '确认通过提现审核'
export const WALLET_WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT = '确认驳回提现审核'

const listWalletWithdrawalsQuerySchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const reviewWalletWithdrawalSchema = z.object({
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().max(200).optional(),
  secondConfirmText: z.coerce.string().trim().max(80).optional()
})

function toWalletWithdrawalAuditSnapshot(withdrawal: WalletWithdrawal) {
  return {
    id: withdrawal.id,
    withdrawalNo: withdrawal.withdrawalNo,
    accountId: withdrawal.accountId,
    amount: Number((withdrawal.amount / 100).toFixed(2)),
    accountType: withdrawal.accountType,
    status: withdrawal.status,
    reviewRemark: withdrawal.reviewRemark,
    reviewedAt: withdrawal.reviewedAt?.toISOString() ?? null,
    reviewedById: withdrawal.reviewedById,
    createdAt: withdrawal.createdAt.toISOString()
  }
}

export async function registerAdminWalletWithdrawalRoutes(app: FastifyInstance, mobile = false) {
  app.get('/v1/wallet/withdrawals', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      await requireFinanceAccess(app, request, mobile, 'wallet.withdrawals.view')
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
          transfer: true,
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
      await requireFinanceAccess(app, request, mobile, 'wallet.withdrawals.review')
    } catch (error) {
      return reply.status(403).send({ code: 403, message: error instanceof Error ? error.message : 'forbidden', data: null })
    }

    const { id } = request.params as { id: string }
    const body = reviewWalletWithdrawalSchema.parse(request.body)
    const expectedSecondConfirmText =
      body.action === 'approve'
        ? WALLET_WITHDRAWAL_APPROVE_SECOND_CONFIRM_TEXT
        : WALLET_WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT
    if (body.secondConfirmText !== expectedSecondConfirmText) {
      return reply.status(400).send({
        code: 400,
        message: 'wallet withdrawal second confirmation mismatch',
        data: null
      })
    }

    try {
      const withdrawal = await app.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM WalletWithdrawal WHERE id = ${id} FOR UPDATE`
        const beforeWithdrawal = await tx.walletWithdrawal.findUnique({
          where: { id }
        })
        const reviewedWithdrawal =
          body.action === 'approve'
            ? await approveWalletWithdrawal(tx, {
              withdrawalId: id,
              reviewerId: request.user.sub,
              reviewRemark: body.remark
            })
            : await rejectWalletWithdrawal(tx, {
              withdrawalId: id,
              reviewerId: request.user.sub,
              reviewRemark: body.remark
            })

        await tx.adminAuditLog.create({
          data: {
            module: 'wallet',
            action: body.action === 'approve' ? 'wallet.withdrawal.approve' : 'wallet.withdrawal.reject',
            actorId: request.user.sub,
            actorPhone: request.user.phone ?? undefined,
            actorName: request.user.phone ?? undefined,
            targetType: 'wallet_withdrawal',
            targetId: reviewedWithdrawal.id,
            reason: body.remark ?? undefined,
            before: beforeWithdrawal
              ? (toWalletWithdrawalAuditSnapshot(beforeWithdrawal) as Prisma.InputJsonValue)
              : undefined,
            after: toWalletWithdrawalAuditSnapshot(reviewedWithdrawal) as Prisma.InputJsonValue,
            metadata: {
              withdrawalNo: reviewedWithdrawal.withdrawalNo,
              action: body.action,
              accountId: reviewedWithdrawal.accountId,
              amount: Number((reviewedWithdrawal.amount / 100).toFixed(2)),
              highRiskSecondConfirm: true,
              secondConfirmText: body.secondConfirmText
            } as Prisma.InputJsonValue
          }
        })

        return reviewedWithdrawal
      })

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
      const message = (error as { code?: string }).code === 'P2025' ? '当前提现单不可审核' : error instanceof Error ? error.message : '提现审核失败'
      const statusCode = message === 'pc admin permission required' ? 403 : message === '提现单不存在' ? 404 : 409
      return reply.status(statusCode).send({
        code: statusCode,
        message,
        data: null
      })
    }
  })

  app.post('/v1/wallet/withdrawals/:id/transfer', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      await requireFinanceAccess(app, request, mobile, 'wallet.withdrawals.review')
      const { id } = request.params as { id: string }
      return success(await submitWalletWechatTransfer({ withdrawalId: id, actorId: request.user.sub }))
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode ?? 409
      return reply.status(statusCode).send({ code: statusCode, message: error instanceof BusinessHttpError ? error.message : '提现转账未能提交，请先核对转账状态', data: null })
    }
  })
}

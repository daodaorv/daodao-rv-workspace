import type { FastifyInstance } from 'fastify'
import { customAlphabet } from "nanoid";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { success } from "../../lib/response.js";
import { createFinancialPosting } from "../../services/financial-posting-service.js";
import { createWalletTransaction, generateWalletFreezeNo, getWalletAvailability, yuanToCents } from "../../services/wallet-service.js";
import { buildPagination, centsToYuan, createHttpError, ensurePcAdminUser, toIsoString } from ".././admin-helpers.js";
import { accountSelect, writeFinanceAuditLog, sendError } from './shared.js'

const guaranteeNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

const CLOSED_GUARANTEE_STATUSES = ['released', 'deducted', 'cancelled'] as const

const FINANCE_GUARANTEE_CREATE_SECOND_CONFIRM_TEXT = '确认冻结保证金'

const FINANCE_GUARANTEE_DEDUCT_SECOND_CONFIRM_TEXT = '确认扣减保证金'

const FINANCE_GUARANTEE_RELEASE_SECOND_CONFIRM_TEXT = '确认释放保证金'

const listGuaranteesQuerySchema = z.object({
  guaranteeType: z.enum(['rental_deposit', 'violation_deposit']).optional(),
  status: z.string().trim().optional(),
  orderNo: z.string().trim().optional(),
  accountId: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const createGuaranteeSchema = z.object({
  orderNo: z.string().trim().min(1).optional(),
  orderId: z.string().trim().min(1).optional(),
  guaranteeType: z.enum(['rental_deposit', 'violation_deposit']),
  amount: z.number().positive(),
  reason: z.string().trim().min(1).max(300),
  secondConfirmText: z.string().trim().min(1).max(80)
})

const actionGuaranteeSchema = z.object({
  action: z.enum(['release', 'deduct']),
  amount: z.number().positive(),
  remark: z.string().trim().max(300).optional(),
  secondConfirmText: z.string().trim().min(1).max(80)
})

const guaranteeInclude = {
  order: {
    select: {
      id: true,
      orderNo: true,
      status: true,
      actualAmount: true,
      createdAt: true
    }
  },
  account: {
    select: accountSelect
  },
  operator: {
    select: accountSelect
  }
} satisfies Prisma.OrderGuaranteeLedgerInclude

type OrderGuaranteeLedgerWithRelations = Prisma.OrderGuaranteeLedgerGetPayload<{
  include: typeof guaranteeInclude
}>

function generateGuaranteeNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `GD${y}${m}${d}${guaranteeNoAlphabet()}`
}

function buildGuaranteesWhere(query: z.infer<typeof listGuaranteesQuerySchema>) {
  const where: Prisma.OrderGuaranteeLedgerWhereInput = {}

  if (query.guaranteeType) {
    where.guaranteeType = query.guaranteeType
  }
  if (query.status) {
    where.status = query.status
  }
  if (query.orderNo) {
    where.orderNo = {
      contains: query.orderNo
    }
  }
  if (query.accountId) {
    where.accountId = query.accountId
  }

  return where
}

function toGuaranteePayload(guarantee: OrderGuaranteeLedgerWithRelations) {
  return {
    id: guarantee.id,
    guaranteeNo: guarantee.guaranteeNo,
    orderId: guarantee.orderId,
    orderNo: guarantee.orderNo,
    accountId: guarantee.accountId,
    guaranteeType: guarantee.guaranteeType,
    status: guarantee.status,
    amount: centsToYuan(guarantee.amount),
    frozenAmount: centsToYuan(guarantee.frozenAmount),
    deductedAmount: centsToYuan(guarantee.deductedAmount),
    releasedAmount: centsToYuan(guarantee.releasedAmount),
    reason: guarantee.reason,
    operationRemark: guarantee.operationRemark ?? '',
    operatedAt: toIsoString(guarantee.operatedAt),
    operatedById: guarantee.operatedById,
    createdAt: guarantee.createdAt.toISOString(),
    updatedAt: guarantee.updatedAt.toISOString(),
    order: {
      ...guarantee.order,
      actualAmount: centsToYuan(guarantee.order.actualAmount),
      createdAt: guarantee.order.createdAt.toISOString()
    },
    customer: guarantee.account,
    operator: guarantee.operator
  }
}

export function registerFinanceGetV1FinanceGuaranteesRoute(app: FastifyInstance) {


  app.get('/v1/finance/guarantees', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listGuaranteesQuerySchema.parse(request.query)
    const where = buildGuaranteesWhere(query)
    const skip = (query.page - 1) * query.pageSize

    const [total, guarantees] = await Promise.all([
      app.prisma.orderGuaranteeLedger.count({ where }),
      app.prisma.orderGuaranteeLedger.findMany({
        where,
        include: guaranteeInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      guarantees: guarantees.map(toGuaranteePayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })
}

export function registerFinancePostV1FinanceGuaranteesRoute(app: FastifyInstance) {


  app.post('/v1/finance/guarantees', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      ensurePcAdminUser(request)
      const body = createGuaranteeSchema.parse(request.body)
      if (!body.orderNo && !body.orderId) {
        throw createHttpError(400, 'orderNo or orderId is required')
      }
      if (body.secondConfirmText !== FINANCE_GUARANTEE_CREATE_SECOND_CONFIRM_TEXT) {
        throw createHttpError(400, 'finance guarantee second confirmation mismatch')
      }
      const amount = yuanToCents(body.amount)
      const order = await app.prisma.order.findUnique({
        where: body.orderId ? { id: body.orderId } : { orderNo: body.orderNo },
        select: {
          id: true,
          orderNo: true,
          accountId: true
        }
      })

      if (!order) {
        throw createHttpError(404, 'order not found')
      }

      const guarantee = await app.prisma.$transaction(async (tx) => {
        const availability = await getWalletAvailability(tx, order.accountId)
        if (!availability) {
          throw createHttpError(404, 'user not found')
        }
        if (availability.availableBalance < amount) {
          throw createHttpError(409, 'guarantee freeze amount exceeds available wallet balance')
        }

        const created = await tx.orderGuaranteeLedger.create({
          data: {
            guaranteeNo: generateGuaranteeNo(),
            orderId: order.id,
            orderNo: order.orderNo,
            accountId: order.accountId,
            guaranteeType: body.guaranteeType,
            status: 'frozen',
            amount,
            frozenAmount: amount,
            deductedAmount: 0,
            releasedAmount: 0,
            reason: body.reason,
            operatedAt: new Date(),
            operatedById: request.user.sub
          },
          include: guaranteeInclude
        })

        const walletFreeze = await tx.walletFreezeLedger.create({
          data: {
            freezeNo: generateWalletFreezeNo(),
            accountId: order.accountId,
            freezeType: body.guaranteeType,
            status: 'active',
            amount,
            remainingAmount: amount,
            deductedAmount: 0,
            releasedAmount: 0,
            reason: body.reason,
            relatedType: 'order_guarantee_ledger',
            relatedId: created.id,
            operatedAt: new Date(),
            operatedById: request.user.sub
          }
        })

        await createFinancialPosting(tx, {
          postingType: 'guarantee_freeze',
          direction: 'freeze',
          amount,
          accountId: order.accountId,
          orderId: order.id,
          orderNo: order.orderNo,
          relatedType: 'order_guarantee_ledger',
          relatedId: created.id,
          channel: 'wallet_freeze',
          channelTransactionNo: walletFreeze.freezeNo,
          idempotencyKey: `order_guarantee_ledger:${created.id}:freeze`,
          description: `Guarantee ${created.guaranteeNo} frozen`,
          metadata: {
            guaranteeNo: created.guaranteeNo,
            guaranteeType: body.guaranteeType,
            walletFreezeLedgerId: walletFreeze.id,
            highRiskSecondConfirm: true,
            secondConfirmText: body.secondConfirmText
          } as Prisma.InputJsonValue
        })

        await writeFinanceAuditLog(tx, {
          action: 'finance.guarantee.create',
          actorId: request.user.sub,
          actorPhone: request.user.phone,
          targetId: created.id,
          reason: body.reason,
          after: toGuaranteePayload(created) as Prisma.InputJsonValue,
          metadata: {
            guaranteeType: body.guaranteeType,
            orderNo: order.orderNo,
            walletFreezeLedgerId: walletFreeze.id,
            highRiskSecondConfirm: true,
            secondConfirmText: body.secondConfirmText
          } as Prisma.InputJsonValue
        })

        return created
      })

      return success(toGuaranteePayload(guarantee))
    } catch (error) {
      return sendError(reply, error, 'create guarantee failed')
    }
  })
}

export function registerFinancePatchV1FinanceGuaranteesByIdActionRoute(app: FastifyInstance) {


  app.patch('/v1/finance/guarantees/:id/action', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      ensurePcAdminUser(request)
      const { id } = request.params as { id: string }
      const body = actionGuaranteeSchema.parse(request.body)
      const expectedSecondConfirmText =
        body.action === 'deduct'
          ? FINANCE_GUARANTEE_DEDUCT_SECOND_CONFIRM_TEXT
          : FINANCE_GUARANTEE_RELEASE_SECOND_CONFIRM_TEXT
      if (body.secondConfirmText !== expectedSecondConfirmText) {
        throw createHttpError(400, 'finance guarantee second confirmation mismatch')
      }
      const amount = yuanToCents(body.amount)

      const updatedGuarantee = await app.prisma.$transaction(async (tx) => {
        const existing = await tx.orderGuaranteeLedger.findUnique({
          where: { id },
          include: guaranteeInclude
        })

        if (!existing) {
          throw createHttpError(404, 'guarantee ledger not found')
        }
        if (CLOSED_GUARANTEE_STATUSES.includes(existing.status as typeof CLOSED_GUARANTEE_STATUSES[number])) {
          throw createHttpError(409, 'guarantee ledger is closed')
        }
        if (amount > existing.frozenAmount) {
          throw createHttpError(409, 'guarantee action amount exceeds frozen amount')
        }

        const walletFreeze = await tx.walletFreezeLedger.findFirst({
          where: {
            accountId: existing.accountId,
            relatedType: 'order_guarantee_ledger',
            relatedId: id
          }
        })
        if (!walletFreeze) {
          throw createHttpError(409, 'guarantee wallet freeze ledger not found')
        }
        if (amount > walletFreeze.remainingAmount) {
          throw createHttpError(409, 'guarantee action amount exceeds wallet freeze amount')
        }

        const nextFrozenAmount = existing.frozenAmount - amount
        const nextDeductedAmount =
          body.action === 'deduct' ? existing.deductedAmount + amount : existing.deductedAmount
        const nextReleasedAmount =
          body.action === 'release' ? existing.releasedAmount + amount : existing.releasedAmount
        const nextStatus =
          nextFrozenAmount > 0
            ? nextDeductedAmount > 0
              ? 'partially_deducted'
              : 'frozen'
            : nextDeductedAmount > 0
              ? 'deducted'
              : 'released'

        let walletTransaction: Awaited<ReturnType<typeof createWalletTransaction>> | null = null
        if (body.action === 'deduct') {
          const account = await tx.account.findUnique({
            where: { id: existing.accountId },
            select: { balance: true }
          })
          if (!account) {
            throw createHttpError(404, 'user not found')
          }
          if (account.balance < amount) {
            throw createHttpError(409, 'wallet balance is lower than guarantee deduction amount')
          }
          const balanceAfter = account.balance - amount
          await tx.account.update({
            where: { id: existing.accountId },
            data: {
              balance: {
                decrement: amount
              }
            }
          })
          walletTransaction = await createWalletTransaction(tx, {
            accountId: existing.accountId,
            type: 'EXPENSE',
            source: 'GUARANTEE_DEDUCTION',
            status: 'success',
            amount,
            balanceAfter,
            description: `Guarantee deduction ${existing.guaranteeNo}`,
            relatedType: 'order_guarantee_ledger',
            relatedId: existing.id
          })
        }

        const nextFreezeRemainingAmount = walletFreeze.remainingAmount - amount
        const updatedWalletFreeze = await tx.walletFreezeLedger.update({
          where: { id: walletFreeze.id },
          data: {
            status: nextFreezeRemainingAmount > 0 ? 'active' : body.action === 'deduct' ? 'deducted' : 'released',
            remainingAmount: nextFreezeRemainingAmount,
            deductedAmount: body.action === 'deduct' ? walletFreeze.deductedAmount + amount : walletFreeze.deductedAmount,
            releasedAmount: body.action === 'release' ? walletFreeze.releasedAmount + amount : walletFreeze.releasedAmount,
            deductReason: body.action === 'deduct' ? body.remark ?? null : walletFreeze.deductReason,
            releaseReason: body.action === 'release' ? body.remark ?? null : walletFreeze.releaseReason,
            operatedAt: new Date(),
            operatedById: request.user.sub
          }
        })

        const updated = await tx.orderGuaranteeLedger.update({
          where: { id },
          data: {
            status: nextStatus,
            frozenAmount: nextFrozenAmount,
            deductedAmount: nextDeductedAmount,
            releasedAmount: nextReleasedAmount,
            operationRemark: body.remark ?? null,
            operatedAt: new Date(),
            operatedById: request.user.sub
          },
          include: guaranteeInclude
        })

        await createFinancialPosting(tx, {
          postingType: body.action === 'deduct' ? 'guarantee_deduct' : 'guarantee_release',
          direction: body.action === 'deduct' ? 'outbound' : 'release',
          amount,
          accountId: existing.accountId,
          orderId: existing.orderId,
          orderNo: existing.orderNo,
          relatedType: 'order_guarantee_ledger',
          relatedId: existing.id,
          channel: body.action === 'deduct' ? 'wallet' : 'wallet_freeze',
          channelTransactionNo: body.action === 'deduct' ? walletTransaction?.id ?? null : updatedWalletFreeze.freezeNo,
          idempotencyKey: `order_guarantee_ledger:${existing.id}:${body.action}:${amount}`,
          description: `Guarantee ${existing.guaranteeNo} ${body.action}`,
          metadata: {
            guaranteeNo: existing.guaranteeNo,
            action: body.action,
            walletFreezeLedgerId: updatedWalletFreeze.id,
            walletTransactionId: walletTransaction?.id ?? null,
            highRiskSecondConfirm: true,
            secondConfirmText: body.secondConfirmText
          } as Prisma.InputJsonValue
        })

        await writeFinanceAuditLog(tx, {
          action: `finance.guarantee.${body.action}`,
          actorId: request.user.sub,
          actorPhone: request.user.phone,
          targetId: id,
          reason: body.remark,
          before: toGuaranteePayload(existing) as Prisma.InputJsonValue,
          after: toGuaranteePayload(updated) as Prisma.InputJsonValue,
          metadata: {
            action: body.action,
            actionAmount: body.amount,
            walletFreezeLedgerId: updatedWalletFreeze.id,
            walletTransactionId: walletTransaction?.id ?? null,
            highRiskSecondConfirm: true,
            secondConfirmText: body.secondConfirmText
          } as Prisma.InputJsonValue
        })

        return updated
      })

      return success({
        ...toGuaranteePayload(updatedGuarantee),
        action: body.action
      })
    } catch (error) {
      return sendError(reply, error, 'action guarantee failed')
    }
  })
}

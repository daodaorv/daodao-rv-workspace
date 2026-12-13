import { ensureAdminActionPermission, ensurePlatformStaffPermission } from '../admin-helpers.js'
import type { Prisma } from '@prisma/client'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import { RENTAL_GUARANTEE_TYPES } from '../../services/rental-guarantee-service.js'
import { refreshOrderGuaranteeRefund, reviewUnifiedBusinessRefund } from '../../services/unified-business-payment-service.js'
import { buildPagination, centsToYuan, createHttpError, getAdminDataScope, toIsoString } from '../admin-helpers.js'
import type { AdminDataScopeContext } from '../admin-helpers.js'
import { accountSelect } from './shared.js'

const listGuaranteesQuerySchema = z.object({
  guaranteeType: z.enum(RENTAL_GUARANTEE_TYPES).optional(),
  status: z.string().trim().optional(),
  orderNo: z.string().trim().optional(),
  accountId: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const reviewGuaranteeRefundSchema = z.object({
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().max(300).optional()
}).refine(({ action, remark }) => action !== 'reject' || Boolean(remark), {
  path: ['remark'],
  message: '请填写拒绝原因'
})

const guaranteeInclude = {
  order: {
    select: {
      id: true,
      orderNo: true,
      accountId: true,
      status: true,
      actualAmount: true,
      createdAt: true
    }
  },
  account: { select: accountSelect },
  operator: { select: accountSelect }
} satisfies Prisma.OrderGuaranteeLedgerInclude

const refundInclude = {
  payment: {
    select: {
      paymentNo: true,
      businessId: true,
      accountId: true,
      provider: true,
      amount: true
    }
  }
} satisfies Prisma.BusinessOnlineRefundInclude

type Guarantee = Prisma.OrderGuaranteeLedgerGetPayload<{ include: typeof guaranteeInclude }>
type GuaranteeRefund = Prisma.BusinessOnlineRefundGetPayload<{ include: typeof refundInclude }>

function buildGuaranteesWhere(scope: AdminDataScopeContext): Prisma.OrderGuaranteeLedgerWhereInput {
  const where: Prisma.OrderGuaranteeLedgerWhereInput = { guaranteeType: { in: [...RENTAL_GUARANTEE_TYPES] } }
  if (scope.type === 'store') {
    const storeId = scope.storeId ?? '__admin_scope_denied__'
    where.order = { OR: [{ pickupStoreId: storeId }, { returnStoreId: storeId }] }
  }
  return where
}

function guaranteeRefundsWhere(guaranteeIds: string[]): Prisma.BusinessOnlineRefundWhereInput {
  return {
    businessType: 'order_guarantee',
    businessId: { in: guaranteeIds },
    provider: { in: ['wechat', 'alipay'] },
    payment: { businessType: 'order_guarantee', status: 'success' }
  }
}

function matchesGuarantee(refund: GuaranteeRefund, guarantee: Guarantee) {
  return guarantee.order.accountId === guarantee.accountId
    && guarantee.order.orderNo === guarantee.orderNo
    && refund.businessId === guarantee.id
    && refund.accountId === guarantee.accountId
    && refund.payment.businessId === guarantee.id
    && refund.payment.accountId === guarantee.accountId
    && refund.payment.provider === refund.provider
    && refund.amount > 0
    && refund.amount <= refund.payment.amount
}

function toGuaranteeRefundPayload(refund: Omit<GuaranteeRefund, 'payment'>, paymentNo: string) {
  return {
    id: refund.id,
    refundNo: refund.refundNo,
    paymentNo,
    provider: refund.provider,
    amount: centsToYuan(refund.amount),
    reason: refund.reason,
    status: refund.status,
    reviewedAt: toIsoString(refund.reviewedAt),
    reviewedById: refund.reviewedById,
    channelRefundNo: refund.channelRefundNo,
    failureMessage: refund.failureMessage,
    submittedAt: toIsoString(refund.submittedAt),
    succeededAt: toIsoString(refund.succeededAt),
    createdAt: refund.createdAt.toISOString()
  }
}

function toGuaranteePayload(guarantee: Guarantee, refunds: GuaranteeRefund[]) {
  const { order } = guarantee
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
      id: order.id,
      orderNo: order.orderNo,
      status: order.status,
      actualAmount: centsToYuan(order.actualAmount),
      createdAt: order.createdAt.toISOString()
    },
    customer: guarantee.account,
    operator: guarantee.operator,
    refunds: refunds.map(refund => toGuaranteeRefundPayload(refund, refund.payment.paymentNo))
  }
}

async function findScopedGuaranteeRefund(app: FastifyInstance, request: FastifyRequest, mobile: boolean) {
  const { id, refundNo } = request.params as { id: string; refundNo: string }
  const scope = mobile ? { type: 'platform' as const, storeId: null, organizationId: null } : await getAdminDataScope(app, request)
  const guarantee = await app.prisma.orderGuaranteeLedger.findFirst({
    where: { ...buildGuaranteesWhere(scope), id },
    include: guaranteeInclude
  })
  if (!guarantee) throw createHttpError(404, '保证金台账不存在')

  const refund = await app.prisma.businessOnlineRefund.findFirst({
    where: { ...guaranteeRefundsWhere([id]), refundNo },
    include: refundInclude
  })
  if (!refund || !matchesGuarantee(refund, guarantee)) {
    throw createHttpError(404, '保证金退款单不存在')
  }
  return refund
}

export function registerFinanceGuaranteeRoutes(app: FastifyInstance, mobile = false) {
  app.get('/v1/finance/guarantees', { preHandler: [app.authenticate] }, async request => {
    await (mobile ? ensurePlatformStaffPermission : ensureAdminActionPermission)(app, request, 'finance.view')
    const query = listGuaranteesQuerySchema.parse(request.query)
    const scope = mobile ? { type: 'platform' as const, storeId: null, organizationId: null } : await getAdminDataScope(app, request)
    const where = buildGuaranteesWhere(scope)
    if (query.guaranteeType) where.guaranteeType = query.guaranteeType
    if (query.status) where.status = query.status
    if (query.orderNo) where.orderNo = { contains: query.orderNo }
    if (query.accountId) where.accountId = query.accountId

    const [total, guarantees] = await Promise.all([
      app.prisma.orderGuaranteeLedger.count({ where }),
      app.prisma.orderGuaranteeLedger.findMany({
        where,
        include: guaranteeInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize
      })
    ])
    const refunds = guarantees.length === 0 ? [] : await app.prisma.businessOnlineRefund.findMany({
      where: guaranteeRefundsWhere(guarantees.map(guarantee => guarantee.id)),
      include: refundInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
    })
    const guaranteesById = new Map(guarantees.map(guarantee => [guarantee.id, guarantee]))
    const refundsByGuaranteeId = new Map<string, GuaranteeRefund[]>()
    for (const refund of refunds) {
      const guarantee = guaranteesById.get(refund.businessId)
      if (!guarantee || !matchesGuarantee(refund, guarantee)) continue
      const guaranteeRefunds = refundsByGuaranteeId.get(guarantee.id) ?? []
      guaranteeRefunds.push(refund)
      refundsByGuaranteeId.set(guarantee.id, guaranteeRefunds)
    }

    return success({
      guarantees: guarantees.map(guarantee => toGuaranteePayload(guarantee, refundsByGuaranteeId.get(guarantee.id) ?? [])),
      pagination: buildPagination({ page: query.page, pageSize: query.pageSize, total })
    })
  })

  app.patch('/v1/finance/guarantees/:id/refunds/:refundNo/review', { preHandler: [app.authenticate] }, async request => {
    const body = reviewGuaranteeRefundSchema.parse(request.body)
    await (mobile ? ensurePlatformStaffPermission : ensureAdminActionPermission)(app, request, 'finance.guarantees.manage')
    const refund = await findScopedGuaranteeRefund(app, request, mobile)
    const reviewed = await reviewUnifiedBusinessRefund({
      refundNo: refund.refundNo,
      expectedBusinessType: 'order_guarantee',
      approved: body.action === 'approve',
      reviewerId: request.user.sub,
      remark: body.remark
    })
    return success(toGuaranteeRefundPayload(reviewed, refund.payment.paymentNo))
  })

  app.post('/v1/finance/guarantees/:id/refunds/:refundNo/refresh', { preHandler: [app.authenticate] }, async request => {
    await (mobile ? ensurePlatformStaffPermission : ensureAdminActionPermission)(app, request, 'finance.guarantees.manage')
    const refund = await findScopedGuaranteeRefund(app, request, mobile)
    const refreshed = await refreshOrderGuaranteeRefund(refund.refundNo)
    return success(toGuaranteeRefundPayload(refreshed, refund.payment.paymentNo))
  })
}

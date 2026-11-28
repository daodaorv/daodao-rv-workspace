import { requireFinanceAccess } from './mobile-access.js'
import { readRefundFeeItems } from './refund-fee-items.js'
import type { FastifyInstance } from 'fastify'
import { Prisma } from "@prisma/client";
import { success } from "../../lib/response.js";
import { buildPagination, centsToYuan, createHttpError, toIsoString } from ".././admin-helpers.js";
import { paymentInclude, refundInclude, listPaymentsQuerySchema, buildPaymentsWhere, walletTransactionInclude, toRefundPayload, toWalletTransactionPayload, sendError } from './shared.js'

const paymentDetailInclude = {
  ...paymentInclude,
  proofs: {
    orderBy: [{ createdAt: 'desc' as const }, { id: 'desc' as const }]
  },
  refunds: {
    include: refundInclude,
    orderBy: [{ createdAt: 'desc' as const }, { id: 'desc' as const }]
  }
} satisfies Prisma.PaymentInclude

type PaymentWithRelations = Prisma.PaymentGetPayload<{
  include: typeof paymentInclude
}>

type PaymentDetailWithRelations = Prisma.PaymentGetPayload<{
  include: typeof paymentDetailInclude
}>

function toPaymentPayload(payment: PaymentWithRelations) {
  const latestProof = payment.proofs
    .slice()
    .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())[0]

  return {
    id: payment.id,
    paymentNo: payment.paymentNo,
    orderId: payment.orderId,
    orderNo: payment.orderNo,
    paymentMethod: payment.paymentMethod,
    status: payment.status,
    amount: centsToYuan(payment.amount),
    paidAt: toIsoString(payment.paidAt),
    paymentParams: payment.paymentParams ?? null,
    customer: {
      id: payment.order.account.id,
      nickname: payment.order.account.nickname,
      phone: payment.order.account.phone,
      userType: payment.order.account.userType
    },
    order: {
      id: payment.order.id,
      orderNo: payment.order.orderNo,
      status: payment.order.status,
      actualAmount: centsToYuan(payment.order.actualAmount),
      commissionFeeSnapshot: readRefundFeeItems(payment.order.commissionFeeSnapshot),
      createdAt: payment.order.createdAt.toISOString()
    },
    vehicle: {
      id: payment.order.vehicle.id,
      name: payment.order.vehicle.name,
      brand: payment.order.vehicle.brand,
      model: payment.order.vehicle.model
    },
    proofSummary: {
      count: payment.proofs.length,
      latestReviewStatus: latestProof?.reviewStatus ?? null,
      latestProofAt: toIsoString(latestProof?.createdAt ?? null)
    },
    createdAt: payment.createdAt.toISOString(),
    updatedAt: payment.updatedAt.toISOString()
  }
}

function toProofPayload(proof: PaymentDetailWithRelations['proofs'][number]) {
  return {
    id: proof.id,
    paymentId: proof.paymentId,
    orderNo: proof.orderNo,
    assetIds: Array.isArray(proof.assetIds) ? proof.assetIds : [],
    remark: proof.remark,
    reviewStatus: proof.reviewStatus,
    reviewRemark: proof.reviewRemark,
    reviewedAt: toIsoString(proof.reviewedAt),
    reviewedById: proof.reviewedById,
    createdAt: proof.createdAt.toISOString()
  }
}

export function registerFinanceGetV1FinancePaymentsRoute(app: FastifyInstance, mobile = false) {


  app.get('/v1/finance/payments', { preHandler: [app.authenticate] }, async (request) => {
    await requireFinanceAccess(app, request, mobile, 'finance.view')
    const query = listPaymentsQuerySchema.parse(request.query)
    const where = buildPaymentsWhere(query)
    const skip = (query.page - 1) * query.pageSize

    const [total, payments] = await Promise.all([
      app.prisma.payment.count({ where }),
      app.prisma.payment.findMany({
        where,
        include: paymentInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      payments: payments.map(toPaymentPayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })
}

export function registerFinanceGetV1FinancePaymentsByIdOrNoRoute(app: FastifyInstance, mobile = false) {


  app.get('/v1/finance/payments/:idOrNo', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      await requireFinanceAccess(app, request, mobile, 'finance.view')
      const { idOrNo } = request.params as { idOrNo: string }
      const payment = await app.prisma.payment.findFirst({
        where: {
          OR: [{ id: idOrNo }, { paymentNo: idOrNo }]
        },
        include: paymentDetailInclude
      })

      if (!payment) {
        throw createHttpError(404, '未找到订单支付单')
      }

      const refundIds = payment.refunds.map((refund) => refund.id)
      const walletTransactions = await app.prisma.walletTransaction.findMany({
        where: {
          accountId: payment.order.accountId,
          OR: [
            {
              relatedType: 'order',
              relatedId: payment.order.id
            },
            ...refundIds.map((refundId) => ({
              relatedType: 'payment_refund',
              relatedId: refundId
            }))
          ]
        },
        include: walletTransactionInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 50
      })

      return success({
        payment: toPaymentPayload(payment),
        order: {
          id: payment.order.id,
          orderNo: payment.order.orderNo,
          status: payment.order.status,
          actualAmount: centsToYuan(payment.order.actualAmount),
          createdAt: payment.order.createdAt.toISOString(),
          updatedAt: payment.order.updatedAt.toISOString()
        },
        customer: payment.order.account,
        vehicle: payment.order.vehicle,
        proofs: payment.proofs.map(toProofPayload),
        refunds: payment.refunds.map(toRefundPayload),
        walletTransactions: walletTransactions.map(toWalletTransactionPayload)
      })
    } catch (error) {
      return sendError(reply, error, 'load payment detail failed')
    }
  })
}

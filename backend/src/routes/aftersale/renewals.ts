import type { FastifyInstance } from "fastify";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { loadVehicleRentalQuote } from '../../services/vehicle-rental-pricing-service.js'
import { isSpecialOfferOrder } from '../../services/special-offer-settlement.js'
import { resolveRolePermissions } from '../../services/system-role-service.js'
import { success } from "../../lib/response.js";
import { buildPagination, centsToYuan, createHttpError, ensurePcAdminUser, getAdminDataScope } from '../admin-helpers.js'
import { createAdminAuditLog } from ".././admin-system.js";
import { type RenewalWithRelations, toCustomerSummary, toVehicleSummary, toStoreSummary, toOrderSummary, renewalInclude } from './shared.js'
import { getMobileAftersaleReadScope } from './mobile-scope.js'

const listRenewalsQuerySchema = z.object({
  status: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const reviewRenewalSchema = z.object({
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().max(200).optional()
})

export function toMobileRenewalPayload(renewal: Pick<RenewalWithRelations, 'id' | 'extensionNo' | 'requestedDays' | 'originalReturnTime' | 'newReturnTime' | 'dailyPrice' | 'totalAmount' | 'status'>) {
  return {
    id: renewal.id,
    extensionNo: renewal.extensionNo,
    requestedDays: renewal.requestedDays,
    originalReturnTime: renewal.originalReturnTime.toISOString(),
    newReturnTime: renewal.newReturnTime.toISOString(),
    dailyPrice: centsToYuan(renewal.dailyPrice),
    totalAmount: centsToYuan(renewal.totalAmount),
    status: renewal.status,
  }
}

function toRenewalPayload(renewal: RenewalWithRelations) {
  return {
    ...toMobileRenewalPayload(renewal),
    orderId: renewal.orderId,
    orderNo: renewal.order.orderNo,
    customer: toCustomerSummary(renewal.order),
    vehicle: toVehicleSummary(renewal.order),
    pickupStore: toStoreSummary(renewal.order.pickupStore),
    returnStore: toStoreSummary(renewal.order.returnStore),
    order: toOrderSummary(renewal.order),
    createdAt: renewal.createdAt.toISOString(),
    updatedAt: renewal.updatedAt.toISOString()
  }
}

async function findRenewalOrThrow(app: FastifyInstance, id: string, pickupStoreId?: string) {
  const renewal = await app.prisma.orderExtensionRequest.findFirst({
    where: { id, ...(pickupStoreId ? { order: { pickupStoreId } } : {}) },
    include: renewalInclude
  })

  if (!renewal) {
    throw createHttpError(404, '未找到续租申请')
  }

  return renewal
}

export function registerAftersaleGetV1OrdersRenewalsRoute(app: FastifyInstance, mobile = false) {

  app.get('/v1/orders/renewals', { preHandler: [app.authenticate] }, async (request) => {
    const mobileStore = mobile ? await getMobileAftersaleReadScope(app, request) : null
    if (!mobile) ensurePcAdminUser(request)
    const scope = mobile ? null : await getAdminDataScope(app, request)
    const query = listRenewalsQuerySchema.parse(request.query)
    const where: Prisma.OrderExtensionRequestWhereInput = {
      status: query.status || undefined,
      ...(mobileStore ? { order: { pickupStore: mobileStore } } : {}),
      ...(scope?.type === 'store' ? { order: { pickupStoreId: scope.storeId ?? '__none__' } } : {})
    }
    const skip = (query.page - 1) * query.pageSize

    const [total, renewals] = await Promise.all([
      app.prisma.orderExtensionRequest.count({ where }),
      app.prisma.orderExtensionRequest.findMany({
        where,
        include: renewalInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      renewals: renewals.map(renewal => mobile ? {
        ...toMobileRenewalPayload(renewal), orderId: renewal.orderId, orderNo: renewal.order.orderNo
      } : toRenewalPayload(renewal)),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })
}

export function registerAftersalePostV1OrdersRenewalsByIdReviewRoute(app: FastifyInstance, mobile = false) {


  app.post('/v1/orders/renewals/:id/review', { preHandler: [app.authenticate] }, async (request) => {
    let pickupStoreId: string | undefined
    if (mobile) {
      const actor = await app.prisma.account.findFirst({
        where: { id: request.user.sub, userType: 'mobile_admin', status: 'active' },
        select: { adminStoreId: true, roles: true }
      })
      if (!actor?.adminStoreId || !(await resolveRolePermissions(app.prisma, actor.roles)).includes('orders.aftersale.renewals.review')) {
        throw createHttpError(403, '当前账号没有续租审核权限')
      }
      pickupStoreId = actor.adminStoreId
    } else {
      ensurePcAdminUser(request)
      const scope = await getAdminDataScope(app, request)
      if (scope.type === 'store') pickupStoreId = scope.storeId ?? '__none__'
    }
    const { id } = request.params as { id: string }
    const body = reviewRenewalSchema.parse(request.body)
    const renewal = await findRenewalOrThrow(app, id, pickupStoreId)
    const nextStatus = body.action === 'approve' ? 'pending_payment' : 'rejected'

    if (!['pending', 'submitted'].includes(renewal.status)) {
      throw createHttpError(409, '续租申请已审核，请刷新后查看')
    }

    const updated = await app.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${renewal.orderId} FOR UPDATE`
      await tx.$queryRaw`SELECT id FROM \`OrderExtensionRequest\` WHERE id = ${id} FOR UPDATE`
      const currentRenewal = await tx.orderExtensionRequest.findUniqueOrThrow({ where: { id }, select: { status: true } })
      if (!['pending', 'submitted'].includes(currentRenewal.status)) {
        throw createHttpError(409, '续租申请已审核，请刷新后查看')
      }
      const currentOrder = await tx.order.findUnique({ where: { id: renewal.orderId }, select: { id: true, status: true, vehicleId: true, returnTime: true, orderNo: true, pricingSnapshot: true, commissionFeeSnapshot: true, pickupStoreId: true } })
      if (pickupStoreId && currentOrder?.pickupStoreId !== pickupStoreId) throw createHttpError(404, '未找到续租申请')
      if (!currentOrder || !['ready', 'in_use'].includes(currentOrder.status) || currentOrder.returnTime.getTime() !== renewal.originalReturnTime.getTime()) {
        throw createHttpError(409, '订单状态或还车时间已变化，请重新核对续租申请')
      }
      if (body.action === 'approve' && isSpecialOfferOrder(currentOrder)) throw createHttpError(409, '特惠租车订单不支持续租')
      const overlapping = await tx.order.findFirst({
        where: {
          vehicleId: currentOrder.vehicleId,
          id: { not: renewal.orderId },
          status: { notIn: ['cancelled', 'refunded', 'completed'] },
          pickupTime: { lt: renewal.newReturnTime },
          returnTime: { gt: renewal.originalReturnTime }
        },
        select: { id: true }
      })
      if (body.action === 'approve' && overlapping) throw createHttpError(409, '续租区间与后续订单冲突，无法确认')
      const quote = body.action === 'approve' ? await loadVehicleRentalQuote(tx, {
        vehicleId: currentOrder.vehicleId,
        pickupTime: renewal.originalReturnTime,
        returnTime: renewal.newReturnTime
      }) : null
      const updatedRenewal = await tx.orderExtensionRequest.update({
        where: { id },
        data: {
          status: nextStatus,
          ...(quote ? {
            pricingSnapshot: { ...quote },
            dailyPrice: Math.round(quote.rentalFeeCents / renewal.requestedDays),
            totalAmount: quote.rentalFeeCents
          } : {})
        },
        include: renewalInclude
      })

      await tx.orderStatusLog.create({
        data: {
          orderId: renewal.orderId,
          status: currentOrder.status,
          message:
            body.action === 'approve'
              ? `续租申请 ${renewal.extensionNo} 已确认，等待用户在30分钟内支付${body.remark ? `：${body.remark}` : ''}`
              : `续租申请 ${renewal.extensionNo} 已驳回${body.remark ? `：${body.remark}` : ''}`
        }
      })

      return updatedRenewal
    })

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.renewal.review',
      actorId: request.user.sub,
      targetType: 'order_extension_request',
      targetId: id,
      reason: body.remark,
      before: {
        status: renewal.status,
        orderReturnTime: renewal.order.returnTime.toISOString()
      } as Prisma.InputJsonValue,
      after: {
        status: updated.status,
        orderReturnTime: renewal.order.returnTime.toISOString()
      } as Prisma.InputJsonValue,
      metadata: {
        action: body.action,
        extensionNo: renewal.extensionNo,
        orderId: renewal.orderId,
        orderNo: renewal.order.orderNo
      } as Prisma.InputJsonValue
    })

    return success({
      ...(mobile ? toMobileRenewalPayload(updated) : toRenewalPayload(updated)),
      action: body.action,
      remark: body.remark ?? null
    })
  })
}

import { enterprisePhoneRequired, hasMainlandMobile, mainlandMobilePattern } from '../../lib/business-phone.js'
import { createBusinessHttpError } from '../../lib/http-error.js'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import {
  generateEnterpriseBookingRequestNo,
  toEnterpriseBookingRequestPayload,
  yuanToCents
} from '../../services/enterprise-booking-service.js'
import { createWalletTransaction, getWalletAvailability } from '../../services/wallet-service.js'
import { consumeWalletFunds } from '../../services/wallet-funding-service.js'
import { verifyPaymentPassword } from '../../services/payment-password-service.js'

const createEnterpriseBookingSchema = z.object({
  companyName: z.string().trim().min(2).max(120),
  contactName: z.string().trim().min(1).max(60),
  contactPhone: z.string().trim().regex(mainlandMobilePattern, '请输入正确的联系人手机号'),
  contactEmail: z.string().trim().email().max(120).optional(),
  businessScenario: z.enum(['enterprise_rental', 'team_building', 'event_support', 'long_term_contract']),
  vehicleCount: z.coerce.number().int().min(1).max(200),
  attendeeCount: z.coerce.number().int().min(1).max(2000),
  startTime: z.string().trim().min(1),
  endTime: z.string().trim().min(1),
  pickupCity: z.string().trim().max(60).optional(),
  pickupStoreId: z.string().trim().max(80).optional(),
  returnStoreId: z.string().trim().max(80).optional(),
  itinerary: z.string().trim().max(1000).optional(),
  budgetAmount: z.coerce.number().positive().optional(),
  contractRequired: z.boolean().optional(),
  invoiceRequired: z.boolean().optional(),
  creditRequired: z.boolean().optional(),
  settlementMethod: z.enum(['offline_bank_transfer', 'platform_balance', 'monthly_settlement']).optional()
})

const listMyEnterpriseBookingSchema = z.object({
  status: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

function parseDateTime(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function normalizeOptionalString(value?: string) {
  const normalized = value?.trim() ?? ''
  return normalized || undefined
}

async function ensureStoreExists(app: FastifyInstance, storeId?: string) {
  if (!storeId) {
    return
  }
  const store = await app.prisma.store.findUnique({ where: { id: storeId }, select: { id: true } })
  if (!store) {
    throw createBusinessHttpError(404, '门店不存在')
  }
}

export async function registerEnterpriseBookingRoutes(app: FastifyInstance) {
  app.get('/v1/enterprise-bookings', { preHandler: [app.authenticate] }, async (request) => {
    const query = listMyEnterpriseBookingSchema.parse(request.query)
    const skip = (query.page - 1) * query.pageSize
    const where = {
      accountId: request.user.sub,
      ...(query.status && query.status !== 'all' ? { status: query.status } : {})
    }

    const [total, requests] = await Promise.all([
      app.prisma.enterpriseBookingRequest.count({ where }),
      app.prisma.enterpriseBookingRequest.findMany({
        where,
        include: {
          pickupStore: { select: { id: true, name: true, cityId: true } },
          returnStore: { select: { id: true, name: true, cityId: true } }
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.pageSize
      })
    ])

    return success({
      requests: requests.map(toEnterpriseBookingRequestPayload),
      pagination: {
        current: query.page,
        pageSize: query.pageSize,
        total,
        pages: total === 0 ? 0 : Math.ceil(total / query.pageSize)
      }
    })
  })

  app.post('/v1/enterprise-bookings', { preHandler: [app.authenticate] }, async (request, reply) => {
    const account = await app.prisma.account.findUnique({ where: { id: request.user.sub }, select: { phone: true } })
    if (!hasMainlandMobile(account?.phone)) {
      return reply.status(400).send({ code: 400, message: enterprisePhoneRequired, data: null })
    }
    const body = createEnterpriseBookingSchema.parse(request.body)

    const startTime = parseDateTime(body.startTime)
    const endTime = parseDateTime(body.endTime)
    if (!startTime || !endTime || endTime.getTime() <= startTime.getTime()) {
      return reply.status(400).send({ code: 400, message: '用车时间范围无效', data: null })
    }

    const pickupStoreId = normalizeOptionalString(body.pickupStoreId)
    const returnStoreId = normalizeOptionalString(body.returnStoreId)
    await ensureStoreExists(app, pickupStoreId)
    await ensureStoreExists(app, returnStoreId)

    const requestRecord = await app.prisma.enterpriseBookingRequest.create({
      data: {
        requestNo: generateEnterpriseBookingRequestNo(),
        accountId: request.user.sub,
        companyName: body.companyName,
        contactName: body.contactName,
        contactPhone: body.contactPhone,
        contactEmail: normalizeOptionalString(body.contactEmail),
        businessScenario: body.businessScenario,
        vehicleCount: body.vehicleCount,
        attendeeCount: body.attendeeCount,
        startTime,
        endTime,
        pickupCity: normalizeOptionalString(body.pickupCity),
        pickupStoreId,
        returnStoreId,
        itinerary: normalizeOptionalString(body.itinerary),
        budgetAmount: typeof body.budgetAmount === 'number' ? yuanToCents(body.budgetAmount) : null,
        contractRequired: body.contractRequired ?? true,
        invoiceRequired: body.invoiceRequired ?? true,
        creditRequired: body.creditRequired ?? false,
        creditStatus: body.creditRequired ? 'pending' : 'not_required',
        settlementMethod: body.settlementMethod ?? 'offline_bank_transfer',
        metadata: { source: 'miniprogram' }
      },
      include: {
        pickupStore: { select: { id: true, name: true, cityId: true } },
        returnStore: { select: { id: true, name: true, cityId: true } }
      }
    })

    return success(toEnterpriseBookingRequestPayload(requestRecord))
  })

  app.post('/v1/enterprise-master-orders/:id/pay-wallet', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const body = z.object({ paymentPassword: z.string() }).strict().parse(request.body)
    await verifyPaymentPassword(app.prisma, request.user.sub, body.paymentPassword)
    const result = await app.prisma.$transaction(async tx => {
      const master = await tx.enterpriseMasterOrder.findUnique({ where: { id } })
      if (!master || master.accountId !== request.user.sub) throw createBusinessHttpError(404, '企业主订单不存在')
      if (!['quoted', 'pending_payment'].includes(master.status) || master.actualAmount <= 0) throw createBusinessHttpError(409, '企业主订单当前不可支付')
      const availability = await getWalletAvailability(tx, master.accountId)
      if (!availability || availability.availableBalance < master.actualAmount) throw createBusinessHttpError(409, '余额不足')
      const updated = await tx.enterpriseMasterOrder.update({ where: { id }, data: { status: 'paid', paymentStatus: 'paid', paidAmount: master.actualAmount } })
      const consumed = await consumeWalletFunds(tx, { accountId: master.accountId, amount: master.actualAmount, relatedType: 'enterprise_master_order', relatedId: master.id, description: `企业主订单 ${master.masterOrderNo} 余额支付` })
      await createWalletTransaction(tx, { accountId: master.accountId, type: 'EXPENSE', source: 'ORDER_PAYMENT', status: 'success', amount: master.actualAmount, balanceAfter: consumed.balanceAfter, description: `企业主订单 ${master.masterOrderNo} 余额支付`, relatedType: 'enterprise_master_order', relatedId: master.id })
      return updated
    })
    return success({ masterOrderNo: result.masterOrderNo, status: result.status, amount: result.paidAmount / 100 })
  })

  app.get('/v1/enterprise-master-orders/:id', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const master = await app.prisma.enterpriseMasterOrder.findUnique({ where: { id }, include: { subOrders: { orderBy: { subOrderNo: 'asc' } }, invoices: { orderBy: { createdAt: 'desc' }, take: 1 }, guaranteeLedgers: { orderBy: { createdAt: 'asc' } } } })
    if (!master || master.accountId !== request.user.sub) throw createBusinessHttpError(404, '企业主订单不存在')
    return success(master)
  })
}

import { createBusinessHttpError } from '../../lib/http-error.js'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import { evaluateAccountOrderCreationRisk } from '../../services/account-risk-service.js'
import {
  generateEnterpriseBookingRequestNo,
  toEnterpriseBookingRequestPayload,
  yuanToCents
} from '../../services/enterprise-booking-service.js'
import { createWalletTransaction, getWalletAvailability } from '../../services/wallet-service.js'

const createEnterpriseBookingSchema = z.object({
  companyName: z.string().trim().min(2).max(120),
  contactName: z.string().trim().min(1).max(60),
  contactPhone: z.string().trim().regex(/^1[3-9]\d{9}$/),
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
    const body = createEnterpriseBookingSchema.parse(request.body)
    const riskGate = await evaluateAccountOrderCreationRisk(app.prisma, request.user.sub)
    if (!riskGate.allowed) {
      return reply.status(riskGate.statusCode).send({ code: riskGate.statusCode, message: riskGate.message, data: null })
    }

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
        metadata: {
          source: 'miniprogram',
          riskLevel: riskGate.riskLevel,
          riskTags: riskGate.riskTags
        }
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
    const result = await app.prisma.$transaction(async tx => {
      const master = await tx.enterpriseMasterOrder.findUnique({ where: { id } })
      if (!master || master.accountId !== request.user.sub) throw createBusinessHttpError(404, '企业主订单不存在')
      if (!['quoted', 'pending_payment'].includes(master.status) || master.actualAmount <= 0) throw createBusinessHttpError(409, '企业主订单当前不可支付')
      const availability = await getWalletAvailability(tx, master.accountId)
      if (!availability || availability.availableBalance < master.actualAmount) throw createBusinessHttpError(409, '余额不足')
      const updated = await tx.enterpriseMasterOrder.update({ where: { id }, data: { status: 'paid', paymentStatus: 'paid', paidAmount: master.actualAmount } })
      await tx.account.update({ where: { id: master.accountId }, data: { balance: { decrement: master.actualAmount } } })
      await createWalletTransaction(tx, { accountId: master.accountId, type: 'EXPENSE', source: 'ORDER_PAYMENT', status: 'success', amount: master.actualAmount, balanceAfter: availability.balance - master.actualAmount, description: `企业主订单 ${master.masterOrderNo} 余额支付`, relatedType: 'enterprise_master_order', relatedId: master.id })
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

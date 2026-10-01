import { createOnlinePayment, clientPaymentParams, lockPaymentBusiness, refreshOnlinePayment } from '../../services/online-payment-service.js'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import { evaluateAccountOrderCreationRisk } from '../../services/account-risk-service.js'
import {
  createCampsiteBooking,
  generateCampsitePaymentNo,
  toCampsiteBookingPayload,
  toCampsiteDetailPayload,
  toCampsiteListItemPayload
} from '../../services/campsite-service.js'
import { applyWalletCampsiteBookingPayment, centsToYuan, yuanToCents } from '../../services/wallet-service.js'
import { settleOrderCommission } from '../../services/commission-settlement-service.js'
import { createProductSupplierSettlements } from '../../services/supplier-cost-settlement-service.js'

const listCampsitesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
  distance: z.string().trim().optional(),
  price: z.string().trim().optional(),
  type: z.string().trim().optional(),
  keyword: z.string().trim().optional(),
  latitude: z.coerce.number().optional(),
  longitude: z.coerce.number().optional()
})

const createBookingSchema = z.object({
  campsiteId: z.string().trim().min(1),
  siteTypeId: z.string().trim().min(1),
  checkInDate: z.string().trim().min(1),
  checkOutDate: z.string().trim().min(1),
  guests: z.coerce.number().int().min(1).max(20),
  contactName: z.string().trim().min(1).max(30),
  contactPhone: z.string().trim().regex(/^1[3-9]\d{9}$/),
  remark: z.string().trim().max(200).optional(),
  couponId: z.string().trim().optional(),
  channelCode: z.string().trim().max(80).optional(),
  contactId: z.string().trim().optional(),
  insurancePlanId: z.string().trim().optional(),
  insurancePlanName: z.string().trim().max(30).optional(),
  additionalServices: z
    .array(
      z.object({
        id: z.string().trim().min(1),
        name: z.string().trim().min(1),
        quantity: z.coerce.number().int().min(1).max(20),
        perPerson: z.boolean().optional(),
        price: z.coerce.number().min(0).optional()
      })
    )
    .max(10)
    .optional()
})

const cancelBookingSchema = z.object({
  reason: z.string().trim().min(1).optional()
})

const createPaymentSchema = z.object({
  authCode: z.string().trim().min(1).max(512).optional(),
  paymentMethod: z.string().trim().min(1),
  amount: z.coerce.number().positive()
})

function isAdminUser(request: { user: { userType: string } }) {
  return request.user.userType === 'pc_admin' || request.user.userType === 'mobile_admin'
}

function normalizePaymentMethod(method: string) {
  const normalized = method.trim().toLowerCase()

  switch (normalized) {
    case 'wechat':
    case 'wxpay':
      return 'wechat'
    case 'alipay':
      return 'alipay'
    case 'balance':
    case 'wallet':
      return 'balance'
    default:
      return undefined
  }
}

function matchRange(value: number, rangeValue?: string) {
  if (!rangeValue) {
    return true
  }

  const [minRaw, maxRaw] = rangeValue.split('-')
  const min = minRaw ? Number(minRaw) : undefined
  const max = maxRaw ? Number(maxRaw) : undefined

  if (typeof min === 'number' && !Number.isNaN(min) && value < min) {
    return false
  }

  if (typeof max === 'number' && !Number.isNaN(max) && maxRaw !== '' && value > max) {
    return false
  }

  return true
}

async function findAccessibleBooking(
  app: FastifyInstance,
  request: { user: { sub: string; userType: string } },
  orderNo: string
) {
  const booking = await app.prisma.campsiteBooking.findUnique({
    where: { orderNo },
    include: {
      campsite: true,
      siteType: true,
      payments: {
        orderBy: {
          createdAt: 'desc'
        }
      }
    }
  })

  if (!booking) {
    return {
      ok: false as const,
      statusCode: 404,
      message: '营地预订不存在'
    }
  }

  if (!isAdminUser(request) && booking.accountId !== request.user.sub) {
    return {
      ok: false as const,
      statusCode: 404,
      message: '营地预订不存在'
    }
  }

  return {
    ok: true as const,
    booking
  }
}

export async function registerCampsiteRoutes(app: FastifyInstance) {
  app.get('/v1/campsites', async (request) => {
    const query = listCampsitesQuerySchema.parse(request.query)
    const where = {
      status: 'active',
      ...(query.type ? { type: query.type } : {}),
      ...(query.keyword
        ? {
            OR: [
              {
                name: {
                  contains: query.keyword
                }
              },
              {
                address: {
                  contains: query.keyword
                }
              }
            ]
          }
        : {})
    }

    const campsites = await app.prisma.campsite.findMany({
      where,
      include: {
        siteTypes: {
          where: {
            status: 'active'
          }
        }
      },
      orderBy: [{ isHot: 'desc' }, { minPrice: 'asc' }, { createdAt: 'desc' }]
    })

    const filtered = campsites
      .map(toCampsiteListItemPayload)
      .filter((item) => matchRange(item.price, query.price))
      .filter((item) => matchRange(item.distance, query.distance))

    const skip = (query.page - 1) * query.pageSize
    const list = filtered.slice(skip, skip + query.pageSize)

    return success({
      list,
      total: filtered.length,
      page: query.page,
      pageSize: query.pageSize,
      hasMore: skip + list.length < filtered.length
    })
  })

  app.get('/v1/campsites/:id', async (request, reply) => {
    const { id } = request.params as { id: string }
    const campsite = await app.prisma.campsite.findFirst({
      where: {
        id,
        status: 'active'
      },
      include: {
        siteTypes: {
          where: {
            status: 'active'
          },
          orderBy: {
            sort: 'asc'
          }
        }
      }
    })

    if (!campsite) {
      return reply.status(404).send({
        code: 404,
        message: '营地不存在',
        data: null
      })
    }

    return success(toCampsiteDetailPayload(campsite))
  })

  app.post('/v1/campsites/bookings', { preHandler: [app.authenticate], config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (request, reply) => {
    try {
      const body = createBookingSchema.parse(request.body)
      const riskGate = await evaluateAccountOrderCreationRisk(app.prisma, request.user.sub)
      if (!riskGate.allowed) {
        return reply.status(riskGate.statusCode).send({
          code: riskGate.statusCode,
          message: riskGate.message,
          data: null
        })
      }

      const booking = await app.prisma.$transaction((tx) =>
        createCampsiteBooking(tx, {
          accountId: request.user.sub,
          campsiteId: body.campsiteId,
          siteTypeId: body.siteTypeId,
          checkInDate: body.checkInDate,
          checkOutDate: body.checkOutDate,
          guests: body.guests,
          contactName: body.contactName,
          contactPhone: body.contactPhone,
          remark: body.remark,
          couponId: body.couponId,
          channelCode: body.channelCode,
          contactId: body.contactId,
          insurancePlanId: body.insurancePlanId,
          insurancePlanName: body.insurancePlanName,
          additionalServices: body.additionalServices
        })
      )

      return success({
        orderId: booking.id,
        orderNo: booking.orderNo,
        status: booking.status,
        totalPrice: centsToYuan(booking.actualAmount),
        paymentDeadline: booking.paymentDeadline.toISOString()
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : '营地预订创建失败'
      const statusCode = ['用户不存在', '营地不存在', '营位类型不存在'].includes(message)
        ? 404
        : message === '当前日期范围内可预订营位不足'
          ? 409
          : 400

      return reply.status(statusCode).send({
        code: statusCode,
        message,
        data: null
      })
    }
  })

  app.get('/v1/campsites/bookings/:orderNo', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { orderNo } = request.params as { orderNo: string }
    const result = await findAccessibleBooking(app, request, orderNo)

    if (!result.ok) {
      return reply.status(result.statusCode).send({
        code: result.statusCode,
        message: result.message,
        data: null
      })
    }

    return success(toCampsiteBookingPayload(result.booking))
  })

  app.post('/v1/campsites/bookings/:orderNo/cancel', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { orderNo } = request.params as { orderNo: string }
    const body = cancelBookingSchema.parse(request.body)
    const result = await findAccessibleBooking(app, request, orderNo)

    if (!result.ok) {
      return reply.status(result.statusCode).send({
        code: result.statusCode,
        message: result.message,
        data: null
      })
    }

    if (result.booking.status !== 'pending_payment') {
      return reply.status(409).send({
        code: 409,
        message: '当前营地预订状态不可取消',
        data: null
      })
    }

    await app.prisma.campsiteBooking.update({
      where: { id: result.booking.id },
      data: {
        status: 'cancelled',
        cancelledAt: new Date(),
        remark: body.reason ? `${result.booking.remark ?? ''}\n${body.reason}`.trim() : result.booking.remark
      }
    })

    return success({
      success: true,
      orderNo: result.booking.orderNo,
      status: 'cancelled'
    })
  })

  app.post('/v1/campsites/bookings/:orderNo/payments', { preHandler: [app.authenticate], config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (request, reply) => {
    const { orderNo } = request.params as { orderNo: string }
    const body = createPaymentSchema.parse(request.body)
    const paymentMethod = normalizePaymentMethod(body.paymentMethod)

    if (!paymentMethod) {
      return reply.status(400).send({
        code: 400,
        message: '支付方式无效',
        data: null
      })
    }

    const result = await findAccessibleBooking(app, request, orderNo)
    if (!result.ok) {
      return reply.status(result.statusCode).send({
        code: result.statusCode,
        message: result.message,
        data: null
      })
    }

    if (result.booking.status !== 'pending_payment') {
      return reply.status(409).send({
        code: 409,
        message: '当前营地预订状态不可发起支付',
        data: null
      })
    }

    const amountCents = yuanToCents(body.amount)
    if (amountCents !== result.booking.actualAmount) {
      return reply.status(400).send({
        code: 400,
        message: '支付金额必须与营地预订应付金额一致',
        data: null
      })
    }

    if (paymentMethod === 'balance') {
      try {
        const payment = await app.prisma.$transaction(async (tx) => {
          await lockPaymentBusiness(tx, 'campsite', result.booking.id, true)
          const activePayment = await tx.campsiteBookingPayment.findFirst({ where: { bookingId: result.booking.id, status: { in: ['pending', 'success'] } } })
          if (activePayment) throw new Error('已有支付单处理中，请先确认原支付结果')

          await applyWalletCampsiteBookingPayment(tx, {
            accountId: result.booking.accountId,
            bookingId: result.booking.id,
            orderNo: result.booking.orderNo,
            amount: result.booking.actualAmount
          })

          const createdPayment = await tx.campsiteBookingPayment.create({
            data: {
              paymentNo: generateCampsitePaymentNo(),
              bookingId: result.booking.id,
              orderNo: result.booking.orderNo,
              paymentMethod: 'balance',
              amount: result.booking.actualAmount,
              status: 'success',
              paidAt: new Date()
            }
          })

          await tx.campsiteBooking.update({
            where: { id: result.booking.id },
            data: {
              status: 'paid'
            }
          })

          await settleOrderCommission(tx, result.booking, createdPayment.paidAt ?? new Date())
          await createProductSupplierSettlements(tx, {
            resourceType: 'campsite',
            resourceId: result.booking.campsiteId,
            sourceType: 'campsite',
            sourceId: result.booking.id,
            sourceNo: result.booking.orderNo,
            createdById: result.booking.accountId,
            supplierCostSnapshot: result.booking.supplierCostSnapshot
          })

          return createdPayment
        })

        return success({
          paymentNo: payment.paymentNo,
          orderNo: payment.orderNo,
          status: payment.status,
          paymentMethod: payment.paymentMethod,
          amount: centsToYuan(payment.amount),
          paidAt: payment.paidAt?.toISOString() ?? null
        })
      } catch (error) {
        const message = error instanceof Error ? error.message : '营地预订支付失败'
        const statusCode = message === '钱包余额不足' ? 400 : message.includes('支付') ? 409 : 404
        return reply.status(statusCode).send({
          code: statusCode,
          message,
          data: null
        })
      }
    }

    const updatedPayment = await createOnlinePayment({ business: 'campsite', businessId: result.booking.id,
      accountId: request.user.sub, provider: paymentMethod, authCode: body.authCode })
    const paymentParams = clientPaymentParams(updatedPayment.paymentParams)

    return success({
      paymentNo: updatedPayment.paymentNo,
      orderNo: updatedPayment.orderNo,
      status: updatedPayment.status,
      paymentMethod: updatedPayment.paymentMethod,
      amount: centsToYuan(updatedPayment.amount),
      paymentParams
    })
  })

  app.get('/v1/campsites/payments/:paymentNo/status', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { paymentNo } = request.params as { paymentNo: string }
    const payment = await app.prisma.campsiteBookingPayment.findUnique({
      where: { paymentNo },
      include: {
        booking: true
      }
    })

    if (!payment) {
      return reply.status(404).send({
        code: 404,
        message: '营地支付单不存在',
        data: null
      })
    }

    if (!isAdminUser(request) && payment.booking.accountId !== request.user.sub) {
      return reply.status(404).send({
        code: 404,
        message: '营地支付单不存在',
        data: null
      })
    }

    await refreshOnlinePayment(payment)
    Object.assign(payment, await app.prisma.campsiteBookingPayment.findUniqueOrThrow({ where: { id: payment.id } }))

    return success({
      paymentNo: payment.paymentNo,
      orderNo: payment.orderNo,
      status: payment.status,
      paymentMethod: payment.paymentMethod,
      amount: centsToYuan(payment.amount),
      paidAt: payment.paidAt?.toISOString() ?? null,
      paymentParams: clientPaymentParams(payment.paymentParams) ?? null
    })
  })
}

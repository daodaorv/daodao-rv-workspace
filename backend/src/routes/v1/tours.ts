import { createOnlinePayment, clientPaymentParams, lockPaymentBusiness, refreshOnlinePayment } from '../../services/online-payment-service.js'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import { evaluateAccountOrderCreationRisk } from '../../services/account-risk-service.js'
import {
  calculateTourBookingAmounts,
  createTourBooking,
  generateTourPaymentNo,
  toTourBookingPayload,
  toTourDetailPayload,
  toTourListItemPayload,
  resolveCatalogServiceItems
} from '../../services/tour-service.js'
import { applyWalletTourBookingPayment, centsToYuan, yuanToCents } from '../../services/wallet-service.js'
import { settleOrderCommission } from '../../services/commission-settlement-service.js'
import { createProductSupplierSettlements } from '../../services/supplier-cost-settlement-service.js'

const listToursQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
  duration: z.string().trim().optional(),
  price: z.string().trim().optional(),
  status: z.string().trim().optional(),
  keyword: z.string().trim().optional()
})

const limitQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(20).default(10)
})

const calculatePriceSchema = z.object({
  tourId: z.string().trim().min(1),
  batchId: z.string().trim().min(1),
  adults: z.coerce.number().int().min(1).max(20),
  children: z.coerce.number().int().min(0).max(20),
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

const checkAvailabilitySchema = z.object({
  tourId: z.string().trim().min(1),
  batchId: z.string().trim().min(1),
  people: z.coerce.number().int().min(1).max(20)
})

const createBookingSchema = z.object({
  tourId: z.string().trim().min(1),
  batchId: z.string().trim().min(1),
  adults: z.coerce.number().int().min(1).max(20),
  children: z.coerce.number().int().min(0).max(20),
  contactName: z.string().trim().min(1).max(30),
  contactPhone: z.string().trim().regex(/^1[3-9]\d{9}$/),
  idCard: z.string().trim().min(15).max(18),
  emergencyContact: z.string().trim().min(1).max(30),
  emergencyPhone: z.string().trim().regex(/^1[3-9]\d{9}$/),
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

async function findActiveTourWithBatches(app: FastifyInstance, id: string) {
  return app.prisma.tour.findFirst({
    where: {
      id,
      status: 'active'
    },
    include: {
      batches: {
        where: {
          status: {
            not: 'cancelled'
          }
        },
        orderBy: {
          departureDate: 'asc'
        }
      },
      feeItems: {
        where: { status: 'active' },
        orderBy: { createdAt: 'asc' }
      }
    }
  })
}

async function findAccessibleBooking(
  app: FastifyInstance,
  request: { user: { sub: string; userType: string } },
  orderNo: string
) {
  const booking = await app.prisma.tourBooking.findUnique({
    where: { orderNo },
    include: {
      tour: true,
      batch: true,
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
      message: '旅游报名不存在'
    }
  }

  if (!isAdminUser(request) && booking.accountId !== request.user.sub) {
    return {
      ok: false as const,
      statusCode: 404,
      message: '旅游报名不存在'
    }
  }

  return {
    ok: true as const,
    booking
  }
}

export async function registerTourRoutes(app: FastifyInstance) {
  app.get('/v1/tours', async (request) => {
    const query = listToursQuerySchema.parse(request.query)
    const tours = await app.prisma.tour.findMany({
      where: {
        status: 'active',
        ...(query.keyword
          ? {
              OR: [
                {
                  title: {
                    contains: query.keyword
                  }
                },
                {
                  destination: {
                    contains: query.keyword
                  }
                }
              ]
            }
          : {})
      },
      include: {
        batches: {
          where: {
            status: {
              not: 'cancelled'
            }
          },
          orderBy: {
            departureDate: 'asc'
          }
        }
      },
      orderBy: [{ isHot: 'desc' }, { sort: 'asc' }, { createdAt: 'desc' }]
    })

    const filtered = tours
      .filter((tour) => Array.isArray(tour.batches) && tour.batches.length > 0)
      .map(toTourListItemPayload)
      .filter((item) => matchRange(item.days, query.duration))
      .filter((item) => matchRange(item.price, query.price))
      .filter((item) => (query.status ? item.status === query.status : true))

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

  app.get('/v1/tours/hot', async (request) => {
    const query = limitQuerySchema.parse(request.query)
    const tours = await app.prisma.tour.findMany({
      where: {
        status: 'active',
        isHot: true
      },
      include: {
        batches: {
          where: {
            status: {
              not: 'cancelled'
            }
          },
          orderBy: {
            departureDate: 'asc'
          }
        }
      },
      orderBy: [{ sort: 'asc' }, { createdAt: 'desc' }],
      take: query.limit
    })

    return success(tours.filter((tour) => tour.batches.length > 0).map(toTourListItemPayload))
  })

  app.get('/v1/tours/recommended', async (request) => {
    const query = limitQuerySchema.parse(request.query)
    const tours = await app.prisma.tour.findMany({
      where: {
        status: 'active'
      },
      include: {
        batches: {
          where: {
            status: {
              not: 'cancelled'
            }
          },
          orderBy: {
            departureDate: 'asc'
          }
        }
      },
      orderBy: [{ isHot: 'desc' }, { sort: 'asc' }, { createdAt: 'desc' }],
      take: query.limit
    })

    return success(tours.filter((tour) => tour.batches.length > 0).map(toTourListItemPayload))
  })

  app.get('/v1/tours/:id/batches', async (request, reply) => {
    const { id } = request.params as { id: string }
    const tour = await findActiveTourWithBatches(app, id)

    if (!tour) {
      return reply.status(404).send({
        code: 404,
        message: '旅游线路不存在',
        data: null
      })
    }

    return success(tour.batches.map((batch) => ({
      id: batch.id,
      departureDate: batch.departureDate.toISOString().slice(0, 10),
      status: batch.status,
      currentPeople: batch.currentPeople,
      maxPeople: batch.maxPeople
    })))
  })

  app.get('/v1/tours/:id', async (request, reply) => {
    const { id } = request.params as { id: string }
    const tour = await findActiveTourWithBatches(app, id)

    if (!tour) {
      return reply.status(404).send({
        code: 404,
        message: '旅游线路不存在',
        data: null
      })
    }

    return success(toTourDetailPayload(tour))
  })

  app.post('/v1/tours/calculate-price', async (request, reply) => {
    const body = calculatePriceSchema.parse(request.body)
    const batch = await app.prisma.tourBatch.findFirst({
      where: {
        id: body.batchId,
        tourId: body.tourId,
        status: {
          not: 'cancelled'
        }
      },
      include: {
        tour: { include: { feeItems: true } }
      }
    })

    if (!batch || batch.tour.status !== 'active') {
      return reply.status(404).send({
        code: 404,
        message: '旅游批次不存在',
        data: null
      })
    }

    const pricedServices = resolveCatalogServiceItems(body.additionalServices ?? [], batch.tour.feeItems)
    const amounts = calculateTourBookingAmounts({
      pricePerPerson: batch.tour.pricePerPerson,
      childPrice: batch.tour.childPrice,
      adults: body.adults,
      children: body.children,
      insurancePlanId: body.insurancePlanId ?? 'basic',
      additionalServices: pricedServices,
      feeItems: batch.tour.feeItems
    })
    const insurancePlanName = batch.tour.feeItems.find(item => item.code === body.insurancePlanId && item.feeType === 'insurance_fee')?.name ?? body.insurancePlanName ?? '保险费'

    return success({
      adultFee: centsToYuan(amounts.adultFee),
      childFee: centsToYuan(amounts.childFee),
      insuranceFee: centsToYuan(amounts.insuranceFee),
      servicesFee: centsToYuan(amounts.servicesFee),
      totalPrice: centsToYuan(amounts.totalAmount),
      breakdown: [
        {
          name: '成人费用',
          amount: centsToYuan(amounts.adultFee),
          description: `¥${centsToYuan(batch.tour.pricePerPerson)} x ${body.adults}人`
        },
        {
          name: '儿童费用',
          amount: centsToYuan(amounts.childFee),
          description: `¥${centsToYuan(batch.tour.childPrice)} x ${body.children}人`
        },
        {
          name: `保险费用${insurancePlanName ? ` - ${insurancePlanName}` : ''}`,
          amount: centsToYuan(amounts.insuranceFee),
          description: `${body.insurancePlanId ?? 'basic'}，共 ${body.adults + body.children} 人`
        },
        ...(pricedServices.map((service) => {
          const quantity = Number(service.quantity ?? 0)
          return {
            name: `附加服务 - ${service.name}`,
            amount: Number(((Number(service.price ?? 0) || 0) * quantity).toFixed(2)),
            description: `${service.perPerson ? '按人' : '按单'}，数量 ${quantity}`
          }
        }))
      ]
    })
  })

  app.post('/v1/tours/check-availability', async (request, reply) => {
    const body = checkAvailabilitySchema.parse(request.body)
    const batch = await app.prisma.tourBatch.findFirst({
      where: {
        id: body.batchId,
        tourId: body.tourId,
        status: {
          not: 'cancelled'
        }
      }
    })

    if (!batch) {
      return reply.status(404).send({
        code: 404,
        message: '旅游批次不存在',
        data: null
      })
    }

    const remainingSeats = Math.max(0, batch.maxPeople - batch.currentPeople)

    return success({
      available: batch.status === 'recruiting' && remainingSeats >= body.people,
      remainingSeats,
      message: remainingSeats > 0 ? `该批次还有 ${remainingSeats} 个名额` : '当前批次已满员'
    })
  })

  app.post('/v1/tours/bookings', { preHandler: [app.authenticate], config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (request, reply) => {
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
        createTourBooking(tx, {
          accountId: request.user.sub,
          tourId: body.tourId,
          batchId: body.batchId,
          adults: body.adults,
          children: body.children,
          contactName: body.contactName,
          contactPhone: body.contactPhone,
          idCard: body.idCard,
          emergencyContact: body.emergencyContact,
          emergencyPhone: body.emergencyPhone,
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
      const message = error instanceof Error ? error.message : '旅游报名创建失败'
      const statusCode = ['用户不存在', '旅游线路不存在', '旅游批次不可预订'].includes(message)
        ? 404
        : message === '当前批次可预订名额不足'
          ? 409
          : 400

      return reply.status(statusCode).send({
        code: statusCode,
        message,
        data: null
      })
    }
  })

  app.get('/v1/tours/bookings/:orderNo', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { orderNo } = request.params as { orderNo: string }
    const result = await findAccessibleBooking(app, request, orderNo)

    if (!result.ok) {
      return reply.status(result.statusCode).send({
        code: result.statusCode,
        message: result.message,
        data: null
      })
    }

    return success(toTourBookingPayload(result.booking))
  })

  app.post('/v1/tours/bookings/:orderNo/cancel', { preHandler: [app.authenticate] }, async (request, reply) => {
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
        message: '当前旅游报名状态不可取消',
        data: null
      })
    }

    await app.prisma.$transaction(async (tx) => {
      await tx.tourBooking.update({
        where: { id: result.booking.id },
        data: {
          status: 'cancelled',
          cancelledAt: new Date(),
          remark: body.reason ? `${result.booking.remark ?? ''}\n${body.reason}`.trim() : result.booking.remark
        }
      })

      await tx.tourBatch.update({
        where: { id: result.booking.batchId },
        data: {
          currentPeople: Math.max(0, result.booking.batch.currentPeople - result.booking.guests)
        }
      })
    })

    return success({
      success: true,
      orderNo: result.booking.orderNo,
      status: 'cancelled'
    })
  })

  app.post('/v1/tours/bookings/:orderNo/payments', { preHandler: [app.authenticate], config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (request, reply) => {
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
        message: '当前旅游报名状态不可发起支付',
        data: null
      })
    }

    const amountCents = yuanToCents(body.amount)
    if (amountCents !== result.booking.actualAmount) {
      return reply.status(400).send({
        code: 400,
        message: '支付金额必须与旅游报名应付金额一致',
        data: null
      })
    }

    if (paymentMethod === 'balance') {
      try {
        const payment = await app.prisma.$transaction(async (tx) => {
          await lockPaymentBusiness(tx, 'tour', result.booking.id, true)
          const activePayment = await tx.tourBookingPayment.findFirst({ where: { bookingId: result.booking.id, status: { in: ['pending', 'success'] } } })
          if (activePayment) throw new Error('已有支付单处理中，请先确认原支付结果')

          await applyWalletTourBookingPayment(tx, {
            accountId: result.booking.accountId,
            bookingId: result.booking.id,
            orderNo: result.booking.orderNo,
            amount: result.booking.actualAmount
          })

          const createdPayment = await tx.tourBookingPayment.create({
            data: {
              paymentNo: generateTourPaymentNo(),
              bookingId: result.booking.id,
              orderNo: result.booking.orderNo,
              paymentMethod: 'balance',
              amount: result.booking.actualAmount,
              status: 'success',
              paidAt: new Date()
            }
          })

          await tx.tourBooking.update({
            where: { id: result.booking.id },
            data: {
              status: 'paid'
            }
          })

          await settleOrderCommission(tx, result.booking, createdPayment.paidAt ?? new Date())
          await createProductSupplierSettlements(tx, {
            resourceType: 'tour',
            resourceId: result.booking.tourId,
            sourceType: 'tour',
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
        const message = error instanceof Error ? error.message : '旅游报名支付失败'
        const statusCode = message === '钱包余额不足' ? 400 : message.includes('支付') ? 409 : 404
        return reply.status(statusCode).send({
          code: statusCode,
          message,
          data: null
        })
      }
    }

    const updatedPayment = await createOnlinePayment({ business: 'tour', businessId: result.booking.id,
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

  app.get('/v1/tours/payments/:paymentNo/status', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { paymentNo } = request.params as { paymentNo: string }
    const payment = await app.prisma.tourBookingPayment.findUnique({
      where: { paymentNo },
      include: {
        booking: true
      }
    })

    if (!payment) {
      return reply.status(404).send({
        code: 404,
        message: '旅游支付单不存在',
        data: null
      })
    }

    if (!isAdminUser(request) && payment.booking.accountId !== request.user.sub) {
      return reply.status(404).send({
        code: 404,
        message: '旅游支付单不存在',
        data: null
      })
    }

    await refreshOnlinePayment(payment)
    Object.assign(payment, await app.prisma.tourBookingPayment.findUniqueOrThrow({ where: { id: payment.id } }))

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

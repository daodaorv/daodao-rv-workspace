import { customAlphabet } from 'nanoid'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../lib/prisma.js'
import { success } from '../../lib/response.js'
import {
  addDays,
  buildSpecialOfferBreakdown,
  buildSpecialOfferRemark,
  calculateSpecialOfferPrice,
  findPublicSpecialOfferById,
  getDateString,
  getPublicSpecialOfferAvailability,
  getPublicSpecialOfferDetail,
  isSpecialOfferWithinRange,
  listPublicSpecialOffers,
  parsePickupDateTime
} from '../../services/special-offer-service.js'

const orderNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

const listSpecialOffersQuerySchema = z.object({
  route: z.string().trim().optional(),
  priceRange: z.string().trim().optional(),
  sortBy: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20)
})

const availabilityQuerySchema = z.object({
  pickupDate: z.string().trim().min(1)
})

const calculatePriceSchema = z.object({
  offerId: z.string().trim().min(1),
  pickupDate: z.string().trim().min(1),
  pickupTime: z.string().trim().optional(),
  insuranceType: z.string().trim().optional(),
  selectedServices: z.array(z.string().trim().min(1)).max(10).optional(),
  couponCode: z.string().trim().optional(),
  contactInfo: z
    .object({
      name: z.string().trim().min(1),
      phone: z.string().trim().min(1),
      idCard: z.string().trim().optional(),
      driverLicense: z.string().trim().optional()
    })
    .optional()
})

const createSpecialOfferOrderSchema = z.object({
  offerId: z.string().trim().min(1),
  pickupDate: z.string().trim().min(1),
  pickupTime: z.string().trim().optional(),
  insuranceType: z.string().trim().optional(),
  selectedServices: z.array(z.string().trim().min(1)).max(10).optional(),
  couponCode: z.string().trim().optional(),
  remarks: z.string().trim().optional(),
  contactInfo: z.object({
    name: z.string().trim().min(1),
    phone: z.string().trim().min(1),
    idCard: z.string().trim().optional(),
    driverLicense: z.string().trim().optional()
  })
})

function generateOrderNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `DD${y}${m}${d}${orderNoAlphabet()}`
}

export async function registerSpecialOfferRoutes(app: FastifyInstance) {
  app.get('/v1/special-offers', async (request) => {
    const query = listSpecialOffersQuerySchema.parse(request.query)
    const payload = await listPublicSpecialOffers(prisma, query)
    return success(payload)
  })

  app.get('/v1/special-offers/:id', async (request, reply) => {
    const params = request.params as { id: string }
    const detail = await getPublicSpecialOfferDetail(prisma, params.id)

    if (!detail) {
      return reply.status(404).send({ code: 404, message: '特惠套餐不存在', data: null })
    }

    return success(detail)
  })

  app.get('/v1/special-offers/:id/availability', async (request, reply) => {
    const params = request.params as { id: string }
    const query = availabilityQuerySchema.parse(request.query)
    const payload = await getPublicSpecialOfferAvailability(prisma, params.id, query.pickupDate)

    if (!payload) {
      return reply.status(404).send({ code: 404, message: '特惠套餐不存在', data: null })
    }

    return success(payload)
  })

  app.post('/v1/special-offers/calculate-price', { preHandler: [app.authenticate] }, async (request, reply) => {
    const body = calculatePriceSchema.parse(request.body)
    const offer = await findPublicSpecialOfferById(prisma, body.offerId)

    if (!offer) {
      return reply.status(404).send({ code: 404, message: '特惠套餐不存在', data: null })
    }

    const pickupTime = parsePickupDateTime(body.pickupDate, body.pickupTime)
    if (!pickupTime) {
      return reply.status(400).send({ code: 400, message: '取车时间无效', data: null })
    }

    if (!isSpecialOfferWithinRange(offer, pickupTime)) {
      return reply.status(400).send({ code: 400, message: '取车日期不在套餐范围内', data: null })
    }

    const availability = await getPublicSpecialOfferAvailability(prisma, offer.id, getDateString(pickupTime))
    if (!availability?.available) {
      return reply.status(409).send({ code: 409, message: availability?.message ?? '该日期已无可用名额', data: null })
    }

    const price = calculateSpecialOfferPrice(offer, body.insuranceType)

    return success({
      packageFee: Number((price.packageFeeCents / 100).toFixed(2)),
      insuranceFee: Number((price.insuranceFeeCents / 100).toFixed(2)),
      serviceFee: Number((price.serviceFeeCents / 100).toFixed(2)),
      discount: Number((price.discountCents / 100).toFixed(2)),
      totalAmount: Number((price.totalAmountCents / 100).toFixed(2)),
      breakdown: buildSpecialOfferBreakdown(offer, price.insuranceFeeCents, price.serviceFeeCents, price.discountCents),
      rentalDays: offer.rentalDays,
      returnTime: addDays(pickupTime, offer.rentalDays).toISOString()
    })
  })

  app.post('/v1/special-offers/orders', { preHandler: [app.authenticate] }, async (request, reply) => {
    const body = createSpecialOfferOrderSchema.parse(request.body)
    const offer = await findPublicSpecialOfferById(prisma, body.offerId)

    if (!offer) {
      return reply.status(404).send({ code: 404, message: '特惠套餐不存在', data: null })
    }

    const pickupTime = parsePickupDateTime(body.pickupDate, body.pickupTime)
    if (!pickupTime) {
      return reply.status(400).send({ code: 400, message: '取车时间无效', data: null })
    }

    if (!isSpecialOfferWithinRange(offer, pickupTime)) {
      return reply.status(400).send({ code: 400, message: '取车日期不在套餐范围内', data: null })
    }

    const availability = await getPublicSpecialOfferAvailability(prisma, offer.id, getDateString(pickupTime))
    if (!availability?.available) {
      return reply.status(409).send({ code: 409, message: availability?.message ?? '该日期已无可用名额', data: null })
    }

    const returnTime = addDays(pickupTime, offer.rentalDays)
    const price = calculateSpecialOfferPrice(offer, body.insuranceType)

    const createdOrder = await prisma.$transaction(async (tx) => {
      const orderNo = generateOrderNo()
      const order = await tx.order.create({
        data: {
          orderNo,
          accountId: request.user.sub,
          vehicleId: offer.vehicleId,
          pickupStoreId: offer.pickupStoreId,
          returnStoreId: offer.returnStoreId,
          pickupTime,
          returnTime,
          status: 'pending',
          totalAmount: price.totalAmountCents,
          actualAmount: price.totalAmountCents,
          insuranceType: price.insuranceType ?? null,
          couponId: null,
          remarks: buildSpecialOfferRemark(body.offerId, body.remarks),
          contactName: body.contactInfo.name,
          contactPhone: body.contactInfo.phone,
          contactIdCard: body.contactInfo.idCard || null,
          contactDriverLicense: body.contactInfo.driverLicense || null
        }
      })

      await tx.orderStatusLog.create({
        data: {
          orderId: order.id,
          status: 'pending',
          message: `特惠套餐订单已创建：${offer.routeFrom}→${offer.routeTo}`
        }
      })

      await tx.vehicleLock.create({
        data: {
          vehicleId: offer.vehicleId,
          accountId: request.user.sub,
          orderNo,
          startDate: pickupTime,
          endDate: returnTime,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
        }
      })

      return order
    })

    return success(
      {
        orderId: createdOrder.id,
        orderNo: createdOrder.orderNo,
        status: 'pending',
        amount: {
          packageFee: Number((price.packageFeeCents / 100).toFixed(2)),
          insuranceFee: Number((price.insuranceFeeCents / 100).toFixed(2)),
          serviceFee: Number((price.serviceFeeCents / 100).toFixed(2)),
          discount: Number((price.discountCents / 100).toFixed(2)),
          totalAmount: Number((price.totalAmountCents / 100).toFixed(2))
        },
        pickupStoreId: offer.pickupStoreId,
        returnStoreId: offer.returnStoreId,
        pickupTime: pickupTime.toISOString(),
        returnTime: returnTime.toISOString(),
        expireTime: new Date(Date.now() + 15 * 60 * 1000).toISOString()
      },
      '订单创建成功'
    )
  })
}

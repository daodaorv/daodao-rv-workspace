import type { FastifyInstance, FastifyReply } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import {
  claimCoupon,
  COUPON_CATEGORY_DEFINITIONS,
  getCouponAvailability,
  matchesCouponFilters,
  paginate,
  toCouponPayload,
  type CouponRecord
} from '../../services/coupon-service.js'
import { yuanToCents } from '../../services/wallet-service.js'

const couponListQuerySchema = z.object({
  category: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10)
})

const availableCouponQuerySchema = z.object({
  orderAmount: z.coerce.number().nonnegative(),
  vehicleId: z.string().trim().optional(),
  category: z.string().trim().optional()
})

const myCouponQuerySchema = z.object({
  status: z.enum(['unused', 'used', 'expired']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10)
})

const claimCouponBodySchema = z.object({
  payAmount: z.coerce.number().nonnegative().optional(),
  paymentMethod: z.string().trim().optional()
}).optional()

const couponAvailabilityBodySchema = z.object({
  couponId: z.string().trim().min(1),
  orderId: z.string().trim().optional(),
  orderAmount: z.coerce.number().nonnegative().optional()
})

function sendError(reply: { status: (code: number) => { send: (payload: unknown) => unknown } }, statusCode: number, message: string) {
  return reply.status(statusCode).send({
    code: statusCode,
    message,
    data: null
  })
}

function parseCouponQuery<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  value: unknown,
  reply: FastifyReply,
  message = 'invalid coupon query'
): z.output<TSchema> | null {
  const parsed = schema.safeParse(value)
  if (!parsed.success) {
    sendError(reply, 400, message)
    return null
  }

  return parsed.data
}

function isKnownCouponId(id: string) {
  return id !== 'available' && id !== 'my' && id !== 'categories' && id !== 'check-availability'
}

function isCouponClaimBody(value: unknown): value is z.input<typeof claimCouponBodySchema> {
  return value === undefined || value === null || typeof value === 'object'
}

async function findCouponOr404(app: FastifyInstance, id: string) {
  if (!isKnownCouponId(id)) {
    return null
  }

  return app.prisma.coupon.findUnique({
    where: { id },
    include: {
      userCoupons: {
        take: 1,
        orderBy: [{ claimedAt: 'desc' }, { id: 'desc' }]
      }
    }
  })
}

async function listCouponMall(
  app: FastifyInstance,
  input: {
    category?: string
    page: number
    pageSize: number
  }
) {
  const coupons = await app.prisma.coupon.findMany({
    where: {
      status: 'active'
    },
    orderBy: [{ isHot: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }]
  })

  const filtered = coupons
    .filter((coupon) => matchesCouponFilters(coupon, { category: input.category, includeClaimed: true }))
    .map((coupon) => toCouponPayload(coupon as CouponRecord, { claimed: false }))

  return paginate(filtered, input.page, input.pageSize)
}

export async function registerCouponRoutes(app: FastifyInstance) {
  app.get('/v1/coupons/available', { preHandler: [app.authenticate] }, async (request) => {
    const query = availableCouponQuerySchema.parse(request.query)
    const coupons = await app.prisma.coupon.findMany({
      where: {
        status: 'active'
      },
      include: {
        userCoupons: {
          where: {
            accountId: request.user.sub
          },
          orderBy: [{ claimedAt: 'desc' }, { id: 'desc' }],
          take: 1
        }
      },
      orderBy: [{ isHot: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }]
    })

    const orderAmountCents = yuanToCents(query.orderAmount)
    const filtered = coupons
      .filter((coupon) =>
        matchesCouponFilters(coupon, {
          category: query.category,
          productType: 'vehicle',
          orderAmountCents,
          includeClaimed: false,
          userCoupon: coupon.userCoupons?.[0]
        })
      )
      .map((coupon) => toCouponPayload(coupon as CouponRecord, { userCoupon: coupon.userCoupons?.[0] ?? null }))

    return success(paginate(filtered, 1, filtered.length || 10))
  })

  app.post('/v1/coupons/:id/claim', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string }
    if (!isKnownCouponId(id)) {
      return sendError(reply, 404, '优惠券不存在')
    }

    if (!isCouponClaimBody(request.body)) {
      return sendError(reply, 400, '领取参数无效')
    }

    claimCouponBodySchema.parse(request.body)

    try {
      const claimed = await app.prisma.$transaction((tx) =>
        claimCoupon(tx, {
          accountId: request.user.sub,
          couponId: id
        })
      )

      const coupon = await app.prisma.coupon.findUnique({ where: { id } })
      if (!coupon) {
        return sendError(reply, 404, '优惠券不存在')
      }

      return success({
        success: true,
        couponId: id,
        userCouponId: claimed.id,
        status: claimed.status,
        claimedAt: claimed.claimedAt.toISOString(),
        stock: Math.max(0, coupon.stock - coupon.claimedCount),
        message: '领取成功'
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : '领取优惠券失败'
      const statusCode = ['优惠券不存在'].includes(message)
        ? 404
        : ['优惠券已领完', '您已领取过该优惠券', '优惠券已过期'].includes(message)
          ? 400
          : 500
      return sendError(reply, statusCode, message)
    }
  })

  app.get('/v1/coupons/categories', async () => {
    return success(COUPON_CATEGORY_DEFINITIONS.map((item) => ({ ...item })))
  })

  app.post('/v1/coupons/check-availability', { preHandler: [app.authenticate] }, async (request) => {
    const body = couponAvailabilityBodySchema.parse(request.body)
    const payload = await getCouponAvailability(app.prisma, {
      accountId: request.user.sub,
      couponId: body.couponId,
      orderAmount: body.orderAmount,
      orderId: body.orderId,
      productType: 'vehicle'
    })

    return success(payload)
  })

  app.get('/v1/coupons/my', { preHandler: [app.authenticate] }, async (request, reply) => {
    const query = parseCouponQuery(myCouponQuerySchema, request.query, reply)
    if (!query) {
      return reply
    }

    const coupons = await app.prisma.userCoupon.findMany({
      where: {
        accountId: request.user.sub
      },
      include: {
        coupon: true
      },
      orderBy: [{ claimedAt: 'desc' }, { id: 'desc' }]
    })

    const filtered = coupons
      .map((userCoupon) => ({
        coupon: userCoupon.coupon,
        userCoupon,
        payload: toCouponPayload(userCoupon.coupon, { userCoupon })
      }))
      .filter((item) => {
        if (!query.status) {
          return true
        }

        if (query.status === 'unused') {
          return item.payload.status === 'available'
        }

        return item.payload.status === query.status
      })
      .map((item) => item.payload)

    return success(paginate(filtered, query.page, query.pageSize))
  })

  app.get('/v1/coupons/:id', async (request, reply) => {
    const { id } = request.params as { id: string }
    const coupon = await findCouponOr404(app, id)

    if (!coupon) {
      return sendError(reply, 404, '优惠券不存在')
    }

    return success(toCouponPayload(coupon as CouponRecord, { claimed: false }))
  })

  app.get('/v1/coupons', async (request, reply) => {
    const query = parseCouponQuery(couponListQuerySchema, request.query, reply)
    if (!query) {
      return reply
    }

    return success(
      await listCouponMall(app, {
        category: query.category,
        page: query.page,
        pageSize: query.pageSize
      })
    )
  })
}

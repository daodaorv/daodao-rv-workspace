import type { FastifyInstance } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { buildPagination, centsToYuan, ensurePcAdminUser } from './admin-helpers.js'
import { getCouponApplicableProducts } from '../services/coupon-service.js'

const listCouponsQuerySchema = z.object({
  keyword: z.string().trim().optional(),
  category: z.string().trim().optional(),
  status: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const updateCouponStatusSchema = z.object({
  status: z.enum(['active', 'inactive'])
})

const couponInclude = {
  _count: {
    select: {
      userCoupons: true
    }
  }
} satisfies Prisma.CouponInclude

type CouponWithCounts = Prisma.CouponGetPayload<{
  include: typeof couponInclude
}>

function buildCouponWhere(query: z.infer<typeof listCouponsQuerySchema>) {
  const where: Prisma.CouponWhereInput = {}

  if (query.status) {
    where.status = query.status
  }

  if (query.category && query.category !== 'all') {
    where.categoryCode = query.category
  }

  if (query.keyword) {
    where.OR = [
      {
        id: {
          contains: query.keyword
        }
      },
      {
        name: {
          contains: query.keyword
        }
      },
      {
        categoryName: {
          contains: query.keyword
        }
      },
      {
        scope: {
          contains: query.keyword
        }
      },
      {
        description: {
          contains: query.keyword
        }
      }
    ]
  }

  return where
}

function toCouponPayload(coupon: CouponWithCounts) {
  const availableStock = Math.max(0, coupon.stock - coupon.claimedCount)

  return {
    id: coupon.id,
    name: coupon.name,
    type: coupon.type,
    amount: centsToYuan(coupon.amount),
    minAmount: centsToYuan(coupon.minAmount),
    scope: coupon.scope.trim() || '全品类',
    description: coupon.description?.trim() || '',
    stackRule: coupon.stackRule?.trim() || '',
    specialLimit: coupon.specialLimit?.trim() || '',
    price: centsToYuan(coupon.price),
    stock: coupon.stock,
    claimedCount: coupon.claimedCount,
    availableStock,
    limitPerUser: coupon.limitPerUser,
    validFrom: coupon.validFrom?.toISOString() ?? '',
    validTo: coupon.validTo?.toISOString() ?? '',
    badge: coupon.badge?.trim() || '',
    isNew: coupon.isNew,
    isVip: coupon.isVip,
    isHot: coupon.isHot,
    categoryCode: coupon.categoryCode,
    categoryName: coupon.categoryName,
    applicableProducts: getCouponApplicableProducts(coupon),
    status: coupon.status,
    claimedUserCount: coupon._count.userCoupons,
    createdAt: coupon.createdAt.toISOString(),
    updatedAt: coupon.updatedAt.toISOString()
  }
}

async function findCouponOr404(app: FastifyInstance, id: string) {
  const coupon = await app.prisma.coupon.findUnique({
    where: { id },
    include: couponInclude
  })

  return coupon
}

export async function registerAdminCouponRoutes(app: FastifyInstance) {
  app.get('/v1/coupons', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listCouponsQuerySchema.parse(request.query)
    const where = buildCouponWhere(query)
    const skip = (query.page - 1) * query.pageSize

    const [total, coupons] = await Promise.all([
      app.prisma.coupon.count({ where }),
      app.prisma.coupon.findMany({
        where,
        include: couponInclude,
        orderBy: [{ isHot: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      coupons: coupons.map(toCouponPayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.get('/v1/coupons/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const coupon = await findCouponOr404(app, id)

    if (!coupon) {
      return reply.status(404).send({ code: 404, message: '优惠券不存在', data: null })
    }

    return success(toCouponPayload(coupon))
  })

  app.patch('/v1/coupons/:id/status', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateCouponStatusSchema.parse(request.body)
    const existing = await app.prisma.coupon.findUnique({
      where: { id },
      include: couponInclude
    })

    if (!existing) {
      return reply.status(404).send({ code: 404, message: '优惠券不存在', data: null })
    }

    const updated = await app.prisma.coupon.update({
      where: { id },
      data: {
        status: body.status
      },
      include: couponInclude
    })

    return success({
      ...toCouponPayload(updated),
      previousStatus: existing.status
    })
  })
}

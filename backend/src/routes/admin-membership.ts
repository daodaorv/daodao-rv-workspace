import type { FastifyInstance } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, ensurePcAdminUser } from './admin-helpers.js'
import { createAdminAuditLog } from './admin-system.js'
import {
  findMembershipPackageById,
  getAdminMembershipBenefits,
  getAdminMembershipPackages,
  toAdminMembershipBenefitPayload,
  toAdminMembershipPackagePayload
} from '../services/membership-service.js'

const listPackagesQuerySchema = z.object({
  status: z.string().trim().optional(),
  keyword: z.string().trim().optional()
})

const listBenefitsQuerySchema = z.object({
  status: z.string().trim().optional(),
  type: z.string().trim().optional(),
  keyword: z.string().trim().optional()
})

const updatePackageSchema = z
  .object({
    name: z.string().trim().min(1).max(40).optional(),
    price: z.coerce.number().int().min(0).optional(),
    originalPrice: z.coerce.number().int().min(0).optional(),
    durationMonths: z.coerce.number().int().min(1).max(60).optional(),
    isRecommended: z.boolean().optional(),
    active: z.boolean().optional(),
    autoRenewEnabled: z.boolean().optional(),
    autoRenewDescription: z.string().trim().min(1).max(120).optional(),
    sort: z.coerce.number().int().min(0).optional(),
    benefitIds: z.array(z.string().trim().min(1)).optional()
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'at least one membership package field is required'
  })

const updateBenefitSchema = z
  .object({
    name: z.string().trim().min(1).max(40).optional(),
    description: z.string().trim().min(1).max(120).optional(),
    icon: z.string().trim().min(1).max(40).optional(),
    type: z.enum(['DISCOUNT', 'SERVICE', 'PRIVILEGE']).optional(),
    value: z.string().trim().min(1).max(120).optional(),
    active: z.boolean().optional(),
    sort: z.coerce.number().int().min(0).optional()
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'at least one membership benefit field is required'
  })

async function ensureBenefitIdsExist(app: FastifyInstance, benefitIds: string[]) {
  const uniqueBenefitIds = Array.from(new Set(benefitIds.filter(Boolean)))
  if (uniqueBenefitIds.length === 0) {
    return uniqueBenefitIds
  }

  const benefits = await app.prisma.membershipBenefit.findMany({
    where: {
      id: {
        in: uniqueBenefitIds
      }
    },
    select: {
      id: true
    }
  })

  if (benefits.length !== uniqueBenefitIds.length) {
    throw createHttpError(400, 'membership benefit not found')
  }

  return uniqueBenefitIds
}

export async function registerAdminMembershipRoutes(app: FastifyInstance) {
  app.get('/v1/membership/packages', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listPackagesQuerySchema.parse(request.query)
    const packages = await getAdminMembershipPackages(app.prisma, {
      status: query.status,
      keyword: query.keyword
    })

    return success({
      packages
    })
  })

  app.patch('/v1/membership/packages/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updatePackageSchema.parse(request.body)
    const existing = await findMembershipPackageById(app.prisma, id)

    if (!existing) {
      return reply.status(404).send({ code: 404, message: 'membership package not found', data: null })
    }

    const packageData: Prisma.MembershipPackageUpdateInput = {}
    if (typeof body.name === 'string') packageData.name = body.name
    if (typeof body.price === 'number') packageData.price = body.price
    if (typeof body.originalPrice === 'number') packageData.originalPrice = body.originalPrice
    if (typeof body.durationMonths === 'number') packageData.durationMonths = body.durationMonths
    if (typeof body.isRecommended === 'boolean') packageData.isRecommended = body.isRecommended
    if (typeof body.active === 'boolean') packageData.active = body.active
    if (typeof body.autoRenewEnabled === 'boolean') packageData.autoRenewEnabled = body.autoRenewEnabled
    if (typeof body.autoRenewDescription === 'string') packageData.autoRenewDescription = body.autoRenewDescription
    if (typeof body.sort === 'number') packageData.sort = body.sort

    if (body.benefitIds) {
      const benefitIds = await ensureBenefitIdsExist(app, body.benefitIds)
      packageData.packageBenefits = benefitIds.length > 0
        ? {
            deleteMany: {},
            create: benefitIds.map((benefitId, sort) => ({
              benefitId,
              sort
            }))
          }
        : {
            deleteMany: {}
          }
    }

    const updated = await app.prisma.membershipPackage.update({
      where: { id },
      data: packageData,
      include: {
        packageBenefits: {
          include: {
            benefit: true
          }
        },
        _count: {
          select: {
            packageBenefits: true
          }
        }
      }
    })

    const payload = toAdminMembershipPackagePayload(updated)

    await createAdminAuditLog(app, {
      module: 'membership',
      action: 'membership.package.update',
      actorId: request.user.sub,
      targetType: 'membership_package',
      targetId: id,
      before: toAdminMembershipPackagePayload(existing) as Prisma.InputJsonValue,
      after: payload as Prisma.InputJsonValue,
      metadata: {
        fields: Object.keys(body)
      } as Prisma.InputJsonValue
    })

    return success(payload)
  })

  app.get('/v1/membership/benefits', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listBenefitsQuerySchema.parse(request.query)
    const benefits = await getAdminMembershipBenefits(app.prisma, {
      status: query.status,
      type: query.type,
      keyword: query.keyword
    })

    return success({
      benefits
    })
  })

  app.patch('/v1/membership/benefits/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateBenefitSchema.parse(request.body)
    const existing = await app.prisma.membershipBenefit.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            packageBenefits: true
          }
        }
      }
    })

    if (!existing) {
      return reply.status(404).send({ code: 404, message: 'membership benefit not found', data: null })
    }

    const updated = await app.prisma.membershipBenefit.update({
      where: { id },
      data: {
        ...(typeof body.name === 'string' ? { name: body.name } : {}),
        ...(typeof body.description === 'string' ? { description: body.description } : {}),
        ...(typeof body.icon === 'string' ? { icon: body.icon } : {}),
        ...(typeof body.type === 'string' ? { type: body.type } : {}),
        ...(typeof body.value === 'string' ? { value: body.value } : {}),
        ...(typeof body.active === 'boolean' ? { active: body.active } : {}),
        ...(typeof body.sort === 'number' ? { sort: body.sort } : {})
      },
      include: {
        _count: {
          select: {
            packageBenefits: true
          }
        }
      }
    })

    const payload = toAdminMembershipBenefitPayload(updated)

    await createAdminAuditLog(app, {
      module: 'membership',
      action: 'membership.benefit.update',
      actorId: request.user.sub,
      targetType: 'membership_benefit',
      targetId: id,
      before: toAdminMembershipBenefitPayload(existing) as Prisma.InputJsonValue,
      after: payload as Prisma.InputJsonValue,
      metadata: {
        fields: Object.keys(body)
      } as Prisma.InputJsonValue
    })

    return success(payload)
  })
}

import { richContentSchema, emptyRichContent } from '../../lib/rich-content.js'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../lib/prisma.js'
import { success } from '../../lib/response.js'
import { createHttpError, ensureAdminActionPermission } from '../admin-helpers.js'
import { persistMultipartUpload } from '../../lib/upload-asset.js'
import type { MediaPurpose } from '../../lib/media-contract.js'

import { normalizeRoleValues, resolveRolePermissions } from '../../services/system-role-service.js'

const rentalRuleProductTypeSchema = z.enum(['vehicle', 'special-offer'])

const rentalRuleItemSchema = z.object({
  title: z.string().trim().min(1).max(60),
  description: z.string().trim().min(1).max(240)
})

const rentalRuleSectionSchema = z.object({
  id: z.string().trim().min(1).max(50),
  title: z.string().trim().min(1).max(60),
  summary: z.string().trim().min(1).max(200).optional(),
  highlight: z.string().trim().min(1).max(120).optional(),
  items: z.array(rentalRuleItemSchema).optional().default([]),
  richContent: richContentSchema.default(emptyRichContent),
  images: z.array(z.string().trim().url().max(500)).optional().default([])
})

const rentalRuleDocumentSchema = z.object({
  productType: rentalRuleProductTypeSchema,
  version: z.string().trim().min(1).max(40),
  sections: z.array(rentalRuleSectionSchema)
})

function toRentalRulePayload(document: {
  productType: string
  version: string
  sections: unknown
}) {
  return {
    productType: rentalRuleProductTypeSchema.parse(document.productType),
    version: document.version,
    sections: z.array(rentalRuleSectionSchema).parse(document.sections)
  }
}

export async function registerRuleRoutes(app: FastifyInstance) {
  registerRentalRuleHandlers(app, request => ensureAdminActionPermission(app, request, 'content.rental_rules'))
}

export function registerOpsRentalRuleRoutes(app: FastifyInstance) {
  registerRentalRuleHandlers(app, async request => {
    if (request.user.userType !== 'mobile_admin') throw createHttpError(403, '请使用员工账号')
    const account = await app.prisma.account.findFirst({ where: { id: request.user.sub, userType: 'mobile_admin', status: 'active' }, select: { roles: true } })
    const roles = normalizeRoleValues(account?.roles)
    if (!account || !(await resolveRolePermissions(app.prisma, roles)).includes('content.rental_rules')) {
      throw createHttpError(403, '无租车须知管理权限')
    }
  }, true)
}

function registerRentalRuleHandlers(app: FastifyInstance, authorize: (request: FastifyRequest) => Promise<void>, protectRead = false) {
  app.post('/v1/rules/rental/assets/upload', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request)
    const query = z.object({ productType: rentalRuleProductTypeSchema, sectionId: z.string().trim().min(1).max(50), purpose: z.enum(['gallery', 'video']).default('gallery') }).parse(request.query)
    const document = await prisma.rentalRuleDocument.findUnique({ where: { productType: query.productType }, select: { sections: true } })
    const sections = document ? z.array(rentalRuleSectionSchema).safeParse(document.sections) : null
    if (!sections?.success || !sections.data.some(section => section.id === query.sectionId)) return reply.status(404).send({ code: 404, message: '租车须知区块不存在，请先保存区块', data: null })
    const uploaded = await persistMultipartUpload(app, request, `rental-rule-${query.productType}-${query.sectionId}`, {
      mediaOnly: true,
      maxBytes: 50 * 1024 * 1024,
      mediaDescriptor: {
        domain: 'rental-rules',
        entityId: `${query.productType}:${query.sectionId}`,
        purpose: query.purpose as MediaPurpose,
        visibility: 'public'
      }
    })
    return success({ assetId: uploaded.id, url: uploaded.url, purpose: query.purpose })
  })
  app.get('/v1/rules/rental', { preHandler: protectRead ? [app.authenticate] : [] }, async (request) => {
    if (protectRead) await authorize(request)
    const query = request.query as { productType?: string }
    const productType = rentalRuleProductTypeSchema.parse(query.productType ?? 'vehicle')
    const document = await prisma.rentalRuleDocument.findUnique({
      where: { productType }
    })

    if (!document) {
      return success({
        productType,
        version: '',
        sections: []
      })
    }

    return success(toRentalRulePayload(document))
  })

  app.put('/v1/rules/rental', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)
    const body = rentalRuleDocumentSchema.parse(request.body)

    const saved = await prisma.rentalRuleDocument.upsert({
      where: { productType: body.productType },
      update: {
        version: body.version,
        sections: body.sections
      },
      create: {
        productType: body.productType,
        version: body.version,
        sections: body.sections
      }
    })

    return success(toRentalRulePayload(saved))
  })
}

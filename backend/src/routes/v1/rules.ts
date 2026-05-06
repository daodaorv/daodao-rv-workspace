import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../lib/prisma.js'
import { success } from '../../lib/response.js'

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
  paragraphs: z.array(z.string().trim().min(1).max(200)).optional().default([])
})

const rentalRuleDocumentSchema = z.object({
  productType: rentalRuleProductTypeSchema,
  version: z.string().trim().min(1).max(40),
  sections: z.array(rentalRuleSectionSchema)
})

function isAdminUser(request: { user: { userType: string } }) {
  return request.user.userType === 'pc_admin' || request.user.userType === 'mobile_admin'
}

function ensureAdminUser(request: { user: { userType: string } }) {
  if (!isAdminUser(request)) {
    const error = new Error('admin permission required') as Error & { statusCode: number }
    error.statusCode = 403
    throw error
  }
}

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
  app.get('/v1/rules/rental', async (request) => {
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
    ensureAdminUser(request)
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

import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, getAdminDataScope } from './admin-helpers.js'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { withSupportedServiceFlows } from '../services/service-catalog.js'

const explicitBoolean = z.union([z.boolean(), z.literal('true'), z.literal('false')])
  .transform(value => value === true || value === 'true')

const itemInput = z.object({
  serviceCode: z.string().trim().regex(/^[a-z][a-z0-9_]*$/).max(60).optional(),
  name: z.string().trim().min(2).max(120),
  category: z.enum(['cooperation', 'fulfillment', 'aftersale']),
  businessLines: z.array(z.string().trim().min(1)).max(20).default([]),
  requiresExecutor: z.boolean().default(true),
  customerVisible: z.boolean().default(false),
  status: z.enum(['active', 'inactive']).default('active'),
}).strict()

async function platformOnly(app: FastifyInstance, request: any) {
  const scope = await getAdminDataScope(app, request)
  if (scope.type !== 'platform') throw createHttpError(403, '服务目录仅平台授权人员可维护')
}

export async function registerAdminServiceCatalogRoutes(app: FastifyInstance) {
  app.get('/v1/service-catalog', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const query = z.object({ category: z.enum(['cooperation', 'fulfillment', 'aftersale']).optional(), customerVisible: explicitBoolean.optional(), status: z.enum(['active', 'inactive', 'all']).default('active') }).parse(request.query)
    const items = await app.prisma.serviceCatalogItem.findMany({ where: { ...(query.category ? { category: query.category } : {}), ...(query.customerVisible === undefined ? {} : { customerVisible: query.customerVisible }), ...(query.status === 'all' ? {} : { status: query.status }) }, orderBy: [{ category: 'asc' }, { serviceCode: 'asc' }] })
    return success(items.map(withSupportedServiceFlows))
  })
  app.post('/v1/service-catalog', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const body = itemInput.parse(request.body)
    const serviceCode = body.serviceCode ?? `svc_${randomUUID().replaceAll('-', '').slice(0, 20)}`
    return success(withSupportedServiceFlows(await app.prisma.serviceCatalogItem.create({ data: { ...body, serviceCode, businessLines: body.businessLines as Prisma.InputJsonValue } })))
  })
  app.patch('/v1/service-catalog/:id', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = itemInput.partial().parse(request.body)
    const item = await app.prisma.$transaction(async tx => {
      // Serialize comparison and version bump, including identical concurrent requests.
      await tx.$queryRaw`SELECT id FROM \`ServiceCatalogItem\` WHERE id = ${id} FOR UPDATE`
      const current = await tx.serviceCatalogItem.findUnique({ where: { id } })
      if (!current) throw createHttpError(404, '服务目录项不存在')
      if (body.serviceCode !== undefined && body.serviceCode !== current.serviceCode) throw createHttpError(409, '服务编码创建后不可修改')
      const changed = Object.entries(body).some(([key, value]) => !isDeepStrictEqual(value, current[key as keyof typeof current]))
      if (!changed) return current
      return tx.serviceCatalogItem.update({ where: { id }, data: { ...body, ...(body.businessLines ? { businessLines: body.businessLines as Prisma.InputJsonValue } : {}), version: { increment: 1 } } })
    })
    return success(withSupportedServiceFlows(item))
  })
  app.delete('/v1/service-catalog/:id', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const result = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM \`ServiceCatalogItem\` WHERE id = ${id} FOR UPDATE`
      const item = await tx.serviceCatalogItem.findUnique({ where: { id }, select: { id: true, serviceCode: true } })
      if (!item) throw createHttpError(404, '服务目录项不存在')
      const [capabilities, executorTypes, quotes] = await Promise.all([
        tx.cooperationPartnerServiceCapability.count({ where: { serviceCatalogItemId: id } }),
        tx.serviceExecutorDirectoryType.count({ where: { serviceCatalogItemId: id } }),
        tx.cooperationPartnerServiceQuote.count({ where: { serviceCatalogItemId: id } }),
      ])
      if (capabilities || executorTypes || quotes) throw createHttpError(409, '服务项目已关联合作方能力、执行主体或报价，不能删除，请停用后保留历史')
      await tx.serviceCatalogItem.delete({ where: { id } })
      return { deleted: true as const }
    })
    return success(result)
  })
}

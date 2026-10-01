import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, getAdminDataScope } from './admin-helpers.js'
import { randomUUID } from 'node:crypto'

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
    const query = z.object({ category: z.enum(['cooperation', 'fulfillment', 'aftersale']).optional(), customerVisible: z.coerce.boolean().optional(), status: z.enum(['active', 'inactive', 'all']).default('active') }).parse(request.query)
    return success(await app.prisma.serviceCatalogItem.findMany({ where: { ...(query.category ? { category: query.category } : {}), ...(query.customerVisible === undefined ? {} : { customerVisible: query.customerVisible }), ...(query.status === 'all' ? {} : { status: query.status }) }, orderBy: [{ category: 'asc' }, { serviceCode: 'asc' }] }))
  })
  app.post('/v1/service-catalog', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const body = itemInput.parse(request.body)
    const serviceCode = body.serviceCode ?? `svc_${randomUUID().replaceAll('-', '').slice(0, 20)}`
    return success(await app.prisma.serviceCatalogItem.create({ data: { ...body, serviceCode, businessLines: body.businessLines as Prisma.InputJsonValue } }))
  })
  app.patch('/v1/service-catalog/:id', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = itemInput.partial().parse(request.body)
    const current = await app.prisma.serviceCatalogItem.findUnique({ where: { id }, select: { id: true, serviceCode: true } })
    if (!current) throw createHttpError(404, '服务目录项不存在')
    if (body.serviceCode && body.serviceCode !== current.serviceCode && await app.prisma.serviceExecutorDirectoryType.count({ where: { serviceCatalogItemId: id } })) throw createHttpError(409, '已有执行主体引用该服务，不能修改服务编码')
    return success(await app.prisma.serviceCatalogItem.update({ where: { id }, data: { ...body, ...(body.businessLines ? { businessLines: body.businessLines as Prisma.InputJsonValue } : {}) } }))
  })
}

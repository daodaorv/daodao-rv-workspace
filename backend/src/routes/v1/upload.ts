import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { ok } from '../../lib/api-response.js'
import { persistMultipartUpload } from '../../lib/upload-asset.js'
import type { MediaDescriptor } from '../../lib/media-contract.js'

export async function registerUploadRoutes(app: FastifyInstance) {
  async function handleUpload(request: any, kind: string, descriptor?: MediaDescriptor, imageOnly = false) {
    if (!descriptor) {
      const uploaded = await persistMultipartUpload(app, request, kind)
      return ok({ assetId: uploaded.id, url: uploaded.url })
    }
    const uploaded = await persistMultipartUpload(app, request, kind, {
      mediaOnly: imageOnly,
      imageOnly,
      maxBytes: imageOnly ? 10 * 1024 * 1024 : 20 * 1024 * 1024,
      mediaDescriptor: descriptor
    })
    return ok({ assetId: uploaded.id, url: uploaded.url })
  }

  app.post('/v1/upload/avatar', { preHandler: app.authenticate, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request) =>
    handleUpload(request, 'avatar', { domain: 'users', entityId: request.user.sub, purpose: 'avatar', visibility: 'public' }, true)
  )
  app.post('/v1/upload/driver-license', { preHandler: app.authenticate, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request) =>
    handleUpload(request, 'driver-license', { domain: 'users', entityId: request.user.sub, purpose: 'driver-license', visibility: 'private' }, true)
  )
  app.post('/v1/upload/identity-document', { preHandler: app.authenticate, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request) =>
    handleUpload(request, 'identity-document', { domain: 'users', entityId: request.user.sub, purpose: 'identity', visibility: 'private' }, true)
  )
  app.post('/v1/upload/business-license', { preHandler: app.authenticate, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request) =>
    handleUpload(request, 'business-license', { domain: 'users', entityId: request.user.sub, purpose: 'business-license', visibility: 'private' }, true)
  )
  app.post('/v1/payments/transfer-proof/upload', { preHandler: app.authenticate, config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (request, reply) => {
    const query = z.object({ orderNo: z.string().min(1) }).safeParse(request.query)
    if (!query.success) return reply.status(400).send({ code: 400, message: '上传转账凭证必须提供订单号', data: null })
    const order = await app.prisma.order.findFirst({ where: { OR: [{ id: query.data.orderNo }, { orderNo: query.data.orderNo }] }, select: { id: true, accountId: true } })
    if (!order) return reply.status(404).send({ code: 404, message: '订单不存在', data: null })
    if (request.user.userType !== 'pc_admin' && order.accountId !== request.user.sub) return reply.status(403).send({ code: 403, message: '无权上传该订单凭证', data: null })
    return handleUpload(request, 'transfer-proof', { domain: 'payments', entityId: order.id, purpose: 'transfer-proof', visibility: 'private' }, true)
  })
}

import type { FastifyInstance } from 'fastify'
import { ok } from '../../lib/api-response.js'
import { persistMultipartUpload } from '../../lib/upload-asset.js'

export async function registerUploadRoutes(app: FastifyInstance) {
  async function handleUpload(request: any, kind: string) {
    const uploaded = await persistMultipartUpload(app, request, kind)
    return ok({ url: uploaded.url })
  }

  app.post('/v1/upload/avatar', { preHandler: app.authenticate, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request) =>
    handleUpload(request, 'avatar')
  )
  app.post('/v1/upload/driver-license', { preHandler: app.authenticate, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request) =>
    handleUpload(request, 'driver-license')
  )
  app.post('/v1/upload/identity-document', { preHandler: app.authenticate, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request) =>
    handleUpload(request, 'identity-document')
  )
  app.post('/v1/upload/business-license', { preHandler: app.authenticate, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request) =>
    handleUpload(request, 'business-license')
  )
  app.post('/v1/payments/transfer-proof/upload', { preHandler: app.authenticate, config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (request) =>
    handleUpload(request, 'transfer-proof')
  )
}

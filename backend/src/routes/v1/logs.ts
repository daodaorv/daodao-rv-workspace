import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'

const logLevelSchema = z.enum(['DEBUG', 'INFO', 'WARN', 'ERROR'])

const clientErrorLogSchema = z.object({
  level: logLevelSchema,
  message: z.string().trim().min(1).max(300),
  data: z.unknown().refine(value => {
    try { return Buffer.byteLength(JSON.stringify(value)) <= 8192 } catch { return false }
  }, '日志数据不能超过 8 KB').optional(),
  timestamp: z.string().datetime(),
  stack: z.string().max(4000).optional(),
  pagePath: z.string().trim().max(200).optional(),
  routeParams: z.record(z.string(), z.unknown()).optional()
})

async function getOptionalAccountId(request: FastifyRequest) {
  if (!request.headers.authorization) {
    return undefined
  }

  try {
    await request.server.authenticate(request)
    return request.user.sub
  } catch {
    return undefined
  }
}

export async function registerLogRoutes(app: FastifyInstance) {
  app.post('/v1/logs/error', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request) => {
    const body = clientErrorLogSchema.parse(request.body)
    const accountId = await getOptionalAccountId(request)
    const payload = {
      source: 'miniprogram',
      accountId,
      level: body.level,
      message: body.message,
      data: body.data,
      timestamp: body.timestamp,
      stack: body.stack,
      pagePath: body.pagePath,
      routeParams: body.routeParams
    }

    if (body.level === 'ERROR') {
      app.log.error(payload, 'miniprogram client error report')
    } else {
      app.log.warn(payload, 'miniprogram client log report')
    }

    return success({
      received: true,
      level: body.level,
      message: body.message,
      accountId
    })
  })
}

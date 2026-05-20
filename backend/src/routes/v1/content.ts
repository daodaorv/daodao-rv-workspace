import type { FastifyInstance } from 'fastify'
import { success } from '../../lib/response.js'
import { getPublishedContentPagePayload } from '../admin-content.js'

export async function registerContentRoutes(app: FastifyInstance) {
  app.get('/v1/content/pages/:key', async (request, reply) => {
    const { key } = request.params as { key: string }
    const normalizedKey = key.trim()
    if (!normalizedKey) {
      return reply.status(404).send({ code: 404, message: 'content page not found', data: null })
    }

    const payload = await getPublishedContentPagePayload(app, normalizedKey)
    if (!payload) {
      return reply.status(404).send({ code: 404, message: 'content page not found', data: null })
    }

    return success(payload)
  })
}
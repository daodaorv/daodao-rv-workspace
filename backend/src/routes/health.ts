import type { FastifyInstance } from 'fastify'
import { prisma } from '../lib/prisma.js'
import { success } from '../lib/response.js'

export async function registerHealthRoutes(app: FastifyInstance) {
  app.get('/health', async () => success({ status: 'ok' }))

  app.get('/ready', async (_, reply) => {
    await prisma.$queryRaw`SELECT 1`
    return reply.send(success({ status: 'ready' }))
  })
}

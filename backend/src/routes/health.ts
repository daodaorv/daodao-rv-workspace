import type { FastifyInstance } from 'fastify'
import { prisma } from '../lib/prisma.js'
import { success } from '../lib/response.js'
import { canExposeIsolatedDatabaseIdentity } from './health-identity.js'
import type { AppConfig } from '../config.js'

export { canExposeIsolatedDatabaseIdentity } from './health-identity.js'

export async function registerHealthRoutes(app: FastifyInstance, config: Pick<AppConfig, 'nodeEnv' | 'isolatedTestToken'>) {
  app.get('/health', async () => success({ status: 'ok' }))

  app.get('/ready', async (_, reply) => {
    await prisma.$queryRaw`SELECT 1`
    return reply.send(success({ status: 'ready' }))
  })

  app.get('/ready/identity', async (request, reply) => {
    const token = request.headers['x-isolated-test-token']
    if (!canExposeIsolatedDatabaseIdentity(config, typeof token === 'string' ? token : undefined)) {
      return reply.status(404).send({ code: 404, message: 'not found', data: null })
    }
    const rows = await prisma.$queryRaw<Array<{ databaseName: string }>>`SELECT current_database() AS "databaseName"`
    return reply.send(success({ databaseName: rows[0]?.databaseName ?? '' }))
  })
}

import type { FastifyInstance } from 'fastify'
import { createSession } from '../../src/services/session-service.js'

export async function issueTestCustomerToken(app: FastifyInstance, accountId: string) {
  const account = await app.prisma.account.findUniqueOrThrow({ where: { id: accountId } })
  const session = await createSession(app, { id: account.id, phone: account.phone, userType: account.userType, roles: [] }, 1)
  return session.token
}

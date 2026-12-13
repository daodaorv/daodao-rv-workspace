import type { FastifyInstance } from 'fastify'
import type { Prisma } from '@prisma/client'
import { prisma } from '../lib/prisma.js'
import { createRefreshToken, hashRefreshToken, signAccessToken } from '../lib/auth.js'

export async function createSession(
  app: FastifyInstance,
  account: {
    id: string
    phone: string
    userType: string
    roles: Array<{ id: number; code: string; name: string; type: string }>
  },
  refreshTokenTtlDays: number,
  db: Pick<Prisma.TransactionClient, 'session'> = prisma,
  currentStoreId: string | null = null
) {
  const refreshToken = createRefreshToken()
  const refreshTokenHash = hashRefreshToken(refreshToken)
  const expiresAt = new Date(Date.now() + refreshTokenTtlDays * 24 * 60 * 60 * 1000)

  const session = await db.session.create({
    data: {
      accountId: account.id,
      currentStoreId,
      refreshTokenHash,
      expiresAt
    }
  })

  const token = await signAccessToken(app, {
    sub: account.id,
    sessionId: session.id,
    phone: account.phone,
    userType: account.userType,
    roles: account.roles
  })

  return { token, refreshToken }
}

export async function rotateSession(
  app: FastifyInstance,
  refreshToken: string,
  refreshTokenTtlDays: number
) {
  const refreshTokenHash = hashRefreshToken(refreshToken)
  return prisma.$transaction(async (tx) => {
    const now = new Date()
    const session = await tx.session.findUnique({
      where: { refreshTokenHash },
      include: { account: true }
    })
    if (!session || session.account.status !== 'active') return null
    const revoked = await tx.session.updateMany({
      where: { id: session.id, revokedAt: null, expiresAt: { gt: now } },
      data: { revokedAt: now }
    })
    if (!revoked.count) return null

    return createSession(app, {
      id: session.account.id,
      phone: session.account.phone,
      userType: session.account.userType,
      roles: session.account.roles as Array<{ id: number; code: string; name: string; type: string }>
    }, refreshTokenTtlDays, tx, session.currentStoreId)
  })
}

export async function revokeSession(refreshToken: string) {
  const refreshTokenHash = hashRefreshToken(refreshToken)
  await prisma.session.updateMany({
    where: { refreshTokenHash, revokedAt: null },
    data: { revokedAt: new Date() }
  })
}

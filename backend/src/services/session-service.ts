import type { FastifyInstance } from 'fastify'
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
  refreshTokenTtlDays: number
) {
  const refreshToken = createRefreshToken()
  const refreshTokenHash = hashRefreshToken(refreshToken)
  const expiresAt = new Date(Date.now() + refreshTokenTtlDays * 24 * 60 * 60 * 1000)

  await prisma.session.create({
    data: {
      accountId: account.id,
      refreshTokenHash,
      expiresAt
    }
  })

  const token = await signAccessToken(app, {
    sub: account.id,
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
  const session = await prisma.session.findUnique({
    where: { refreshTokenHash },
    include: { account: true }
  })

  if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now()) {
    return null
  }

  await prisma.session.update({
    where: { id: session.id },
    data: { revokedAt: new Date() }
  })

  return createSession(
    app,
    {
      id: session.account.id,
      phone: session.account.phone,
      userType: session.account.userType,
      roles: session.account.roles as Array<{ id: number; code: string; name: string; type: string }>
    },
    refreshTokenTtlDays
  )
}

export async function revokeSession(refreshToken: string) {
  const refreshTokenHash = hashRefreshToken(refreshToken)
  await prisma.session.updateMany({
    where: { refreshTokenHash, revokedAt: null },
    data: { revokedAt: new Date() }
  })
}

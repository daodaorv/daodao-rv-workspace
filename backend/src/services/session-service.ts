import type { FastifyInstance } from 'fastify'
import type { Prisma } from '@prisma/client'
import { prisma } from '../lib/prisma.js'
import { createRefreshToken, hashRefreshToken, signAccessToken } from '../lib/auth.js'
import { createBusinessHttpError } from '../lib/http-error.js'

const expiredSessionMessage = '会话已失效，请重新登录'

export function requireActiveAccount(status: string | undefined, statusCode = 401) {
  if (status === 'active') return
  if (status === 'disabled') throw createBusinessHttpError(statusCode, '账号已停用，请联系管理员')
  if (status === 'frozen') throw createBusinessHttpError(statusCode, '账号已冻结，请联系管理员')
  throw createBusinessHttpError(statusCode, status ? '账号当前不可用，请联系管理员' : expiredSessionMessage)
}

export async function lockSessionAccount(tx: Prisma.TransactionClient, accountId: string) {
  const [account] = await tx.$queryRaw<Array<{ status: string; userType: string }>>`
    SELECT status, userType FROM Account WHERE id = ${accountId} FOR UPDATE
  `
  return account
}

export async function updateAccountStatus(
  tx: Prisma.TransactionClient,
  accountId: string,
  previousStatus: string,
  status: 'active' | 'disabled' | 'frozen'
) {
  const account = await tx.account.update({ where: { id: accountId }, data: { status } })
  if (status !== 'active' || previousStatus !== 'active') {
    await tx.session.updateMany({ where: { accountId, revokedAt: null }, data: { revokedAt: new Date() } })
  }
  return account
}

export async function authenticateSession(db: Prisma.TransactionClient, accountId: string, sessionId?: string) {
  const [account] = await db.$queryRaw<Array<{ status: string; userType: string; staffScope: string | null; validSessionId: string | null }>>`
    SELECT a.status, a.userType, a.staffScope, s.id AS validSessionId
    FROM Account a
    LEFT JOIN Session s ON s.id = ${sessionId ?? ''} AND s.accountId = a.id
      AND s.revokedAt IS NULL AND s.expiresAt > ${new Date()}
    WHERE a.id = ${accountId}
  `
  requireActiveAccount(account?.status)
  if (!account?.validSessionId) throw createBusinessHttpError(401, expiredSessionMessage)
  return account
}

type SessionAccount = {
  id: string
  phone: string
  userType: string
  roles: Array<{ id: number; code: string; name: string; type: string }>
}

async function insertSession(tx: Prisma.TransactionClient, accountId: string, ttlMs: number, currentStoreId: string | null = null) {
  const refreshToken = createRefreshToken()
  const session = await tx.session.create({
    data: {
      accountId,
      currentStoreId,
      refreshTokenHash: hashRefreshToken(refreshToken),
      expiresAt: new Date(Date.now() + ttlMs)
    }
  })
  return { session, refreshToken }
}

async function issueSession(
  app: FastifyInstance, tx: Prisma.TransactionClient, account: SessionAccount, ttlDays: number, currentStoreId?: string | null
) {
  const { session, refreshToken } = await insertSession(tx, account.id, ttlDays * 24 * 60 * 60 * 1000, currentStoreId)
  const token = await signAccessToken(app, {
    sub: account.id,
    sessionId: session.id,
    phone: account.phone,
    userType: account.userType,
    roles: account.roles
  })
  return { token, refreshToken }
}

export async function createSession(app: FastifyInstance, account: SessionAccount, refreshTokenTtlDays: number, currentStoreId?: string | null) {
  return app.prisma.$transaction(async tx => {
    const current = await lockSessionAccount(tx, account.id)
    requireActiveAccount(current?.status, 403)
    return issueSession(app, tx, account, refreshTokenTtlDays, currentStoreId)
  })
}

export const partnerPortalTtlSeconds = 2 * 60 * 60

export async function createPartnerPortalSession(tx: Prisma.TransactionClient, accountId: string) {
  const { session } = await insertSession(tx, accountId, partnerPortalTtlSeconds * 1000)
  return session.id
}

export async function rotateSession(app: FastifyInstance, refreshToken: string, refreshTokenTtlDays: number, expectedAccountId?: string) {
  const refreshTokenHash = hashRefreshToken(refreshToken)
  const match = await app.prisma.session.findUnique({ where: { refreshTokenHash }, select: { id: true, accountId: true } })
  if (!match || (expectedAccountId && match.accountId !== expectedAccountId)) return null

  return app.prisma.$transaction(async tx => {
    // Read the current account under the same lock used by suspension and login.
    const account = await lockSessionAccount(tx, match.accountId)
    requireActiveAccount(account?.status)
    const now = new Date()
    const revoked = await tx.session.updateMany({
      where: { id: match.id, revokedAt: null, expiresAt: { gt: now } },
      data: { revokedAt: now }
    })
    if (!revoked.count) return null

    const session = await tx.session.findUniqueOrThrow({ where: { id: match.id }, include: { account: true } })
    return issueSession(app, tx, {
      id: session.account.id,
      phone: session.account.phone,
      userType: session.account.userType,
      roles: session.account.roles as SessionAccount['roles']
    }, refreshTokenTtlDays, session.currentStoreId)
  })
}

export async function revokeSession(accountId: string, sessionId: string, tokens: string[]) {
  await prisma.session.updateMany({
    where: { accountId, revokedAt: null, OR: [{ id: sessionId }, ...tokens.map(token => ({ refreshTokenHash: hashRefreshToken(token) }))] },
    data: { revokedAt: new Date() }
  })
}

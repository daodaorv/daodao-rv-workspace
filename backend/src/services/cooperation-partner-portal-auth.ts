import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { cooperationPhoneRequired, hasMainlandMobile } from '../lib/business-phone.js'
import { z } from 'zod'
import { verifyPassword } from '../lib/auth.js'
import { createBusinessHttpError } from '../lib/http-error.js'
import { success } from '../lib/response.js'
import { findActivePartnerBinding } from './cooperation-partner-identity-service.js'
import { requireCooperationExecution } from './cooperation-service-booking.js'
import { authenticateSession, createPartnerPortalSession, lockSessionAccount, requireActiveAccount } from './session-service.js'

declare module 'fastify' {
  interface FastifyRequest {
    cooperationPortalJwtVerify: () => Promise<{ sub: string; partnerId: string; sessionId?: string }>
  }
  interface FastifyReply {
    cooperationPortalJwtSign: (payload: { sub: string; partnerId: string; sessionId: string }) => Promise<string>
  }
}

export async function authenticateCooperationPartnerPortal(app: FastifyInstance, request: FastifyRequest) {
  requireCooperationExecution()
  return authenticateBoundPartnerPortal(app, request)
}

export async function authenticateBoundPartnerPortal(app: FastifyInstance, request: FastifyRequest) {
  const session = await request.cooperationPortalJwtVerify()
  await authenticateSession(app.prisma, session.sub, session.sessionId)
  const partner = await findActivePartnerBinding(app.prisma, session.sub, true)
  if (!partner || partner.id !== session.partnerId) throw createBusinessHttpError(403, '合作方绑定已变更，请重新登录')
  return { ...partner, accountId: session.sub }
}

export async function issueBoundPartnerSession(
  app: FastifyInstance, reply: FastifyReply, accountId: string, source?: { sessionId?: string }
) {
  return app.prisma.$transaction(async tx => {
    const account = await lockSessionAccount(tx, accountId)
    requireActiveAccount(account?.status, source ? 401 : 403)
    if (source) await authenticateSession(tx, accountId, source.sessionId)
    const partner = await findActivePartnerBinding(tx, accountId, true)
    if (!partner || (source && account?.userType === 'staff')) {
      throw createBusinessHttpError(403, source ? '当前账号未绑定有效服务商' : '当前账号未绑定有效合作方')
    }
    const sessionId = await createPartnerPortalSession(tx, accountId)
    const accessToken = await reply.cooperationPortalJwtSign({ sub: accountId, partnerId: partner.id, sessionId })
    return success({ accessToken, partnerName: partner.name })
  })
}

const credentials = z.object({
  phone: z.string().trim().min(1).max(128),
  password: z.string().min(1).max(256)
}).strict()

export async function registerCooperationPartnerPortalLogin(app: FastifyInstance) {
  registerBoundPartnerLogin(app, '/v1/cooperation/partner-portal/login', requireCooperationExecution)
}

export function registerBoundPartnerLogin(app: FastifyInstance, path: string, requireEnabled?: () => void) {
  app.post(path, { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    requireEnabled?.()
    const parsed = credentials.safeParse(request.body)
    if (!parsed.success) throw createBusinessHttpError(400, '请输入有效手机号和密码')
    if (!hasMainlandMobile(parsed.data.phone)) throw createBusinessHttpError(400, cooperationPhoneRequired)
    const account = await app.prisma.account.findUnique({
      where: { phone: parsed.data.phone },
      select: { id: true, passwordHash: true }
    })
    if (!account || !(await verifyPassword(parsed.data.password, account.passwordHash))) {
      throw createBusinessHttpError(401, '账号或密码错误')
    }
    return issueBoundPartnerSession(app, reply, account.id)
  })
}

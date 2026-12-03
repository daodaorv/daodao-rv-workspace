import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { verifyPassword } from '../lib/auth.js'
import { createBusinessHttpError } from '../lib/http-error.js'
import { success } from '../lib/response.js'
import { requireActiveCooperationPartner } from './cooperation-partner-identity-service.js'
import { requireCooperationExecution } from './cooperation-service-booking.js'

declare module 'fastify' {
  interface FastifyRequest {
    cooperationPortalJwtVerify: () => Promise<{ sub: string; partnerId: string }>
  }
  interface FastifyReply {
    cooperationPortalJwtSign: (payload: { sub: string; partnerId: string }) => Promise<string>
  }
}

export async function authenticateCooperationPartnerPortal(app: FastifyInstance, request: FastifyRequest) {
  requireCooperationExecution()
  const session = await request.cooperationPortalJwtVerify()
  const partner = await requireActiveCooperationPartner(app.prisma, session.sub)
  if (partner.id !== session.partnerId) throw createBusinessHttpError(403, '合作方绑定已变更，请重新登录')
  return { ...partner, accountId: session.sub }
}

const credentials = z.object({
  phone: z.string().trim().min(1).max(128),
  password: z.string().min(1).max(256)
}).strict()

export async function registerCooperationPartnerPortalLogin(app: FastifyInstance) {
  app.post('/v1/cooperation/partner-portal/login', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    requireCooperationExecution()
    const parsed = credentials.safeParse(request.body)
    if (!parsed.success) throw createBusinessHttpError(400, '请填写账号和密码')
    const account = await app.prisma.account.findUnique({
      where: { phone: parsed.data.phone },
      select: { id: true, passwordHash: true }
    })
    if (!account || !(await verifyPassword(parsed.data.password, account.passwordHash))) {
      throw createBusinessHttpError(401, '账号或密码错误')
    }
    const partner = await requireActiveCooperationPartner(app.prisma, account.id)
    const accessToken = await reply.cooperationPortalJwtSign({ sub: account.id, partnerId: partner.id })
    return success({ accessToken, partnerName: partner.name })
  })
}

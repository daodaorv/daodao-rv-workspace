import { createHmac } from 'node:crypto'
import { createBusinessHttpError } from '../lib/http-error.js'
import { authenticateSession, partnerPortalTtlSeconds } from '../services/session-service.js'
import fp from 'fastify-plugin'
import fastifyJwt from '@fastify/jwt'

export default fp(async function authPlugin(app, options: { jwtSecret: string }) {
  await app.register(fastifyJwt, { secret: options.jwtSecret, sign: { algorithm: 'HS256' }, verify: { algorithms: ['HS256'] } })
  await app.register(fastifyJwt, {
    namespace: 'cooperationPortal',
    decoratorName: 'cooperationPortalUser',
    secret: createHmac('sha256', options.jwtSecret).update('cooperation-partner-portal').digest(),
    verify: { algorithms: ['HS256'] },
    sign: { algorithm: 'HS256', expiresIn: partnerPortalTtlSeconds }
  })

  app.decorate('authenticate', async function authenticate(request: import('fastify').FastifyRequest) {
    await request.jwtVerify()
    const { sub, sessionId, userType } = request.user
    if (['pc_admin', 'mobile_admin'].includes(userType)) throw createBusinessHttpError(401, '请使用统一员工账号重新登录')
    const account = await authenticateSession(app.prisma, sub, sessionId)
    if (account.userType !== userType) throw createBusinessHttpError(401, '会话已失效，请重新登录')
    if (userType === 'staff') request.user.staffScope = account.staffScope
  })
})

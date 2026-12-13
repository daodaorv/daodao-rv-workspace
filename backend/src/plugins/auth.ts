import { createHmac } from 'node:crypto'
import { createBusinessHttpError } from '../lib/http-error.js'
import fp from 'fastify-plugin'
import fastifyJwt from '@fastify/jwt'

export default fp(async function authPlugin(app, options: { jwtSecret: string }) {
  await app.register(fastifyJwt, { secret: options.jwtSecret })
  await app.register(fastifyJwt, {
    namespace: 'cooperationPortal',
    decoratorName: 'cooperationPortalUser',
    secret: createHmac('sha256', options.jwtSecret).update('cooperation-partner-portal').digest(),
    sign: { expiresIn: '2h' }
  })

  app.decorate('authenticate', async function authenticate(request: import('fastify').FastifyRequest) {
    await request.jwtVerify()
    if (['pc_admin', 'mobile_admin'].includes(request.user.userType)) throw createBusinessHttpError(401, '请使用统一员工账号重新登录')
    if (request.user.userType === 'staff') {
      const { sub, sessionId } = request.user
      if (!sessionId) throw createBusinessHttpError(401, '员工会话已失效，请重新登录')
      const session = await app.prisma.session.findFirst({
        where: { id: sessionId, accountId: sub, revokedAt: null, expiresAt: { gt: new Date() },
          account: { status: 'active', userType: 'staff' } },
        select: { account: { select: { staffScope: true } } }
      })
      if (!session) throw createBusinessHttpError(401, '员工会话已失效，请重新登录')
      request.user.staffScope = session.account.staffScope
    }
  })
})

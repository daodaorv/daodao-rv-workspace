import { createHmac } from 'node:crypto'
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
  })
})

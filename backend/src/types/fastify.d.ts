import type { PrismaClient } from '@prisma/client'
import '@fastify/jwt'
import 'fastify'

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: import('fastify').FastifyRequest) => Promise<void>
    prisma: PrismaClient
  }
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: {
      sub: string
      sessionId?: string
      phone: string
      userType: string
      roles: Array<{ id: number; code: string; name: string; type: string }>
    }
    user: {
      staffScope?: string | null
      sub: string
      sessionId?: string
      phone: string
      userType: string
      roles: Array<{ id: number; code: string; name: string; type: string }>
    }
  }
}

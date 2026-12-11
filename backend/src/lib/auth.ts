import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import type { FastifyInstance } from 'fastify'

export function hashRefreshToken(token: string) {
  return crypto.createHash('sha256').update(token).digest('hex')
}

export function createRefreshToken() {
  return crypto.randomUUID()
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 10)
}

export async function verifyPassword(password: string, passwordHash: string) {
  return bcrypt.compare(password, passwordHash)
}

export async function signAccessToken(
  app: FastifyInstance,
  payload: {
    sub: string
    sessionId?: string
    phone: string
    userType: string
    roles: Array<{ id: number; code: string; name: string; type: string }>
  }
) {
  return app.jwt.sign(payload, { expiresIn: '15m' })
}

import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import { findAccountById, toUserPayload, updateProfile } from '../../services/account-service.js'
import { getWalletSummary } from '../../services/wallet-service.js'

const updateProfileSchema = z.object({
  nickname: z.string().min(2).max(20).optional(),
  avatarAssetId: z.string().trim().min(1).nullable().optional(),
  gender: z.number().int().min(0).max(2).nullable().optional()
}).strict()

export async function registerUserRoutes(app: FastifyInstance) {
  app.get('/v1/users/profile', { preHandler: [app.authenticate] }, async (request, reply) => {
    const account = await findAccountById(request.user.sub)
    if (!account) {
      return reply.status(404).send({ code: 404, message: '用户不存在', data: null })
    }
    return success(await toUserPayload(account, request.user.sessionId))
  })

  app.put('/v1/users/profile', { preHandler: [app.authenticate] }, async (request, reply) => {
    const body = updateProfileSchema.parse(request.body)
    const account = await updateProfile(request.user.sub, body)
    if (!account) {
      return reply.status(404).send({ code: 404, message: '用户不存在', data: null })
    }
    return success(await toUserPayload(account, request.user.sessionId))
  })

  app.get('/v1/users/wallet', { preHandler: [app.authenticate] }, async (request, reply) => {
    const account = await findAccountById(request.user.sub)
    if (!account) {
      return reply.status(404).send({ code: 404, message: '用户不存在', data: null })
    }
    const summary = await getWalletSummary(request.user.sub)
    if (!summary) {
      return reply.status(404).send({ code: 404, message: '用户不存在', data: null })
    }
    return success(summary)
  })
}

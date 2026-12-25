import { secureKey, openWechatMessage } from '../services/wechat-secure-message.js'
import { receiveMediaResult } from '../services/community-check.js'
import type { FastifyInstance } from 'fastify'
import {
  parseWechatTextEvent,
  receiveWechatText,
  verifyWechatCallback,
  WechatCustomerError
} from '../services/wechat-customer-channel.js'
import { BusinessHttpError, publicErrorMessage } from '../lib/http-error.js'

import { openCredential } from '../services/reception-settings.js'

const CALLBACK_PATH = '/api/integrations/wechat/customer-message'
// The existing production /api/ proxy removes that prefix before forwarding.
const PROXIED_CALLBACK_PATH = '/integrations/wechat/customer-message'

function callbackErrorPayload(status: number, error: unknown) {
  return {
    code: status,
    message:
      error instanceof WechatCustomerError || error instanceof BusinessHttpError
        ? error.message
        : publicErrorMessage(status),
    data: null
  }
}

export async function registerWechatCustomerMessageRoutes(app: FastifyInstance) {
  await app.register(async (scope) => {
    scope.addContentTypeParser('application/json', { parseAs: 'string' }, (_request, body, done) =>
      done(null, body)
    )

    async function resolveConfig(params: unknown) {
      const id = (params as { channelAccountId?: string }).channelAccountId
      if (!id) throw new WechatCustomerError(404, '渠道不存在')
      const row = await scope.prisma.receptionChannelAccount.findUnique({ where: { id } })
      if (!row || row.channel !== 'wechat' || row.mode !== 'native')
        throw new WechatCustomerError(404, '渠道不存在')
      return { row, token: openCredential(row.encryptedToken, id + ':token') }
    }
    for (const path of [CALLBACK_PATH + '/:channelAccountId', PROXIED_CALLBACK_PATH + '/:channelAccountId']) {
      scope.get(path, async (request, reply) => {
        try {
          const query = request.query as Record<string, unknown>
          const config = await resolveConfig(request.params)
          secureKey(config.row.appId)
          verifyWechatCallback(query, config.token)
          if (typeof query.echostr !== 'string' || query.echostr.length > 256)
            throw new WechatCustomerError(400, '缺少有效的回调校验内容')
          await scope.prisma.receptionChannelAccount.updateMany({
            where: { id: config.row.id, version: config.row.version },
            data: { callbackVerifiedAt: new Date() }
          })
          return reply.type('text/plain; charset=utf-8').send(query.echostr)
        } catch (error) {
          const status =
            error instanceof WechatCustomerError || error instanceof BusinessHttpError
              ? error.statusCode
              : 500
          return reply.code(status).send(callbackErrorPayload(status, error))
        }
      })

      scope.post(path, { bodyLimit: 16384 }, async (request, reply) => {
        try {
          const config = await resolveConfig(request.params)
          const query = request.query as Record<string, unknown>
          const key = secureKey(config.row.appId)
          if (!key) verifyWechatCallback(query, config.token)
          if (!config.row.enabled) throw new WechatCustomerError(409, '渠道尚未启用')
          if (typeof request.body !== 'string') throw new WechatCustomerError(415, '须使用 JSON 回调')
          const raw = key
            ? openWechatMessage(request.body, query, config.row.appId, config.token, key)
            : request.body
          const event = parseWechatTextEvent(raw)
          if (key && !event) await receiveMediaResult(scope.prisma, config.row, JSON.parse(raw))
          if (event) await receiveWechatText(scope, event, config.row.id)
          return reply.type('text/plain; charset=utf-8').send('success')
        } catch (error) {
          const status =
            error instanceof WechatCustomerError || error instanceof BusinessHttpError
              ? error.statusCode
              : 500
          request.log.error({ err: error }, 'WeChat customer callback failed')
          return reply.code(status).send(callbackErrorPayload(status, error))
        }
      })
    }
  })
}

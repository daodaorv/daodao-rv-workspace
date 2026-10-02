import type { FastifyInstance } from 'fastify'
import { parseWechatTextEvent, receiveWechatText, verifyWechatCallback, WechatCustomerError } from '../services/wechat-customer-channel.js'
import { publicErrorMessage } from '../lib/http-error.js'

const CALLBACK_PATH = '/api/integrations/wechat/customer-message'
// The existing production /api/ proxy removes that prefix before forwarding.
const PROXIED_CALLBACK_PATH = '/integrations/wechat/customer-message'

function callbackErrorPayload(status: number, error: unknown) {
  return {
    code: status,
    message: error instanceof WechatCustomerError ? error.message : publicErrorMessage(status),
    data: null
  }
}

export async function registerWechatCustomerMessageRoutes(app: FastifyInstance) {
  await app.register(async (scope) => {
    scope.addContentTypeParser('application/json', { parseAs: 'string' }, (_request, body, done) => done(null, body))

    for (const path of [CALLBACK_PATH, PROXIED_CALLBACK_PATH]) {
      scope.get(path, async (request, reply) => {
        try {
          const query = request.query as Record<string, unknown>
          verifyWechatCallback(query)
          if (typeof query.echostr !== 'string' || query.echostr.length > 256) throw new WechatCustomerError(400, 'missing echostr')
          return reply.type('text/plain; charset=utf-8').send(query.echostr)
        } catch (error) {
          const status = error instanceof WechatCustomerError ? error.statusCode : 500
          return reply.code(status).send(callbackErrorPayload(status, error))
        }
      })

      scope.post(path, { bodyLimit: 16384 }, async (request, reply) => {
        try {
          verifyWechatCallback(request.query as Record<string, unknown>)
          if (typeof request.body !== 'string') throw new WechatCustomerError(415, 'JSON plaintext callback required')
          const event = parseWechatTextEvent(request.body)
          if (event) await receiveWechatText(scope, event)
          return reply.type('text/plain; charset=utf-8').send('success')
        } catch (error) {
          const status = error instanceof WechatCustomerError ? error.statusCode : 500
          request.log.error({ err: error }, 'WeChat customer callback failed')
          return reply.code(status).send(callbackErrorPayload(status, error))
        }
      })
    }
  })
}

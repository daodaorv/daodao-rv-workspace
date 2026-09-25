import type { FastifyInstance } from 'fastify'
import { parseWechatTextEvent, receiveWechatText, verifyWechatCallback, WechatCustomerError } from '../services/wechat-customer-channel.js'

const CALLBACK_PATH = '/api/integrations/wechat/customer-message'

export async function registerWechatCustomerMessageRoutes(app: FastifyInstance) {
  await app.register(async (scope) => {
    scope.addContentTypeParser('application/json', { parseAs: 'string' }, (_request, body, done) => done(null, body))

    scope.get(CALLBACK_PATH, async (request, reply) => {
      try {
        const query = request.query as Record<string, unknown>
        verifyWechatCallback(query)
        if (typeof query.echostr !== 'string' || query.echostr.length > 256) throw new WechatCustomerError(400, 'missing echostr')
        return reply.type('text/plain; charset=utf-8').send(query.echostr)
      } catch (error) {
        const status = error instanceof WechatCustomerError ? error.statusCode : 500
        return reply.code(status).send({ error: error instanceof Error ? error.message : 'callback failed' })
      }
    })

    scope.post(CALLBACK_PATH, { bodyLimit: 16384 }, async (request, reply) => {
      try {
        verifyWechatCallback(request.query as Record<string, unknown>)
        if (typeof request.body !== 'string') throw new WechatCustomerError(415, 'JSON plaintext callback required')
        const event = parseWechatTextEvent(request.body)
        if (event) await receiveWechatText(scope, event)
        return reply.type('text/plain; charset=utf-8').send('success')
      } catch (error) {
        const status = error instanceof WechatCustomerError ? error.statusCode : 500
        request.log.error({ err: error }, 'WeChat customer callback failed')
        return reply.code(status).send({ error: error instanceof Error ? error.message : 'callback failed' })
      }
    })
  })
}

import type { FastifyInstance } from 'fastify'
import { alipayConfig, decodeAlipayNotification, decodeWechatNotification, wechatConfig } from '../services/online-payment-gateway.js'
import { settleOnlinePayment } from '../services/online-payment-service.js'

export async function registerPaymentNotifications(app: FastifyInstance) {
  await app.register(async (scope) => {
    // Encapsulated parser: signature verification must use the original UTF-8 body.
    scope.removeContentTypeParser('application/json')
    scope.addContentTypeParser(['application/json', 'application/x-www-form-urlencoded'], { parseAs: 'string', bodyLimit: 65536 }, (_request, body, done) => done(null, body))
    scope.post('/api/v1/payments/notify/wechat', { config: { rateLimit: { max: 300, timeWindow: '1 minute', keyGenerator: (request: { ip: string }) => `callback-ip:${request.ip}` } } }, async (request, reply) => {
      try {
        if (typeof request.body !== 'string') throw new Error('invalid body')
        const notice = decodeWechatNotification(await wechatConfig(), request.headers, request.body)
        await settleOnlinePayment(notice)
        return reply.code(204).send()
      } catch {
        request.log.warn('微信支付通知未完成验签或入账，等待渠道重试及财务核查')
        return reply.code(500).send({ code: 'FAIL', message: '支付通知处理失败' })
      }
    })
    scope.post('/api/v1/payments/notify/alipay', { config: { rateLimit: { max: 300, timeWindow: '1 minute', keyGenerator: (request: { ip: string }) => `callback-ip:${request.ip}` } } }, async (request, reply) => {
      try {
        if (typeof request.body !== 'string') throw new Error('invalid body')
        const notice = decodeAlipayNotification(await alipayConfig(), request.body)
        if (notice) await settleOnlinePayment(notice)
        return reply.type('text/plain').send('success')
      } catch {
        request.log.warn('支付宝通知未完成验签或入账，等待渠道重试及财务核查')
        return reply.code(500).type('text/plain').send('failure')
      }
    })
  })
}

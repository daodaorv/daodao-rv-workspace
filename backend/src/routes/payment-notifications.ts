import type { FastifyInstance } from 'fastify'
import { alipayConfig, decodeAlipayNotification, decodeAlipayRefundNotification, decodeWechatNotification, decodeWechatRefundNotification, decodeWechatTransferNotification, parseAlipayForm, wechatConfig } from '../services/online-payment-gateway.js'
import { settleOnlinePayment, settleOnlineRefund } from '../services/online-payment-service.js'
import { settleUnifiedBusinessPayment, settleUnifiedBusinessRefund } from '../services/unified-business-payment-service.js'
import { settleTourRefund } from '../services/tour-refund-service.js'
import { settleCampsiteRefund } from '../services/campsite-refund-service.js'
import { settleWalletWechatTransfer } from '../services/wechat-transfer-service.js'

async function settlePaymentNotice(notice: Parameters<typeof settleOnlinePayment>[0]) {
  if (await settleUnifiedBusinessPayment(notice)) return
  await settleOnlinePayment(notice)
}

async function settleRefundNotice(notice: Parameters<typeof settleOnlineRefund>[0]) {
  if (await settleTourRefund(notice)) return
  if (await settleCampsiteRefund(notice)) return
  if (await settleUnifiedBusinessRefund(notice)) return
  await settleOnlineRefund(notice)
}

export async function registerPaymentNotifications(app: FastifyInstance) {
  await app.register(async (scope) => {
    // Encapsulated parser: signature verification must use the original UTF-8 body.
    scope.removeContentTypeParser('application/json')
    scope.addContentTypeParser(['application/json', 'application/x-www-form-urlencoded'], { parseAs: 'string', bodyLimit: 65536 }, (_request, body, done) => done(null, body))
    scope.post('/api/v1/payments/notify/wechat', { config: { rateLimit: { max: 300, timeWindow: '1 minute', keyGenerator: (request: { ip: string }) => `callback-ip:${request.ip}` } } }, async (request, reply) => {
      try {
        if (typeof request.body !== 'string') throw new Error('invalid body')
        const notice = decodeWechatNotification(await wechatConfig(), request.headers, request.body)
        await settlePaymentNotice(notice)
        return reply.code(204).send()
      } catch {
        request.log.warn('微信支付通知未完成验签或入账，等待渠道重试及财务核查')
        return reply.code(500).send({ code: 'FAIL', message: '支付通知处理失败' })
      }
    })
    scope.post('/api/v1/payments/notify/alipay', { config: { rateLimit: { max: 300, timeWindow: '1 minute', keyGenerator: (request: { ip: string }) => `callback-ip:${request.ip}` } } }, async (request, reply) => {
      try {
        if (typeof request.body !== 'string') throw new Error('invalid body')
        const config = await alipayConfig()
        const fields = parseAlipayForm(request.body)
        if (fields.refund_fee || fields.out_request_no || fields.out_biz_no) {
          const refundNotice = decodeAlipayRefundNotification(config, request.body)
          if (refundNotice) await settleRefundNotice(refundNotice)
        } else {
          const notice = decodeAlipayNotification(config, request.body)
          if (notice) await settlePaymentNotice(notice)
        }
        return reply.type('text/plain').send('success')
      } catch {
        request.log.warn('支付宝通知未完成验签或入账，等待渠道重试及财务核查')
        return reply.code(500).type('text/plain').send('failure')
      }
    })
    scope.post('/api/v1/refunds/notify/wechat', { config: { rateLimit: { max: 300, timeWindow: '1 minute', keyGenerator: (request: { ip: string }) => `callback-ip:${request.ip}` } } }, async (request, reply) => {
      try {
        if (typeof request.body !== 'string') throw new Error('invalid body')
        const notice = decodeWechatRefundNotification(await wechatConfig(), request.headers, request.body)
        await settleRefundNotice(notice)
        return reply.code(204).send()
      } catch {
        request.log.warn('微信退款通知未完成验签或入账，等待渠道重试及主动查询')
        return reply.code(500).send({ code: 'FAIL', message: '退款通知处理失败' })
      }
    })
    // 支付宝退款结果沿用交易异步通知地址；该显式别名用于本地/代理路由统一，仍使用支付宝 RSA2 原始表单验签。
    scope.post('/api/v1/refunds/notify/alipay', { config: { rateLimit: { max: 300, timeWindow: '1 minute', keyGenerator: (request: { ip: string }) => `callback-ip:${request.ip}` } } }, async (request, reply) => {
      try {
        if (typeof request.body !== 'string') throw new Error('invalid body')
        const notice = decodeAlipayRefundNotification(await alipayConfig(), request.body)
        if (notice) await settleRefundNotice(notice)
        return reply.type('text/plain').send('success')
      } catch {
        request.log.warn('支付宝退款通知未完成验签或入账，等待渠道重试及主动查询')
        return reply.code(500).type('text/plain').send('failure')
      }
    })
    scope.post('/api/v1/wallet/transfers/notify/wechat', { config: { rateLimit: { max: 300, timeWindow: '1 minute', keyGenerator: (request: { ip: string }) => `callback-ip:${request.ip}` } } }, async (request, reply) => {
      try {
        if (typeof request.body !== 'string') throw new Error('invalid body')
        const notice = decodeWechatTransferNotification(await wechatConfig(), request.headers, request.body)
        await settleWalletWechatTransfer(notice)
        return reply.code(204).send()
      } catch {
        request.log.warn('微信商家转账通知未完成验签或入账，等待渠道重试及主动查询')
        return reply.code(500).send({ code: 'FAIL', message: '转账通知处理失败' })
      }
    })
  })
}

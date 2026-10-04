import { describe, expect, it } from 'vitest'
import { alipayAmountToCents, httpsCallback } from '../src/services/online-payment-gateway.js'

describe('渠道退款网关契约', () => {
  it('只接受无查询参数的 HTTPS 退款回调地址', () => {
    expect(httpsCallback('https://pay.example.com/api/v1/refunds/notify/wechat', 'wechat', 'refund')).toBe('https://pay.example.com/api/v1/refunds/notify/wechat')
    expect(() => httpsCallback('http://pay.example.com/api/v1/refunds/notify/wechat', 'wechat', 'refund')).toThrow()
    expect(() => httpsCallback('https://pay.example.com/api/v1/payments/notify/wechat', 'wechat', 'refund')).toThrow()
    expect(() => httpsCallback('https://pay.example.com/api/v1/refunds/notify/wechat?env=test', 'wechat', 'refund')).toThrow()
  })

  it('只接受钱包商家转账专用回调地址', () => {
    expect(httpsCallback('https://pay.example.com/api/v1/wallet/transfers/notify/wechat', 'wechat', 'transfer')).toBe('https://pay.example.com/api/v1/wallet/transfers/notify/wechat')
    expect(() => httpsCallback('https://pay.example.com/api/v1/refunds/notify/wechat', 'wechat', 'transfer')).toThrow()
  })

  it('支付宝退款金额按分转换并拒绝浮点精度和科学计数法', () => {
    expect(alipayAmountToCents('10')).toBe(1000)
    expect(alipayAmountToCents('10.50')).toBe(1050)
    expect(() => alipayAmountToCents('1e2')).toThrow()
    expect(() => alipayAmountToCents('1.001')).toThrow()
  })
})

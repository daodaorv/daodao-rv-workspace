import { describe, expect, it } from 'vitest'
import { buildAliyunSmsRequest, buildWechatSubscribePayload } from '../src/services/notification-service.js'

describe('notification channel delivery helpers', () => {
  it('builds an Aliyun SMS RPC request with RFC3986 signature material', () => {
    const url = buildAliyunSmsRequest({
      accessKeyId: 'test-access-key',
      accessKeySecret: 'test-secret',
      phoneNumbers: '13800000000',
      signName: '叨叨房车',
      templateCode: 'SMS_100000001',
      templateParam: { orderNo: 'DD-001' }
    })
    const parsed = new URL(url)
    expect(parsed.hostname).toBe('dysmsapi.aliyuncs.com')
    expect(parsed.searchParams.get('Action')).toBe('SendSms')
    expect(parsed.searchParams.get('AccessKeyId')).toBe('test-access-key')
    expect(parsed.searchParams.get('Signature')).toBeTruthy()
    expect(parsed.searchParams.get('TemplateParam')).toContain('DD-001')
  })

  it('normalizes WeChat subscribe data and rejects an empty recipient', () => {
    expect(buildWechatSubscribePayload({
      openid: 'openid-1',
      templateId: 'template-1',
      data: { thing1: '退款处理中', amount2: '10.00 元' },
      page: 'pages/orders/detail?id=1'
    })).toEqual({
      touser: 'openid-1',
      template_id: 'template-1',
      page: 'pages/orders/detail?id=1',
      data: {
        thing1: { value: '退款处理中' },
        amount2: { value: '10.00 元' }
      }
    })
    expect(() => buildWechatSubscribePayload({ openid: '', templateId: 'template-1', data: { thing1: 'x' } })).toThrow('openid')
    expect(() => buildWechatSubscribePayload({ openid: 'openid-1', templateId: 'template-1', data: {} })).toThrow('data')
  })
})

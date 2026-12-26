import { describe, expect, it, vi } from 'vitest'
import { buildAliyunSmsRequest, buildWechatSubscribePayload, sendVerificationCodeSms } from '../src/services/notification-service.js'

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

it.each(['https://127.0.0.1', 'https://169.254.169.254', 'http://dysmsapi.aliyuncs.com', 'https://dysmsapi.aliyuncs.com.example.org', 'https://user@dysmsapi.aliyuncs.com', 'https://dysmsapi.aliyuncs.com:443', 'https://dysmsapi.aliyuncs.com/?q=1', 'https://dysmsapi.aliyuncs.com/#x', 'https://dysmsapi.aliyuncs.com/send'])('rejects SMS endpoint %s', endpoint => {
  expect(() => buildAliyunSmsRequest({ endpoint, accessKeyId: 'test', accessKeySecret: 'test', phoneNumbers: 'test', signName: '测试', templateCode: 'test' })).toThrow('阿里云短信官方')
})

it('uses the signed GET request with redirects disabled offline', async () => {
  const fetchMock = vi.fn().mockResolvedValue(Response.json({ Code: 'OK' }))
  vi.stubGlobal('fetch', fetchMock)
  for (const key of ['ALIYUN_SMS_ACCESS_KEY_ID', 'ALIYUN_SMS_ACCESS_KEY_SECRET', 'ALIYUN_SMS_VERIFICATION_TEMPLATE']) vi.stubEnv(key, 'test')
  try {
    const db = { systemConfig: { findUnique: async () => ({ value: { smsEnabled: true, smsSignName: '测试', smsApiEndpoint: 'https://dysmsapi.cn-hangzhou.aliyuncs.com/' } }) } } as unknown as Parameters<typeof sendVerificationCodeSms>[0]
    await sendVerificationCodeSms(db, '13800000000', '123456', 'login')
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/dysmsapi\.cn-hangzhou\.aliyuncs\.com\/\?/), expect.objectContaining({ method: 'GET', redirect: 'error' }))
  } finally {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  }
})

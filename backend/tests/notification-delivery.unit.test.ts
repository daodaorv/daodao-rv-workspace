import { describe, expect, it, vi } from 'vitest'
import { buildAliyunSmsRequest, buildWechatSubscribePayload, deliverNotificationChannel, sendVerificationCodeSms } from '../src/services/notification-service.js'
import { normalizeSystemSettingConfig } from '../src/services/system-settings-service.js'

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

it.each([true, false])('isolates a legacy SMS endpoint without interrupting WeChat when smsEnabled is %s', async smsEnabled => {
  const channels = {
    smsSignName: '测试', smsTemplateOrderCreated: 'order-template',
    wechatSubscribeEnabled: true, wechatSubscribeAppId: `wx-legacy-${smsEnabled}`,
    wechatSubscribeTemplateOrderStatus: 'order-status', wechatSubscribeTemplateRefundProgress: 'refund-status',
    customerServiceEnabled: true, customerServiceAccountId: 'customer', customerServiceWebhookUrl: 'https://example.com/customer'
  }
  const value = Object.freeze({ ...channels, smsEnabled, smsApiEndpoint: 'https://example.com/test/sms/send' })
  const db = { systemConfig: { findUnique: async () => ({ value }) } } as unknown as Parameters<typeof sendVerificationCodeSms>[0]
  const fetchMock = vi.fn().mockResolvedValueOnce(Response.json({ access_token: 'offline' })).mockResolvedValueOnce(Response.json({ errcode: 0 }))
  vi.stubGlobal('fetch', fetchMock)
  for (const key of ['WECHAT_MINIPROGRAM_APP_SECRET', 'ALIYUN_SMS_ACCESS_KEY_ID', 'ALIYUN_SMS_ACCESS_KEY_SECRET', 'ALIYUN_SMS_VERIFICATION_TEMPLATE']) vi.stubEnv(key, 'test')
  try {
    expect(normalizeSystemSettingConfig('notification', value)).toMatchObject({ ...channels, smsEnabled: false, smsApiEndpoint: '' })
    await expect(sendVerificationCodeSms(db, '13800000000', '123456', 'login')).rejects.toThrow('短信通知未启用')
    expect(fetchMock).not.toHaveBeenCalled()
    await deliverNotificationChannel(db, {
      id: 'offline', channel: 'wechat_subscribe', type: 'order_created', recipientAccountId: null, storeId: null,
      status: 'pending', sentAt: null, title: '订单', content: '通知', metadata: { openid: 'recipient', wechatData: { thing1: '订单已创建' } }
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls.map(([url]) => new URL(url).hostname)).toEqual(['api.weixin.qq.com', 'api.weixin.qq.com'])
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ touser: 'recipient', template_id: 'order-status' })
  } finally {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  }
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

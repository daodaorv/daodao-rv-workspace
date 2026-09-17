import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { JunziqianClient, probeJunziqian, signJunziqianRequest, verifyJunziqianCallback } from '../src/services/junziqian-client.js'

const credentials = { appKey: 'test-key', appSecret: 'test-secret-not-real' }
const jsonResponse = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })

describe('君子签沙箱协议', () => {
  it('使用文档规定的字段顺序、毫秒时间戳与 SHA256', () => {
    const nonce = '0123456789abcdef0123456789abcdef'
    const signed = signJunziqianRequest(credentials, 1700000000000, nonce)
    expect(signed.sign).toBe(createHash('sha256').update('nonce0123456789abcdef0123456789abcdefts1700000000000app_keytest-keyapp_secrettest-secret-not-real').digest('hex'))
    expect(signed).toMatchObject({ ts: '1700000000000', nonce, app_key: 'test-key', encry_method: 'sha256' })
    expect(JSON.stringify(signed)).not.toContain(credentials.appSecret)
    expect(signJunziqianRequest(credentials).nonce).not.toBe(signJunziqianRequest(credentials).nonce)
  })

  it('禁止生产、任意主机、缺失凭证和无效签名参数', () => {
    for (const serviceUrl of ['http://api.sandbox.junziqian.com', 'https://api.junziqian.com', 'https://attacker.test', 'https://api.sandbox.junziqian.com/path']) {
      expect(() => new JunziqianClient(credentials, { serviceUrl })).toThrow('SANDBOX_ONLY')
    }
    expect(() => new JunziqianClient({ ...credentials, appSecret: '' })).toThrow('MISSING_CREDENTIALS')
    expect(() => signJunziqianRequest(credentials, NaN)).toThrow('INVALID_SIGNATURE_INPUT')
    expect(() => signJunziqianRequest(credentials, 1700000000000, 'bad')).toThrow('INVALID_SIGNATURE_INPUT')
  })

  it('使用表单且不跟随重定向、不在 URL 中放凭证', async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ success: true }))
    await new JunziqianClient(credentials, { fetch: transport }).ping()
    const [url, init] = transport.mock.calls[0]!
    expect(url).toBe('https://api.sandbox.junziqian.com/v2/ping')
    expect(init?.redirect).toBe('error')
    expect(init?.method).toBe('POST')
    expect(init?.body).toBeInstanceOf(URLSearchParams)
    expect(String(init?.body)).not.toContain(credentials.appSecret)
  })

  it('鉴权和企业审核分别报告，不启用签署', async () => {
    const transport = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ success: true }))
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { status: 1, msg: '已通过' } }))
    const result = await probeJunziqian(credentials, 'test@example.test', { fetch: transport })
    expect(result).toMatchObject({ connectivity: 'passed', organization: 'approved', signingEnabled: false, errorCode: null })
    expect(String(transport.mock.calls[1]?.[1]?.body)).toContain('emailOrMobile=test%40example.test')
    expect(JSON.stringify(result)).not.toContain('test@example.test')
  })

  it.each([0, 1, 2, 3, 4] as const)('整份合同状态 %s 不混同单方签约回调', async status => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ success: true, data: status }))
    expect(await new JunziqianClient(credentials, { fetch: transport }).contractStatus('APL123')).toBe(status)
    expect(String(transport.mock.calls[0]?.[1]?.body)).not.toContain('identityCard')
  })

  it('拒绝非布尔成功、未知状态、网络异常和非 JSON', async () => {
    for (const envelope of [{ success: 'true', data: 1 }, { success: true, data: 99 }, [], null]) {
      const transport = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(envelope))
      await expect(new JunziqianClient(credentials, { fetch: transport }).contractStatus('APL123')).rejects.toThrow()
    }
    const transport = vi.fn<typeof fetch>().mockRejectedValue(new Error('sensitive network payload'))
    await expect(new JunziqianClient(credentials, { fetch: transport }).ping()).rejects.toThrow('TRANSPORT_OR_RESPONSE_ERROR')
    const invalidJson = vi.fn<typeof fetch>().mockResolvedValue(new Response('<html>private</html>'))
    await expect(new JunziqianClient(credentials, { fetch: invalidJson }).ping()).rejects.toThrow('TRANSPORT_OR_RESPONSE_ERROR')
  })

  it('错误消息及未知错误码不泄露供应商原文、不自动重试', async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ success: false, resultCode: credentials.appSecret, msg: '身份证号和手机号' }))
    const result = await probeJunziqian(credentials, '', { fetch: transport })
    expect(result.errorCode).toBe('PROVIDER_REJECTED')
    expect(JSON.stringify(result)).not.toContain(credentials.appSecret)
    expect(JSON.stringify(result)).not.toContain('身份证号')
    expect(transport).toHaveBeenCalledTimes(1)
  })

  it('企业认证失败不抹掉已通过的鉴权证据', async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(jsonResponse({ success: true }))
      .mockResolvedValueOnce(jsonResponse({ success: false, resultCode: 'ACCOUNT_NOT_EXISTS' }))
    expect(await probeJunziqian(credentials, 'test@example.test', { fetch: transport }))
      .toMatchObject({ connectivity: 'passed', organization: 'unchecked', errorCode: 'ACCOUNT_NOT_EXISTS', signingEnabled: false })
  })

  it('回调按原始 data 字符串验 SHA1，允许重放进入后续持久化去重层', () => {
    const callback = { method: 'sign.status', version: '1.0.0', data: '{ "applyNo": "APL123", "signStatus": 1 }', timestamp: '1700000000000', appkey: credentials.appKey, sign: '' }
    callback.sign = createHash('sha1').update(`data${callback.data}methodsign.statusversion1.0.0timestamp1700000000000appKeytest-keyappSecrettest-secret-not-real`).digest('hex')
    expect(verifyJunziqianCallback(callback, credentials)).toBe(true)
    expect(verifyJunziqianCallback({ ...callback, data: JSON.stringify(JSON.parse(callback.data)) }, credentials)).toBe(false)
    expect(verifyJunziqianCallback({ ...callback, appkey: 'other' }, credentials)).toBe(false)
    expect(verifyJunziqianCallback({ ...callback, sign: '00' }, credentials)).toBe(false)
    expect(verifyJunziqianCallback({ ...callback, extra: 'x' }, credentials)).toBe(false)
    expect(verifyJunziqianCallback({ ...callback, timestamp: '1700000000' }, credentials)).toBe(false)
  })
})

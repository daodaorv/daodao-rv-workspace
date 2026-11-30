import Fastify from 'fastify'
import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { notifyWecomReception, receptionMarkdown } from '../src/services/wecom-reception-notifier.js'
import { sealCredential } from '../src/services/reception-settings.js'
import { registerWechatCustomerMessageRoutes } from '../src/routes/wechat-customer-message.js'
import * as attention from '../src/services/operator-attention.js'

const notice = { channel: 'wechat', messageId: 'm1', conversationId: 'c1', customerIdentityId: 'identity1', content: 'V0.4测试消息', createdAt: new Date('2026-09-27T06:32:00Z') }
const configure = () => {
  vi.stubEnv('WECOM_RECEPTION_BOT_WEBHOOK_URL', 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=test-only')
  vi.stubEnv('PUBLIC_BASE_URL', 'https://reception.example.test')
}
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('WeCom reception notification', () => {
  it('is disabled when unconfigured', async () => {
    vi.stubEnv('WECOM_RECEPTION_BOT_WEBHOOK_URL', '')
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch)
    await notifyWecomReception(notice, { warn: vi.fn() })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('posts bounded markdown with stable visitor identity and exact conversation link', async () => {
    configure()
    const fetch = vi.fn().mockResolvedValue(new Response('{"errcode":0}')); vi.stubGlobal('fetch', fetch)
    const warn = vi.fn()
    await notifyWecomReception(notice, { warn })
    const body = JSON.parse(fetch.mock.calls[0]![1].body)
    expect(body.msgtype).toBe('markdown')
    expect(body.markdown.content).toContain('渠道：微信')
    expect(body.markdown.content).toContain('14:32')
    expect(body.markdown.content).toContain('reception?conversation=c1')
    expect(body.markdown.content).toContain('V0.4测试消息')
    expect(body.markdown.content).not.toContain('identity1')
    expect(warn).not.toHaveBeenCalled()
  })

  it('does not let customer text create mentions or markdown links', () => {
    const text = receptionMarkdown({ ...notice, content: '<@all> [evil](https://evil.test)\n' + '😀'.repeat(5000) }, new URL('https://reception.example.test'))
    expect(text).not.toContain('<@all>')
    expect(text).not.toContain('[evil]')
    expect(text).not.toContain('https://evil.test')
    expect(Buffer.byteLength(text)).toBeLessThan(4096)
  })

  it.each(['https://evil.test/send?key=test-only', 'http://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=test-only'])('rejects unsafe destinations without fetching or logging the key: %s', async (url) => {
    configure(); vi.stubEnv('WECOM_RECEPTION_BOT_WEBHOOK_URL', url)
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch)
    const warn = vi.fn(); await notifyWecomReception(notice, { warn })
    expect(fetch).not.toHaveBeenCalled()
    expect(JSON.stringify(warn.mock.calls)).not.toContain('test-only')
  })

  it.each(['network', 'http', 'platform', 'json'])('isolates and sanitizes %s failures', async (kind) => {
    configure()
    vi.stubGlobal('fetch', vi.fn(async () => {
      if (kind === 'network') throw new Error('https://qyapi.weixin.qq.com/?key=test-only')
      if (kind === 'http') return new Response('test-only', { status: 500 })
      if (kind === 'json') return new Response('not-json test-only')
      return new Response('{"errcode":45009,"errmsg":"test-only"}')
    }))
    const warn = vi.fn(); await expect(notifyWecomReception(notice, { warn })).resolves.toBeUndefined()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(warn.mock.calls)).not.toContain('test-only')
  })

  it('aborts a stalled request at the bounded timeout without leaking the URL', async () => {
    configure()
    vi.stubGlobal('fetch', vi.fn((_url, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal!.addEventListener('abort', () => reject(new Error('test-only timeout')), { once: true })
    })))
    const warn = vi.fn()
    await notifyWecomReception(notice, { warn })
    expect(warn).toHaveBeenCalledWith(expect.objectContaining({ reason: 'network_timeout_or_invalid_response' }), expect.any(String))
    expect(JSON.stringify(warn.mock.calls)).not.toContain('test-only')
  })

  it('acks after commit without waiting for WeCom, and skips duplicate events and rollbacks', async () => {
    configure()
    vi.stubEnv('RECEPTION_CREDENTIAL_KEY', Buffer.alloc(32, 7).toString('base64'))
    const channelAccountId = 'wechat-native-test'
    const channelAccount = {
      id: channelAccountId, channel: 'wechat', mode: 'native', enabled: true,
      encryptedToken: sealCredential('test-callback', channelAccountId + ':token')
    }
    const notify = vi.spyOn(attention, 'notifyInboundAttention')
    let committed = false, stored: unknown = null, failCommit = false
    let complete!: (response: Response) => void
    const fetch = vi.fn(() => { expect(committed).toBe(true); return new Promise<Response>((resolve) => { complete = resolve }) })
    vi.stubGlobal('fetch', fetch)
    const tx = {
      $executeRaw: vi.fn(),
      receptionChannelAccount: { update: vi.fn() },
      customerIdentity: { upsert: vi.fn(async () => ({ id: 'identity1' })) },
      conversation: { findFirst: vi.fn(async () => ({ id: 'c1' })), updateMany: vi.fn(async () => ({ count: 1 })) },
      conversationMessage: {
        findUnique: vi.fn(async () => stored),
        create: vi.fn(async () => ({ id: 'm1', content: notice.content, createdAt: notice.createdAt }))
      }
    }
    const app = Fastify()
    app.decorate('prisma', { receptionChannelAccount: { findUnique: vi.fn(async () => channelAccount) }, $transaction: async (fn: (value: typeof tx) => Promise<unknown>) => {
      const result = await fn(tx)
      if (failCommit) throw new Error('transaction aborted')
      committed = true; stored = { id: 'm1' }; return result
    } } as never)
    await registerWechatCustomerMessageRoutes(app)
    const timestamp = String(Math.floor(Date.now() / 1000)), nonce = 'test'
    const signature = createHash('sha1').update(['test-callback', timestamp, nonce].sort().join('')).digest('hex')
    const payload = { FromUserName: 'openid', MsgType: 'text', Content: notice.content, MsgId: '12345678' }
    const send = () => app.inject({ method: 'POST', url: `/integrations/wechat/customer-message/${channelAccountId}?${new URLSearchParams({ timestamp, nonce, signature })}`, payload })
    try {
      expect((await send()).body).toBe('success')
      expect(fetch).toHaveBeenCalledTimes(1)
      expect(tx.conversationMessage.create).toHaveBeenCalledTimes(1)
      expect(notify).toHaveBeenCalledTimes(1)
      expect(notify).toHaveBeenCalledWith(notice, app.log)
      expect((await send()).body).toBe('success')
      expect(fetch).toHaveBeenCalledTimes(1)
      expect(tx.conversationMessage.create).toHaveBeenCalledTimes(1)
      expect(notify).toHaveBeenCalledTimes(1)
      complete(new Response('{"errcode":45009}'))
      stored = null; failCommit = true
      expect((await send()).statusCode).toBe(500)
      expect(fetch).toHaveBeenCalledTimes(1)
      expect(notify).toHaveBeenCalledTimes(1)
    } finally { await app.close() }
  })
})

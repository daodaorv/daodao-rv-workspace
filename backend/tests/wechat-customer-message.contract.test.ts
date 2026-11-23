import { createHash } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import * as attention from '../src/services/operator-attention.js'

const openId = 'v03_contract_openid'
const externalId = 'wechat:9007199254740993'
const originalFetch = globalThis.fetch
let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''

function callbackUrl(overrides: Record<string, string> = {}, path = '/api/integrations/wechat/customer-message') {
  const timestamp = String(Math.floor(Date.now() / 1000))
  const nonce = 'contract-nonce'
  const signature = createHash('sha1').update(['contract-callback-token', timestamp, nonce].sort().join('')).digest('hex')
  const query = new URLSearchParams({ timestamp, nonce, signature, ...overrides })
  return `${path}?${query}`
}

function event(messageId: string, content: string) {
  return `{"ToUserName":"gh_test","FromUserName":"${openId}","CreateTime":1790310000,"MsgType":"text","Content":"${content}","MsgId":${messageId}}`
}

async function cleanup() {
  const identity = await prisma.customerIdentity.findUnique({ where: { channel_externalId: { channel: 'wechat', externalId: openId } } })
  if (!identity) return
  const conversations = await prisma.conversation.findMany({ where: { customerIdentityId: identity.id }, select: { id: true } })
  await prisma.adminAuditLog.deleteMany({ where: { module: 'customer_service', targetId: { in: conversations.map((item) => item.id) } } })
  await prisma.conversation.deleteMany({ where: { customerIdentityId: identity.id } })
  await prisma.customerIdentity.delete({ where: { id: identity.id } })
}

beforeAll(async () => {
  process.env.WECHAT_CUSTOMER_CALLBACK_TOKEN = 'contract-callback-token'
  process.env.WECHAT_CUSTOMER_APP_ID = 'wx_contract_app'
  process.env.WECHAT_MINIPROGRAM_APP_SECRET = 'contract-secret'
  app = await createApp()
  await app.ready()
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
  expect(login.statusCode).toBe(200)
  adminToken = login.json().data.token as string
  await cleanup()
})

afterAll(async () => {
  globalThis.fetch = originalFetch
  await cleanup()
  await app.close()
  delete process.env.WECHAT_CUSTOMER_CALLBACK_TOKEN
  delete process.env.WECHAT_CUSTOMER_APP_ID
  delete process.env.WECHAT_MINIPROGRAM_APP_SECRET
})

describe('WeChat customer text probe', () => {
  it('notifies once after real database commit; notification rejection does not roll back or repeat on replay', async () => {
    const notify = vi.spyOn(attention, 'notifyInboundAttention')
    process.env.WECOM_RECEPTION_BOT_WEBHOOK_URL = 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=contract-only'
    const oldBase = process.env.PUBLIC_BASE_URL
    process.env.PUBLIC_BASE_URL = 'https://reception.example.test'
    let notifiedId = ''
    const fetch = vi.fn(async (_input, init) => {
      const markdown = JSON.parse(String(init?.body)).markdown.content as string
      notifiedId = new URL(markdown.match(/\[打开接待\]\(([^)]+)\)/)![1]!).searchParams.get('conversation')!
      // A separate DB read must already see the committed customer message.
      expect(await prisma.conversationMessage.count({ where: { externalMessageId: 'wechat:9007199254740996' } })).toBe(1)
      return new Response('{"errcode":45009}', { status: 200 })
    }) as typeof globalThis.fetch
    globalThis.fetch = fetch
    try {
      const send = () => app.inject({ method: 'POST', url: callbackUrl(), headers: { 'content-type': 'application/json' }, payload: event('9007199254740996', 'V0.4测试消息') })
      expect((await send()).body).toBe('success')
      await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
      await vi.mocked(fetch).mock.results[0]!.value
      expect((await send()).body).toBe('success')
      expect(fetch).toHaveBeenCalledTimes(1)
      expect(notify).toHaveBeenCalledTimes(1)
      const stored = await prisma.conversationMessage.findUniqueOrThrow({ where: { externalMessageId: 'wechat:9007199254740996' } })
      expect(stored.conversationId).toBe(notifiedId)
      expect(notify).toHaveBeenCalledWith(expect.objectContaining({ channel: 'wechat', messageId: stored.id, conversationId: stored.conversationId }), app.log)
      await prisma.conversationMessage.delete({ where: { id: stored.id } })
    } finally {
      notify.mockRestore()
      globalThis.fetch = originalFetch
      delete process.env.WECOM_RECEPTION_BOT_WEBHOOK_URL
      process.env.PUBLIC_BASE_URL = oldBase
    }
  })
  it('verifies the callback challenge and rejects invalid signatures', async () => {
    const valid = await app.inject({ method: 'GET', url: `${callbackUrl()}&echostr=probe-ready` })
    expect(valid.statusCode).toBe(200)
    expect(valid.body).toBe('probe-ready')
    const proxied = await app.inject({ method: 'GET', url: `${callbackUrl({}, '/integrations/wechat/customer-message')}&echostr=proxy-ready` })
    expect(proxied.statusCode).toBe(200)
    expect(proxied.body).toBe('proxy-ready')
    expect((await app.inject({ method: 'GET', url: `${callbackUrl({ signature: '0'.repeat(40) })}&echostr=no` })).statusCode).toBe(401)
  })

  it('stores real-format text once, preserves a 64-bit MsgId, and reuses one open conversation', async () => {
    const url = callbackUrl()
    const send = (payload: string) => app.inject({ method: 'POST', url, headers: { 'content-type': 'application/json' }, payload })
    const first = await send(event('9007199254740993', '周六还有车吗？'))
    expect(first.statusCode).toBe(200)
    expect(first.body).toBe('success')
    expect((await send(event('9007199254740993', '周六还有车吗？'))).statusCode).toBe(200)
    expect((await app.inject({ method: 'POST', url: callbackUrl({}, '/integrations/wechat/customer-message'), headers: { 'content-type': 'application/json' }, payload: event('9007199254740994', '两个人') })).statusCode).toBe(200)
    const messages = await prisma.conversationMessage.findMany({ where: { externalMessageId: { startsWith: 'wechat:900719925474099' } } })
    expect(messages).toHaveLength(2)
    expect(messages.find((item) => item.externalMessageId === externalId)?.content).toBe('周六还有车吗？')
    expect(new Set(messages.map((item) => item.conversationId)).size).toBe(1)
    const conversation = await prisma.conversation.findUniqueOrThrow({ where: { id: messages[0]!.conversationId }, include: { customerIdentity: true } })
    expect(conversation.customerIdentity).toMatchObject({ channel: 'wechat', externalId: openId })
    const headers = { authorization: `Bearer ${adminToken}` }
    const list = await app.inject({ method: 'GET', url: '/api/admin/v1/conversations?status=open&channel=wechat', headers })
    expect(list.statusCode).toBe(200)
    expect(list.json().data.conversations).toEqual(expect.arrayContaining([expect.objectContaining({ id: conversation.id })]))
    const detail = await app.inject({ method: 'GET', url: `/api/admin/v1/conversations/${conversation.id}`, headers })
    expect(detail.json().data.messages).toEqual(expect.arrayContaining([expect.objectContaining({ content: '周六还有车吗？', externalMessageId: externalId })]))
  })

  it('records WeChat API acceptance and rejection without claiming device delivery', async () => {
    const conversation = await prisma.conversation.findFirstOrThrow({ where: { customerIdentity: { channel: 'wechat', externalId: openId } } })
    const requests: Array<{ url: string; body?: string }> = []
    globalThis.fetch = vi.fn(async (input, init) => {
      const url = String(input)
      requests.push({ url, body: init?.body?.toString() })
      return new Response(JSON.stringify(url.includes('/cgi-bin/token')
        ? { access_token: 'contract-access-token', expires_in: 7200 }
        : { errcode: 0, errmsg: 'ok' }), { status: 200 })
    }) as typeof fetch
    const headers = { authorization: `Bearer ${adminToken}` }
    const sent = await app.inject({ method: 'POST', url: `/api/admin/v1/conversations/${conversation.id}/replies`, headers, payload: { requestId: 'test-request-67097684ff0c8bf795ee51e04e2a4ebaff1f', content: '有的，请问几个人？' } })
    expect(sent.statusCode).toBe(200)
    expect(sent.json().data.sendStatus).toBe('sent')
    expect(new URL(requests.find((item) => item.url.includes('/cgi-bin/token'))!.url).searchParams.get('secret')).toBe('contract-secret')
    expect(JSON.parse(requests.find((item) => item.url.includes('/message/custom/send'))!.body!)).toMatchObject({
      touser: openId, msgtype: 'text', text: { content: '有的，请问几个人？' }
    })

    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ errcode: 45015, errmsg: 'reply time limit exceeded' }), { status: 200 })) as typeof fetch
    const failed = await app.inject({ method: 'POST', url: `/api/admin/v1/conversations/${conversation.id}/replies`, headers, payload: { requestId: 'test-request-8fc7671f56de590d', content: '过期回复' } })
    expect(failed.statusCode).toBe(502)
    expect((await prisma.conversationMessage.findFirstOrThrow({ where: { conversationId: conversation.id, content: '过期回复' } })).sendStatus).toBe('failed')
  })
})

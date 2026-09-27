import { createHash, timingSafeEqual } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import { notifyWecomReception } from './wecom-reception-notifier.js'

const API_ORIGIN = 'https://api.weixin.qq.com'
let cachedToken: { appId: string; value: string; expiresAt: number } | undefined

export class WechatCustomerError extends Error {
  constructor(public statusCode: number, message: string) { super(message) }
}

function required(name: string) {
  const value = process.env[name]?.trim()
  if (!value) throw new WechatCustomerError(503, `${name} is not configured`)
  return value
}

export function verifyWechatCallback(query: Record<string, unknown>) {
  const token = required('WECHAT_CUSTOMER_CALLBACK_TOKEN')
  const signature = query.signature
  const timestamp = query.timestamp
  const nonce = query.nonce
  if (typeof signature !== 'string' || !/^[a-f\d]{40}$/i.test(signature)
    || typeof timestamp !== 'string' || !/^\d{10}$/.test(timestamp)
    || typeof nonce !== 'string' || !nonce || nonce.length > 128) {
    throw new WechatCustomerError(401, 'invalid WeChat callback signature')
  }
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) {
    throw new WechatCustomerError(401, 'expired WeChat callback timestamp')
  }
  const expected = createHash('sha1').update([token, timestamp, nonce].sort().join('')).digest()
  if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) {
    throw new WechatCustomerError(401, 'invalid WeChat callback signature')
  }
}

export type WechatTextEvent = { openId: string; messageId: string; content: string }

export function parseWechatTextEvent(raw: string): WechatTextEvent | null {
  // WeChat sends MsgId as a 64-bit JSON number. Preserve its decimal digits before JSON.parse.
  const body = raw.replace(/("MsgId"\s*:\s*)(\d{1,20})(?=\s*[,}])/g, '$1"$2"')
  let event: Record<string, unknown>
  try { event = JSON.parse(body) as Record<string, unknown> }
  catch { throw new WechatCustomerError(400, 'invalid WeChat JSON') }
  if (typeof event.Encrypt === 'string') throw new WechatCustomerError(415, 'encrypted WeChat messages are not enabled for this probe')
  if (event.MsgType !== 'text') return null
  const openId = event.FromUserName
  const messageId = event.MsgId
  const content = event.Content
  if (typeof openId !== 'string' || !openId || openId.length > 128
    || typeof messageId !== 'string' || !/^\d{1,20}$/.test(messageId)
    || typeof content !== 'string' || !content.trim() || content.length > 5000) {
    throw new WechatCustomerError(400, 'invalid WeChat text message')
  }
  return { openId, messageId, content: content.trim() }
}

export async function receiveWechatText(app: FastifyInstance, event: WechatTextEvent) {
  const externalMessageId = `wechat:${event.messageId}`
  const result = await app.prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`wechat:${event.openId}`}))`
    const duplicate = await tx.conversationMessage.findUnique({ where: { externalMessageId } })
    if (duplicate) return { duplicate: true as const, messageId: duplicate.id }
    const identity = await tx.customerIdentity.upsert({
      where: { channel_externalId: { channel: 'wechat', externalId: event.openId } },
      create: { channel: 'wechat', externalId: event.openId },
      update: {}
    })
    const open = await tx.conversation.findFirst({
      where: { customerIdentityId: identity.id, status: 'open' },
      orderBy: { createdAt: 'desc' }
    })
    const conversation = open ?? await tx.conversation.create({
      data: { customerIdentityId: identity.id, subject: '微信客服文本咨询' }
    })
    const message = await tx.conversationMessage.create({
      data: {
        conversationId: conversation.id, direction: 'inbound', authorType: 'customer',
        content: event.content, externalMessageId, metadata: { channel: 'wechat' }
      }
    })
    await tx.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: new Date() } })
    return { duplicate: false as const, messageId: message.id, notice: {
      messageId: message.id, conversationId: conversation.id, customerIdentityId: identity.id,
      content: message.content, createdAt: message.createdAt
    } }
  }, { timeout: 4000 })
  // The transaction has COMMITTED. Never await the external attention channel in a callback.
  // A duplicate WeChat event does not retry a notification, even if the first delivery failed.
  if (!result.duplicate) {
    void notifyWecomReception(result.notice, app.log).catch(() => {
      app.log.warn({ messageId: result.messageId, reason: 'notifier_internal_error' }, '企微接待提醒未送达')
    })
  }
  return { duplicate: result.duplicate, messageId: result.messageId }
}

async function accessToken() {
  const appId = required('WECHAT_CUSTOMER_APP_ID')
  // The existing mini program may already use this secret for JSAPI login/payment.
  // A customer-service override is only needed when that deployment uses a different app.
  const secret = process.env.WECHAT_CUSTOMER_APP_SECRET?.trim()
    || process.env.WECHAT_MINIPROGRAM_APP_SECRET?.trim()
  if (!secret) throw new WechatCustomerError(503, 'WeChat mini program AppSecret is not configured')
  if (cachedToken?.appId === appId && cachedToken.expiresAt > Date.now()) return cachedToken.value
  const url = new URL('/cgi-bin/token', API_ORIGIN)
  url.search = new URLSearchParams({ grant_type: 'client_credential', appid: appId, secret }).toString()
  const response = await fetch(url, { signal: AbortSignal.timeout(4000) })
  const data = await response.json() as { access_token?: string; expires_in?: number; errcode?: number }
  if (!response.ok || !data.access_token) throw new WechatCustomerError(502, `WeChat access token failed: ${data.errcode ?? response.status}`)
  cachedToken = { appId, value: data.access_token, expiresAt: Date.now() + Math.max(30, (data.expires_in ?? 7200) - 120) * 1000 }
  return data.access_token
}

export async function sendWechatText(openId: string, content: string) {
  const token = await accessToken()
  const url = new URL('/cgi-bin/message/custom/send', API_ORIGIN)
  url.searchParams.set('access_token', token)
  const response = await fetch(url, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ touser: openId, msgtype: 'text', text: { content } }),
    signal: AbortSignal.timeout(4000)
  })
  const data = await response.json() as { errcode?: number; errmsg?: string }
  if (!response.ok || data.errcode !== 0) {
    throw new WechatCustomerError(502, `WeChat send rejected: ${data.errcode ?? response.status} ${data.errmsg ?? ''}`.trim())
  }
  return { accepted: true }
}

export function sendFailureMetadata(error: unknown): Prisma.InputJsonObject {
  return { channel: 'wechat', error: error instanceof WechatCustomerError ? error.message : 'WeChat send outcome unknown' }
}

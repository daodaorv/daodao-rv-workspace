import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerToken = ''

const IDENTITY_ID = 'conversation_contract_identity'
const CONVERSATION_ID = 'conversation_contract_conversation'
const MESSAGE_ID = 'conversation_contract_inbound'

async function login(phone: string) {
  const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
  expect(response.statusCode).toBe(200)
  return response.json().data.token as string
}

async function cleanup() {
  await prisma.adminAuditLog.deleteMany({ where: {
    module: 'customer_service',
    OR: [{ targetId: { in: [CONVERSATION_ID, IDENTITY_ID] } }, { metadata: { path: "$.conversationId", equals: CONVERSATION_ID } }]
  } })
  await prisma.conversation.deleteMany({ where: { id: CONVERSATION_ID } })
  await prisma.customerIdentity.deleteMany({ where: { id: IDENTITY_ID } })
}

async function resetFixture() {
  await cleanup()
  const customer = await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' }, select: { id: true } })
  await prisma.customerIdentity.create({
    data: { id: IDENTITY_ID, channel: 'manual', externalId: customer.id, accountId: customer.id, displayName: '统一接待测试客户', phone: '13800000000' }
  })
  await prisma.conversation.create({
    data: {
      id: CONVERSATION_ID,
      source:'manual',
      customerIdentityId: IDENTITY_ID,
      subject: '咨询租车行程',
      lastMessageAt: new Date('2026-09-25T01:00:00.000Z'),
      messages: { create: { id: MESSAGE_ID, direction: 'inbound', authorType: 'customer', content: '想咨询国庆租车' } }
    }
  })
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  adminToken = await login('13900000000')
  customerToken = await login('13800000000')
})
beforeEach(resetFixture)
afterEach(cleanup)
afterAll(async () => { await cleanup(); await app.close() })

describe('unified reception conversation contract', () => {
  it('微信平台客服记录回复时复用原消息，撤权后无法继续接待', async () => {
    const roles = [{ id: 1, code: 'pc_admin', name: '平台管理员', type: 'admin' }]
    const { passwordHash } = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' }, select: { passwordHash: true } })
    const staff = await prisma.account.create({ data: { phone: '13900176547', passwordHash, nickname: '移动接待验收', userType: 'staff', staffScope: 'headquarters', roles } })
    const path = '/api/ops/v1/conversations/' + CONVERSATION_ID
    try {
      const headers = { authorization: 'Bearer ' + await login(staff.phone) }
      const send = { method: 'POST' as const, url: path + '/replies', headers, payload: { requestId: 'isolated-mobile-reply', content: '本地验收回复' } }
      const response = await app.inject(send)
      expect(response.statusCode, response.body).toBe(200)
      expect((await app.inject(send)).json().data.id).toBe(response.json().data.id)
      expect((await app.inject({ url: path, headers })).json().data.messages).toHaveLength(2)
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
      expect((await app.inject(send)).statusCode).toBe(403)
      expect((await app.inject({ url: path, headers })).statusCode).toBe(403)
    } finally { await cleanup(); await prisma.account.delete({ where: { id: staff.id } }) }
  })

  it('requires pc admin and the existing customer-service permission boundary', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/admin/v1/conversations' })).statusCode).toBe(401)
    const customerResponse = await app.inject({
      method: 'GET', url: '/api/admin/v1/conversations', headers: { authorization: `Bearer ${customerToken}` }
    })
    expect(customerResponse.statusCode).toBe(403)
  })

  it('lists conversations and returns detail plus context without changing the order domain', async () => {
    const headers = { authorization: `Bearer ${adminToken}` }
    const list = await app.inject({ method: 'GET', url: '/api/admin/v1/conversations?status=open&channel=manual&keyword=统一接待测试客户', headers })
    expect(list.statusCode).toBe(200)
    expect(list.json().data.conversations).toHaveLength(1)
    expect(list.json().data.conversations[0]).toMatchObject({ id: CONVERSATION_ID, status: 'open' })

    const detail = await app.inject({ method: 'GET', url: `/api/admin/v1/conversations/${CONVERSATION_ID}`, headers })
    expect(detail.statusCode).toBe(200)
    expect(detail.json().data.messages).toEqual([expect.objectContaining({ direction: 'inbound', content: '想咨询国庆租车' })])

    const context = await app.inject({ method: 'GET', url: `/api/admin/v1/conversations/${CONVERSATION_ID}/context`, headers })
    expect(context.statusCode).toBe(200)
    expect(context.json().data).toMatchObject({ conversationId: CONVERSATION_ID, linkedOrder: null, inquiry: null })
  })

  it('replies, upserts inquiry, writes audit records, closes idempotently, and blocks later replies', async () => {
    const headers = { authorization: `Bearer ${adminToken}` }
    const reply = await app.inject({
      method: 'POST', url: `/api/admin/v1/conversations/${CONVERSATION_ID}/replies`, headers, payload: { requestId: 'test-request-60a8597dff0c8bf763d04f9b51fa53d157ce5e02548c65e5671f3002', content: '您好，请提供出发城市和日期。' }
    })
    expect(reply.statusCode).toBe(200)
    expect(reply.json().data).toMatchObject({ direction: 'outbound', authorType: 'admin' })

    const inquiry = await app.inject({
      method: 'PATCH', url: `/api/admin/v1/conversations/${CONVERSATION_ID}/inquiry`, headers,
      payload: { type: 'rental', status: 'confirmed', summary: '国庆租车咨询', details: { city: '深圳', days: 5 } }
    })
    expect(inquiry.statusCode).toBe(200)
    expect(inquiry.json().data).toMatchObject({ type: 'rental', status: 'confirmed', summary: '国庆租车咨询' })

    const close = await app.inject({
      method: 'POST', url: `/api/admin/v1/conversations/${CONVERSATION_ID}/close`, headers, payload: { reason: '本轮咨询完成' }
    })
    expect(close.statusCode).toBe(200)
    expect(close.json().data.status).toBe('closed')
    const closeAgain = await app.inject({ method: 'POST', url: `/api/admin/v1/conversations/${CONVERSATION_ID}/close`, headers })
    expect(closeAgain.statusCode).toBe(200)

    const blockedReply = await app.inject({
      method: 'POST', url: `/api/admin/v1/conversations/${CONVERSATION_ID}/replies`, headers, payload: { requestId: 'test-request-4e0d5e9451995165', content: '不应写入' }
    })
    expect(blockedReply.statusCode).toBe(409)

    const auditActions = (await prisma.adminAuditLog.findMany({
      where: { OR: [{ targetId: CONVERSATION_ID }, { metadata: { path: "$.conversationId", equals: CONVERSATION_ID } }] },
      select: { action: true }
    })).map((item) => item.action)
    expect(auditActions).toEqual(expect.arrayContaining(['conversation.reply', 'conversation.close', 'inquiry.update']))
    expect(auditActions.filter((action) => action === 'conversation.close')).toHaveLength(1)
  })

  it('rejects missing conversations and invalid empty updates', async () => {
    const headers = { authorization: `Bearer ${adminToken}` }
    expect((await app.inject({ method: 'GET', url: '/api/admin/v1/conversations/missing', headers })).statusCode).toBe(404)
    expect((await app.inject({ method: 'PATCH', url: `/api/admin/v1/conversations/${CONVERSATION_ID}/inquiry`, headers, payload: {} })).statusCode).toBe(400)
  })
})

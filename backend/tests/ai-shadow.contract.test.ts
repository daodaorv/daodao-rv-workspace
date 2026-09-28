import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { analyzeAIShadow } from '../src/services/ai-shadow.js'

const identityId = 'ai_shadow_test_identity'
const conversationId = 'ai_shadow_test_conversation'
let app: Awaited<ReturnType<typeof createApp>>
let adminToken: string
let customerToken: string
const prior = Object.fromEntries(['AI_SHADOW_ENABLED', 'AI_SHADOW_BASE_URL', 'AI_SHADOW_API_KEY', 'AI_SHADOW_MODEL'].map((key) => [key, process.env[key]]))

const slot = { value: null, precision: 'unknown', evidence: [] }
const understanding = {
  intent: { type: 'rental', confidence: 0.9 }, summary: '四人租车咨询',
  facts: [{ key: 'partySize', rawValue: '4个人', normalizedValue: 4, sourceType: 'explicit', confidence: 0.9, lifecycle: 'active', evidence: [1] }],
  missing: ['出发日期'], stage: 'clarifying', nextActions: [{ action: '询问日期', requiresTruth: false, reason: '缺失' }],
  suggestedReplies: [{ text: '请问何时出发？', purpose: '澄清' }], risks: [],
  domainState: { rental: { departureCity: slot, destination: slot, departureDate: slot, returnDate: slot, duration: slot, partySize: { value: '4', precision: 'exact', evidence: [1] }, vehiclePreference: slot } },
  proposedInquiryPatch: { summary: '四人租车', details: { partySize: 4 } }
}
const provider = async () => ({ result: understanding, latencyMs: 12, inputTokens: 100, outputTokens: 90 })
const url = `/api/admin/v1/conversations/${conversationId}/ai-shadow`
const headers = () => ({ authorization: `Bearer ${adminToken}` })

async function cleanup() {
  await prisma.conversation.deleteMany({ where: { id: conversationId } })
  await prisma.customerIdentity.deleteMany({ where: { id: identityId } })
}

beforeAll(async () => {
  app = await createApp(); await app.ready()
  const login = async (phone: string) => {
    const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
    expect(response.statusCode).toBe(200)
    return response.json().data.token as string
  }
  adminToken = await login('13900000000')
  customerToken = await login('13800000000')
})
beforeEach(async () => {
  process.env.AI_SHADOW_ENABLED = 'true'
  process.env.AI_SHADOW_BASE_URL = 'http://127.0.0.1:12345/v1'
  process.env.AI_SHADOW_API_KEY = 'test-only'
  process.env.AI_SHADOW_MODEL = 'test-model'
  await cleanup()
  await prisma.customerIdentity.create({ data: { id: identityId, channel: 'manual', externalId: identityId } })
  await prisma.conversation.create({ data: { id: conversationId, customerIdentityId: identityId,
    messages: { create: { direction: 'inbound', authorType: 'customer', content: '4个人想租车' } } } })
})
afterEach(async () => { await cleanup() })
afterAll(async () => {
  for (const [key, value] of Object.entries(prior)) { if (value === undefined) delete process.env[key]; else process.env[key] = value }
  await cleanup(); await app.close()
})

describe('on-demand AI Shadow isolation', () => {
  it('uses existing admin permissions and does not run on read', async () => {
    expect((await app.inject({ method: 'GET', url })).statusCode).toBe(401)
    expect((await app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${customerToken}` } })).statusCode).toBe(403)
    const response = await app.inject({ method: 'GET', url, headers: headers() })
    expect(response.json().data.freshness).toBe('unavailable')
    expect(await prisma.aIShadowAnalysis.count({ where: { conversationId } })).toBe(0)
  })
  it('persists evidence-linked result, reuses same snapshot, never writes Inquiry', async () => {
    let calls = 0
    const mock = async (...args: Parameters<typeof provider>) => { calls++; return provider(...args) }
    const first = await analyzeAIShadow(prisma, conversationId, mock)
    expect(first.freshness).toBe('current')
    expect(first.analysis?.status).toBe('completed')
    const stored = first.analysis?.result as any
    expect(stored.facts[0].evidence[0].messageId).toBe(first.latestMessageId)
    await analyzeAIShadow(prisma, conversationId, mock)
    expect(calls).toBe(1)
    expect(await prisma.inquiry.count({ where: { conversationId } })).toBe(0)
  })
  it('returns stale after new message and does not let an old completion claim current', async () => {
    await analyzeAIShadow(prisma, conversationId, provider)
    await prisma.conversationMessage.create({ data: { conversationId, direction: 'inbound', authorType: 'customer', content: '改成5个人' } })
    const response = await app.inject({ method: 'GET', url, headers: headers() })
    expect(response.json().data.freshness).toBe('stale')
  })
  it('persists a safe failure code without changing customer messages or Inquiry', async () => {
    const before = await prisma.conversationMessage.count({ where: { conversationId } })
    const failed = await analyzeAIShadow(prisma, conversationId, async () => { throw new Error('provider secret and PII') })
    expect(failed.analysis?.status).toBe('failed')
    expect(failed.analysis?.errorCode).toBe('ANALYSIS_FAILED')
    expect(JSON.stringify(failed)).not.toContain('provider secret')
    expect(await prisma.conversationMessage.count({ where: { conversationId } })).toBe(before)
    expect(await prisma.inquiry.count({ where: { conversationId } })).toBe(0)
  })
})

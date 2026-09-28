import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { customerUnderstandingSchema, validateAndAttachEvidence } from '../src/services/ai-shadow-contract.js'
import { callAIShadow } from '../src/services/ai-shadow-provider.js'

const golden = JSON.parse(readFileSync(new URL('./fixtures/ai-shadow-golden.json', import.meta.url), 'utf8')) as Array<{ id: string; messages: string[]; intent: string }>
const slot = { value: null, precision: 'unknown', evidence: [] }
const valid = () => ({
  intent: { type: 'rental', confidence: 0.9 }, summary: '客户咨询租车',
  facts: [{ key: 'partySize', rawValue: '4个人', normalizedValue: 4, sourceType: 'explicit', confidence: 0.95, lifecycle: 'active', evidence: [1] }],
  missing: [], stage: 'clarifying', nextActions: [{ action: '核对日期', requiresTruth: false, reason: '尚不明确' }],
  suggestedReplies: [{ text: '请问出发日期？', purpose: '澄清' }], risks: [],
  domainState: { rental: { departureCity: slot, destination: slot, departureDate: slot, returnDate: slot, duration: slot, partySize: { value: '4', precision: 'exact', evidence: [1] }, vehiclePreference: slot } },
  proposedInquiryPatch: { summary: '租车咨询', details: { partySize: 4 } }
})
const messages = [{ id: 'real-db-id', content: '4个人', direction: 'inbound', createdAt: new Date() }]
afterEach(() => vi.unstubAllGlobals())

describe('AI Shadow evidence contract', () => {
  it('has 18 deliberately varied, synthetic golden conversations', () => {
    expect(golden).toHaveLength(18)
    expect(new Set(golden.map((item) => item.id)).size).toBe(18)
    expect(golden.map((item) => item.intent)).toEqual(expect.arrayContaining(['rental', 'order', 'refund', 'complaint', 'breakdown', 'unknown']))
  })
  it('maps ephemeral ordinals to persisted message IDs', () => {
    const result = validateAndAttachEvidence(valid(), messages)
    expect(result.facts[0]?.evidence).toEqual([{ ordinal: 1, messageId: 'real-db-id' }])
  })
  it('rejects fabricated references and unsupported explicit facts', () => {
    const invalid = valid()
    invalid.facts[0]!.evidence = [2]
    expect(() => validateAndAttachEvidence(invalid, messages)).toThrow()
    invalid.facts[0]!.evidence = [1]
    invalid.facts[0]!.rawValue = '6个人'
    expect(() => validateAndAttachEvidence(invalid, messages)).toThrow('UNSUPPORTED_EXPLICIT_FACT')
  })
  it('rejects missing required gates and illegal payload shapes', () => {
    expect(customerUnderstandingSchema.safeParse({ ...valid(), suggestedReplies: [{ text: '可以发货' }] }).success).toBe(false)
    expect(customerUnderstandingSchema.safeParse({ ...valid(), extra: 'unknown' }).success).toBe(false)
  })
  it('sends only numbered content to the provider and parses usage without leaking the key', async () => {
    const fetchMock = vi.fn(async (_url: URL, options: RequestInit) => {
      const body = JSON.parse(String(options.body))
      expect(body.messages[1].content).toContain('[1] inbound')
      expect(body.messages[1].content).not.toContain('real-db-id')
      expect(options.headers).toMatchObject({ Authorization: 'Bearer test-only' })
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(valid()) } }], usage: { prompt_tokens: 11, completion_tokens: 22 } }), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const result = await callAIShadow({ baseUrl: 'https://example.com/v1', apiKey: 'test-only', model: 'model' }, messages)
    expect(result.inputTokens).toBe(11)
    expect(result.outputTokens).toBe(22)
    expect(fetchMock).toHaveBeenCalledOnce()
  })
})

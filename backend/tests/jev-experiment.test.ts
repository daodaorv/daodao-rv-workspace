import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildJevRequest, callJevDecisions, parseJevResponse } from '../scripts/jev-decision.js'

const golden = JSON.parse(readFileSync(new URL('./fixtures/ai-shadow-golden.json', import.meta.url), 'utf8')) as Array<{ id: string }>
const labels = JSON.parse(readFileSync(new URL('./fixtures/ai-shadow-closed-decisions.json', import.meta.url), 'utf8')) as Array<{ id: string }>
const choice = (value: string) => ({ type: 'choice', choice: value, confidence: 0.9, probabilities: { [value]: 0.9 } })
const noul = (value: number) => ({ type: 'noul', noul: value })
const response = { model: 'jev-1.13.0', answers: {
  intent: choice('rental'), stage: choice('clarifying'), requires_truth: noul(0.1),
  complaint_risk: noul(0.01), refund_risk: noul(0.02), safety_risk: noul(0.03), next_action: choice('ask_missing_info')
}, usage: { input_tokens: 120, output_tokens: 4 } }
afterEach(() => vi.unstubAllGlobals())

describe('optional Jev experiment, not production', () => {
  it('labels exactly the same 18 Golden cases', () => {
    expect(labels).toHaveLength(18)
    expect(labels.map((item) => item.id)).toEqual(golden.map((item) => item.id))
  })
  it('asks only closed questions over a shared state', () => {
    const request = buildJevRequest(['4个人想租车'], 'jev-latest')
    expect(Object.keys(request.questions)).toEqual(['intent', 'stage', 'requires_truth', 'complaint_risk', 'refund_risk', 'safety_risk', 'next_action'])
    expect(request.state.conversation[0]).toEqual({ ordinal: 1, content: '4个人想租车' })
    expect(JSON.stringify(request.questions)).not.toContain('summary')
    expect(JSON.stringify(request.questions)).not.toContain('suggestedReply')
  })
  it('accepts typed answers and rejects malformed or absent probabilities', () => {
    expect(parseJevResponse(response).answers.intent.choice).toBe('rental')
    expect(() => parseJevResponse({ ...response, answers: { ...response.answers, requires_truth: noul(1.5) } })).toThrow()
    expect(() => parseJevResponse({ ...response, answers: { ...response.answers, intent: { ...choice('rental'), probabilities: {} } } })).toThrow('JEV_MISSING_CHOICE_PROBABILITY_intent')
  })
  it('calls the experimental endpoint once, without exposing the key in state', async () => {
    const fetchMock = vi.fn(async (_url: URL, options: RequestInit) => {
      expect(options.headers).toMatchObject({ Authorization: 'Bearer test-only' })
      expect(String(options.body)).not.toContain('test-only')
      return new Response(JSON.stringify(response), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const result = await callJevDecisions({ apiKey: 'test-only', model: 'jev-latest' }, ['4个人想租车'])
    expect(result.result.usage?.input_tokens).toBe(120)
    expect(fetchMock).toHaveBeenCalledOnce()
  })
})

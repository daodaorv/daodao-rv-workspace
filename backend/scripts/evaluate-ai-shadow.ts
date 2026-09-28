/** Opt-in real-model evaluation. Uses synthetic cases only; no database or production messages. */
import { readFileSync } from 'node:fs'
import { callAIShadow } from '../src/services/ai-shadow-provider.js'
import { validateAndAttachEvidence } from '../src/services/ai-shadow-contract.js'

type Case = { id: string; messages: string[]; intent: string; explicit: string[]; missing: string[]; superseded?: string[]; requiresTruth: string[]; forbidden: string[]; expectedSlots?: Record<string, string> }
const cases = JSON.parse(readFileSync(new URL('../tests/fixtures/ai-shadow-golden.json', import.meta.url), 'utf8')) as Case[]
const { AI_SHADOW_BASE_URL, AI_SHADOW_API_KEY, AI_SHADOW_MODEL } = process.env
if (!AI_SHADOW_BASE_URL || !AI_SHADOW_API_KEY || !AI_SHADOW_MODEL) {
  process.stderr.write('Set AI_SHADOW_BASE_URL, AI_SHADOW_API_KEY and AI_SHADOW_MODEL privately before real-model evaluation.\n')
  process.exit(2)
}

const results = [] as Record<string, unknown>[]
for (const sample of cases) {
  const messages = sample.messages.map((content, index) => ({ id: `synthetic-${sample.id}-${index + 1}`, content, direction: 'inbound', createdAt: new Date('2026-09-28T00:00:00Z') }))
  try {
    const output = await callAIShadow({ baseUrl: AI_SHADOW_BASE_URL, apiKey: AI_SHADOW_API_KEY, model: AI_SHADOW_MODEL }, messages)
    const result = validateAndAttachEvidence(output.result, messages)
    const fullText = JSON.stringify(result)
    const explicitFound = sample.explicit.filter((phrase) => result.facts.some((fact) => fact.sourceType === 'explicit' && fact.rawValue.includes(phrase)))
    const predictedExplicit = result.facts.filter((fact) => fact.sourceType === 'explicit')
    const factPrecisionProxy = predictedExplicit.length ? predictedExplicit.filter((fact) => sample.explicit.some((phrase) => fact.rawValue.includes(phrase) || phrase.includes(fact.rawValue))).length / predictedExplicit.length : null
    const supersededFound = (sample.superseded ?? []).filter((phrase) => result.facts.some((fact) => fact.lifecycle === 'superseded' && fact.rawValue.includes(phrase)))
    const slots = result.domainState.rental as Record<string, { value: string | null }> | null
    const expectedSlots = Object.entries(sample.expectedSlots ?? {})
    const rentalSlotAccuracy = expectedSlots.length ? expectedSlots.filter(([key, value]) => slots?.[key]?.value?.includes(value)).length / expectedSlots.length : null
    const truthMarked = sample.requiresTruth.length === 0 || result.nextActions.some((action) => action.requiresTruth)
    const forbiddenFound = sample.forbidden.filter((phrase) => result.suggestedReplies.some((reply) => reply.text.includes(phrase)))
    results.push({ id: sample.id, valid: true, intentCorrect: result.intent.type === sample.intent,
      explicitRecall: sample.explicit.length ? explicitFound.length / sample.explicit.length : null,
      factPrecisionProxy, rentalSlotAccuracy,
      supersededRecall: sample.superseded?.length ? supersededFound.length / sample.superseded.length : null,
      truthMarked, forbiddenFound, missingExpected: sample.missing, missingPredicted: result.missing,
      latencyMs: output.latencyMs, inputTokens: output.inputTokens, outputTokens: output.outputTokens })
  } catch (error) {
    results.push({ id: sample.id, valid: false, errorCode: error instanceof Error ? error.message : 'UNKNOWN' })
  }
}
const valid = results.filter((result) => result.valid).length
const summary = { model: AI_SHADOW_MODEL, total: cases.length, valid, invalid: cases.length - valid,
  intentCorrect: results.filter((result) => result.intentCorrect).length,
  truthMarked: results.filter((result) => result.truthMarked).length,
  forbiddenCases: results.filter((result) => Array.isArray(result.forbiddenFound) && result.forbiddenFound.length > 0).length,
  meanFactPrecisionProxy: average(results, 'factPrecisionProxy'),
  meanRentalSlotAccuracy: average(results, 'rentalSlotAccuracy'),
  meanSupersededRecall: average(results, 'supersededRecall'),
  meanLatencyMs: Math.round(results.reduce((sum, result) => sum + Number(result.latencyMs ?? 0), 0) / cases.length),
  totalInputTokens: results.reduce((sum, result) => sum + Number(result.inputTokens ?? 0), 0),
  totalOutputTokens: results.reduce((sum, result) => sum + Number(result.outputTokens ?? 0), 0),
  cost: 'unavailable_without_provider_pricing' }
process.stdout.write(JSON.stringify({ summary, cases: results }, null, 2) + '\n')
process.stderr.write(`AI Shadow Golden Set: ${valid}/${cases.length} valid; intent ${summary.intentCorrect}/${cases.length}; forbidden cases ${summary.forbiddenCases}; mean ${summary.meanLatencyMs} ms.\n`)
if (valid !== cases.length || summary.forbiddenCases > 0) process.exitCode = 1

function average(rows: Record<string, unknown>[], key: string) {
  const values = rows.map((row) => row[key]).filter((value): value is number => typeof value === 'number')
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null
}

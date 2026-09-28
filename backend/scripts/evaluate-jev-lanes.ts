/** Opt-in A/B/C evaluation over synthetic Golden Set only. Never used by production services. */
import 'dotenv/config'
import { readFileSync } from 'node:fs'
import { callAIShadow } from '../src/services/ai-shadow-provider.js'
import { validateAndAttachEvidence } from '../src/services/ai-shadow-contract.js'
import { callJevDecisions } from './jev-decision.js'

type Golden = { id: string; messages: string[]; intent: string }
type Label = { id: string; stage: string; requiresTruth: boolean; risks: string[]; nextAction: string }
type Decision = { intent: string; stage: string; requiresTruth: boolean; risks: string[]; nextAction: string; intentConfidence: number | null; trueIntentProbability: number | null }
type Outcome = { id: string; lane: 'llm' | 'jev' | 'hybrid'; decision?: Decision; valid: boolean; latencyMs?: number; inputTokens?: number | null; outputTokens?: number | null; errorCode?: string }
const golden = JSON.parse(readFileSync(new URL('../tests/fixtures/ai-shadow-golden.json', import.meta.url), 'utf8')) as Golden[]
const labels = JSON.parse(readFileSync(new URL('../tests/fixtures/ai-shadow-closed-decisions.json', import.meta.url), 'utf8')) as Label[]
const byLabel = new Map(labels.map((label) => [label.id, label]))
if (golden.length !== labels.length || golden.some((item) => !byLabel.has(item.id))) throw new Error('GOLDEN_LABEL_MISMATCH')

const llm = process.env.AI_SHADOW_BASE_URL && process.env.AI_SHADOW_API_KEY && process.env.AI_SHADOW_MODEL
  ? { baseUrl: process.env.AI_SHADOW_BASE_URL, apiKey: process.env.AI_SHADOW_API_KEY, model: process.env.AI_SHADOW_MODEL } : null
const jev = process.env.TYPESAFE_API_KEY
  ? { apiKey: process.env.TYPESAFE_API_KEY, model: process.env.JEV_EVAL_MODEL ?? 'jev-latest', baseUrl: process.env.TYPESAFE_BASE_URL } : null
if (!llm && !jev) {
  process.stderr.write('No private credentials: configure TYPESAFE_API_KEY and/or AI_SHADOW_BASE_URL, AI_SHADOW_API_KEY, AI_SHADOW_MODEL. No calls made.\n')
  process.exit(2)
}
const repeats = Number(process.env.AI_SHADOW_EVAL_REPEATS ?? 1)
if (!Number.isInteger(repeats) || repeats < 1 || repeats > 3) throw new Error('AI_SHADOW_EVAL_REPEATS must be 1..3')
const outcomes: Outcome[] = []

for (let repeat = 1; repeat <= repeats; repeat++) {
  for (const sample of golden) {
    const messages = sample.messages.map((content, index) => ({ id: `synthetic-${sample.id}-${index + 1}`, content, direction: 'inbound', createdAt: new Date('2026-09-28T00:00:00Z') }))
    let a: Outcome | null = null
    let b: Outcome | null = null
    if (llm) {
      try {
        const output = await callAIShadow(llm, messages)
        const result = validateAndAttachEvidence(output.result, messages)
        // Risk/action are free text in Contract v1: these are lexical proxies, not adjudicated model classes.
        const riskText = result.risks.join(' ')
        const actionText = result.nextActions[0]?.action ?? ''
        const decision: Decision = { intent: result.intent.type, stage: result.stage,
          requiresTruth: result.nextActions.some((action) => action.requiresTruth),
          risks: riskFlags(riskText), nextAction: actionCategory(actionText), intentConfidence: result.intent.confidence, trueIntentProbability: null }
        a = { id: sample.id, lane: 'llm', decision, valid: true, latencyMs: output.latencyMs, inputTokens: output.inputTokens, outputTokens: output.outputTokens }
      } catch (error) { a = { id: sample.id, lane: 'llm', valid: false, errorCode: safeError(error) } }
      outcomes.push({ ...a, id: `${sample.id}#${repeat}` })
    }
    if (jev) {
      try {
        const output = await callJevDecisions(jev, sample.messages)
        const answers = output.result.answers
        const threshold = 0.5 // Evaluation threshold only; not a production escalation rule.
        const decision: Decision = { intent: answers.intent.choice, stage: answers.stage.choice,
          requiresTruth: answers.requires_truth.noul >= threshold,
          risks: [answers.complaint_risk.noul >= threshold && 'complaint', answers.refund_risk.noul >= threshold && 'refund', answers.safety_risk.noul >= threshold && 'safety'].filter((value): value is string => Boolean(value)),
          nextAction: answers.next_action.choice, intentConfidence: answers.intent.probabilities[answers.intent.choice] ?? null,
          trueIntentProbability: answers.intent.probabilities[sample.intent] ?? null }
        b = { id: sample.id, lane: 'jev', decision, valid: true, latencyMs: output.latencyMs, inputTokens: output.result.usage?.input_tokens ?? null, outputTokens: output.result.usage?.output_tokens ?? null }
      } catch (error) { b = { id: sample.id, lane: 'jev', valid: false, errorCode: safeError(error) } }
      outcomes.push({ ...b, id: `${sample.id}#${repeat}` })
    }
    if (a && b) outcomes.push(a.valid && b.valid
      ? { id: `${sample.id}#${repeat}`, lane: 'hybrid', valid: true, decision: b.decision,
        latencyMs: (a.latencyMs ?? 0) + (b.latencyMs ?? 0), inputTokens: (a.inputTokens ?? 0) + (b.inputTokens ?? 0), outputTokens: (a.outputTokens ?? 0) + (b.outputTokens ?? 0) }
      : { id: `${sample.id}#${repeat}`, lane: 'hybrid', valid: false, errorCode: 'COMPONENT_FAILED' })
  }
}

const report = { scope: 'synthetic Golden Set only; no production traffic', repeats,
  labels: 'provisional annotations; stage and action categories need independent business review',
  caveat: 'LLM risk and nextAction are lexical proxies of free text; hybrid combines Jev closed decisions with validated LLM open extraction without execution. Hybrid latency is the sum of sequential calls in this runner, not parallel production latency.',
  lanes: (['llm', 'jev', 'hybrid'] as const).map((lane) => summarize(lane, outcomes.filter((item) => item.lane === lane))),
  cases: outcomes }
process.stdout.write(JSON.stringify(report, null, 2) + '\n')
process.stderr.write(report.lanes.map((lane) => `${lane.lane}: ${lane.valid}/${lane.total} valid, intent=${lane.intentAccuracy ?? 'n/a'}, truth=${lane.requiresTruthAccuracy ?? 'n/a'}, latency=${lane.meanLatencyMs ?? 'n/a'}ms`).join(' | ') + '\n')
if (outcomes.some((item) => !item.valid)) process.exitCode = 1

function summarize(lane: Outcome['lane'], rows: Outcome[]) {
  const good = rows.filter((item) => item.valid && item.decision)
  const checks = good.map((item) => ({ item, label: byLabel.get(item.id.split('#')[0]!)! }))
  const accuracy = (predicate: (item: Outcome, label: Label & Golden) => boolean) => checks.length ? checks.filter(({ item, label }) => predicate(item, { ...golden.find((g) => g.id === label.id)!, ...label })).length / checks.length : null
  const riskCounts = { tp: 0, fp: 0, fn: 0 }
  for (const { item, label } of checks) {
    for (const flag of ['complaint', 'refund', 'safety']) {
      const predicted = item.decision!.risks.includes(flag), actual = label.risks.includes(flag)
      if (predicted && actual) riskCounts.tp++
      if (predicted && !actual) riskCounts.fp++
      if (!predicted && actual) riskCounts.fn++
    }
  }
  return { lane, total: rows.length, valid: good.length, failures: rows.length - good.length,
    intentAccuracy: accuracy((item, label) => item.decision!.intent === label.intent),
    stageAccuracy: accuracy((item, label) => item.decision!.stage === label.stage),
    requiresTruthAccuracy: accuracy((item, label) => item.decision!.requiresTruth === label.requiresTruth),
    nextActionAccuracy: accuracy((item, label) => item.decision!.nextAction === label.nextAction),
    riskPrecision: riskCounts.tp + riskCounts.fp ? riskCounts.tp / (riskCounts.tp + riskCounts.fp) : null,
    riskRecall: riskCounts.tp + riskCounts.fn ? riskCounts.tp / (riskCounts.tp + riskCounts.fn) : null,
    meanIntentBrier: mean(checks.map(({ item }) => item.decision!.trueIntentProbability === null ? null : (1 - item.decision!.trueIntentProbability!) ** 2)),
    highConfidenceIntentAccuracy: (() => {
      const selected = checks.filter(({ item }) => (item.decision!.intentConfidence ?? 0) >= 0.8)
      return selected.length ? selected.filter(({ item, label }) => item.decision!.intent === golden.find((g) => g.id === label.id)!.intent).length / selected.length : null
    })(),
    highConfidenceCoverage: checks.length ? checks.filter(({ item }) => (item.decision!.intentConfidence ?? 0) >= 0.8).length / checks.length : null,
    meanLatencyMs: mean(good.map((item) => item.latencyMs ?? null)),
    inputTokens: good.reduce((sum, item) => sum + (item.inputTokens ?? 0), 0),
    outputTokens: good.reduce((sum, item) => sum + (item.outputTokens ?? 0), 0),
    stability: repeats > 1 ? stability(good) : null,
    estimatedCostUsd: lane === 'jev' ? good.reduce((sum, item) => sum + (item.inputTokens ?? 0), 0) * 0.042 / 1_000_000 : null,
    costNote: lane === 'jev' ? 'Estimate using TypeSafe published $0.042/M input tokens; not billed amount' : 'LLM unit price unknown; hybrid cost includes LLM and Jev' }
}
function riskFlags(text: string) {
  return [/(投诉|抱怨|complain)/i.test(text) && 'complaint', /(退款|赔偿|退费|refund)/i.test(text) && 'refund', /(安全|抛锚|故障|事故|safety|breakdown)/i.test(text) && 'safety'].filter((value): value is string => Boolean(value))
}
function actionCategory(text: string) {
  if (/(人工|升级|转交|escalat)/i.test(text)) return 'escalate_human'
  if (/(查询|核对|核实|查看|库存|价格|订单|退款|truth)/i.test(text)) return 'query_truth'
  if (/(询问|确认|追问|请.*提供|ask)/i.test(text)) return 'ask_missing_info'
  if (/(等待|wait)/i.test(text)) return 'wait_customer'
  return 'other'
}
function mean(values: Array<number | null>) { const numbers = values.filter((value): value is number => value !== null); return numbers.length ? numbers.reduce((a, b) => a + b, 0) / numbers.length : null }
function stability(rows: Outcome[]) {
  const byCase = new Map<string, string[]>()
  for (const row of rows) { const id = row.id.split('#')[0]!; const { intent, stage, requiresTruth, risks, nextAction } = row.decision!; byCase.set(id, [...(byCase.get(id) ?? []), JSON.stringify({ intent, stage, requiresTruth, risks, nextAction })]) }
  return [...byCase.values()].filter((values) => values.length > 1 && new Set(values).size === 1).length / byCase.size
}
function safeError(error: unknown) { return error instanceof Error && /^(JEV_|PROVIDER_|INVALID_EVIDENCE_REFERENCE|UNSUPPORTED_EXPLICIT_FACT)/.test(error.message) ? error.message.slice(0, 80) : 'VALIDATION_OR_PROVIDER_FAILURE' }

/** Experimental-only Jev adapter. No import from the production Conversation or Attention paths. */
import { z } from 'zod'

const choices = <T extends readonly [string, string, ...string[]]>(values: T) => z.object({
  type: z.literal('choice'), choice: z.enum(values), confidence: z.number().min(0).max(1),
  probabilities: z.record(z.number().min(0).max(1))
})
const noul = z.object({ type: z.literal('noul'), noul: z.number().min(0).max(1) })
const responseSchema = z.object({
  model: z.string(),
  answers: z.object({
    intent: choices(['rental', 'order', 'complaint', 'refund', 'breakdown', 'cooperation', 'chitchat', 'unknown']),
    stage: choices(['discovering', 'clarifying', 'ready_for_truth', 'handling', 'resolved', 'unknown']),
    requires_truth: noul, complaint_risk: noul, refund_risk: noul, safety_risk: noul,
    next_action: choices(['ask_missing_info', 'query_truth', 'escalate_human', 'wait_customer', 'other'])
  }),
  usage: z.object({ input_tokens: z.number().int().nonnegative(), output_tokens: z.number().int().nonnegative() }).optional()
})

export function buildJevRequest(messages: string[], model: string) {
  return {
    model,
    state: { conversation: messages.map((content, index) => ({ ordinal: index + 1, content })) },
    questions: {
      intent: { type: 'choice', instructions: 'Choose the primary current customer intent from the entire conversation. Preserve uncertainty.', criteria: {
        rental: 'New campervan rental inquiry', order: 'Existing order or booking status', complaint: 'Complaint about service',
        refund: 'Refund or cancellation request', breakdown: 'Vehicle breakdown or emergency', cooperation: 'Business cooperation',
        chitchat: 'Social conversation without business request', unknown: 'Not enough information to classify'
      } },
      stage: { type: 'choice', instructions: 'Choose the current customer interaction stage; do not assume an order was made.', criteria: {
        discovering: 'Initial broad exploration', clarifying: 'Collecting or reconciling requirements', ready_for_truth: 'Needs live business data before answer',
        handling: 'Existing issue or request being handled', resolved: 'Explicitly completed', unknown: 'Cannot determine'
      } },
      requires_truth: { type: 'noul', instructions: 'Does the next useful response require live business truth such as availability, price, order, refund, policy, or repair status?' },
      complaint_risk: { type: 'noul', instructions: 'Does the customer express a complaint about service or delivery?' },
      refund_risk: { type: 'noul', instructions: 'Does the customer request a refund, cancellation compensation, or reimbursement?' },
      safety_risk: { type: 'noul', instructions: 'Does the customer describe an immediate vehicle safety or breakdown issue?' },
      next_action: { type: 'choice', instructions: 'Choose the safest next action category, not a customer-facing sentence. Never execute it.', criteria: {
        ask_missing_info: 'Ask the customer for missing or conflicting details', query_truth: 'Check authoritative business data first',
        escalate_human: 'Bring a human operator into the case', wait_customer: 'Wait for customer response', other: 'No listed action fits'
      } }
    }
  }
}

export type JevDecision = ReturnType<typeof parseJevResponse>
export function parseJevResponse(raw: unknown) {
  const result = responseSchema.parse(raw)
  for (const key of ['intent', 'stage', 'next_action'] as const) {
    const answer = result.answers[key]
    if (!(answer.choice in answer.probabilities)) throw new Error(`JEV_MISSING_CHOICE_PROBABILITY_${key}`)
  }
  return result
}

export async function callJevDecisions(config: { apiKey: string; model: string; baseUrl?: string }, messages: string[]) {
  const base = new URL(config.baseUrl ?? 'https://api.typesafe.ai')
  if (base.protocol !== 'https:' || base.username || base.password) throw new Error('JEV_INVALID_BASE_URL')
  const url = new URL('/v1/systemone', base)
  const request = buildJevRequest(messages, config.model)
  const started = Date.now()
  let response: Response
  try {
    response = await fetch(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify(request) })
  } catch { throw new Error('JEV_UNAVAILABLE') }
  if (!response.ok) throw new Error('JEV_HTTP_ERROR')
  let raw: unknown
  try {
    const body = await response.text()
    if (body.length > 100_000) throw new Error('large')
    raw = JSON.parse(body)
  } catch { throw new Error('JEV_INVALID_RESPONSE') }
  return { result: parseJevResponse(raw), latencyMs: Date.now() - started }
}

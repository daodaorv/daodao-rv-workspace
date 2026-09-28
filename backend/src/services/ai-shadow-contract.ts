import { z } from 'zod'

export const ANALYSIS_VERSION = 'customer-understanding-v1'
export const PROMPT_VERSION = 'customer-understanding-v1'

const evidenceOrdinal = z.number().int().positive()
const text = z.string().trim().max(2000)
const fact = z.object({
  key: z.string().trim().min(1).max(80),
  rawValue: text,
  normalizedValue: z.union([z.string().max(500), z.number(), z.boolean(), z.null()]),
  sourceType: z.enum(['explicit', 'inferred']),
  confidence: z.number().min(0).max(1),
  lifecycle: z.enum(['active', 'superseded', 'ambiguous']),
  evidence: z.array(evidenceOrdinal).min(1).max(8)
}).strict()

const slot = z.object({ value: text.nullable(), precision: z.enum(['exact', 'approximate', 'unknown']), evidence: z.array(evidenceOrdinal).max(8) }).strict()

export const customerUnderstandingSchema = z.object({
  intent: z.object({ type: z.enum(['rental', 'order', 'complaint', 'refund', 'breakdown', 'cooperation', 'chitchat', 'unknown']), confidence: z.number().min(0).max(1) }).strict(),
  summary: text,
  facts: z.array(fact).max(60),
  missing: z.array(text).max(20),
  stage: z.enum(['discovering', 'clarifying', 'ready_for_truth', 'handling', 'resolved', 'unknown']),
  nextActions: z.array(z.object({ action: text, requiresTruth: z.boolean(), reason: text }).strict()).max(10),
  suggestedReplies: z.array(z.object({ text, purpose: text }).strict()).max(5),
  risks: z.array(text).max(20),
  domainState: z.object({ rental: z.object({
    departureCity: slot, destination: slot, departureDate: slot, returnDate: slot,
    duration: slot, partySize: slot, vehiclePreference: slot
  }).strict().nullable() }).strict(),
  proposedInquiryPatch: z.object({ summary: text.nullable(), details: z.record(z.union([z.string().max(500), z.number(), z.boolean(), z.null()])) }).strict().nullable()
}).strict()

export type CustomerUnderstanding = z.infer<typeof customerUnderstandingSchema>
export type InputMessage = { id: string; content: string; direction: string; createdAt: Date }

/** The model receives ordinals only. The stored result contains message IDs, never naked ordinals. */
export function validateAndAttachEvidence(raw: unknown, messages: InputMessage[]) {
  const result = customerUnderstandingSchema.parse(raw)
  const byOrdinal = new Map(messages.map((message, index) => [index + 1, message.id]))
  const mapEvidence = (ordinals: number[]) => ordinals.map((ordinal) => {
    const id = byOrdinal.get(ordinal)
    if (!id) throw new Error('INVALID_EVIDENCE_REFERENCE')
    return { ordinal, messageId: id }
  })
  return {
    ...result,
    facts: result.facts.map((item) => {
      if (item.sourceType === 'explicit' && !item.evidence.some((ordinal) => messages[ordinal - 1]?.content.includes(item.rawValue))) {
        throw new Error('UNSUPPORTED_EXPLICIT_FACT')
      }
      return { ...item, evidence: mapEvidence(item.evidence) }
    }),
    domainState: { rental: result.domainState.rental && Object.fromEntries(
      Object.entries(result.domainState.rental).map(([key, value]) => [key, { ...value, evidence: mapEvidence(value.evidence) }])
    ) }
  }
}

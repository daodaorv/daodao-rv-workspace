import type { Prisma, PrismaClient } from '@prisma/client'
import { ZodError } from 'zod'
import { ANALYSIS_VERSION, PROMPT_VERSION, validateAndAttachEvidence } from './ai-shadow-contract.js'
import { AIShadowError, callAIShadow } from './ai-shadow-provider.js'

type Database = PrismaClient
type Provider = typeof callAIShadow

function providerConfig() {
  const { AI_SHADOW_ENABLED, AI_SHADOW_BASE_URL, AI_SHADOW_API_KEY, AI_SHADOW_MODEL } = process.env
  return AI_SHADOW_ENABLED === 'true' && AI_SHADOW_BASE_URL && AI_SHADOW_API_KEY && AI_SHADOW_MODEL
    ? { baseUrl: AI_SHADOW_BASE_URL, apiKey: AI_SHADOW_API_KEY, model: AI_SHADOW_MODEL }
    : null
}

async function latestMessage(db: Database, conversationId: string) {
  return db.conversationMessage.findFirst({ where: { conversationId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { id: true } })
}

export async function getAIShadow(db: Database, conversationId: string) {
  const latest = await latestMessage(db, conversationId)
  const current = latest && await db.aIShadowAnalysis.findFirst({
    where: { conversationId, analysisVersion: ANALYSIS_VERSION, throughMessageId: latest.id, status: 'completed' },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
  })
  const analysis = current || await db.aIShadowAnalysis.findFirst({ where: { conversationId, analysisVersion: ANALYSIS_VERSION }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] })
  const enabled = Boolean(providerConfig())
  return { analysis, freshness: !analysis || (analysis.status !== 'completed' && analysis.throughMessageId === latest?.id) ? 'unavailable' : analysis.throughMessageId === latest?.id ? 'current' : 'stale', enabled, latestMessageId: latest?.id ?? null }
}

export async function analyzeAIShadow(db: Database, conversationId: string, provider: Provider = callAIShadow) {
  const config = providerConfig()
  if (!config) return { ...await getAIShadow(db, conversationId), reason: 'NOT_CONFIGURED' }
  const messages = await db.conversationMessage.findMany({
    where: { conversationId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, content: true, direction: true, createdAt: true }, take: 201
  })
  if (!messages.length) return { ...await getAIShadow(db, conversationId), reason: 'NO_MESSAGES' }
  // Refuse truncated evidence windows rather than claiming a full-conversation snapshot.
  if (messages.length > 200) return { ...await getAIShadow(db, conversationId), reason: 'TOO_MANY_MESSAGES' }
  if (messages.reduce((size, message) => size + message.content.length, 0) > 100_000) return { ...await getAIShadow(db, conversationId), reason: 'CONTEXT_TOO_LARGE' }
  const throughMessageId = messages[messages.length - 1]!.id
  const existing = await db.aIShadowAnalysis.findFirst({
    where: { conversationId, analysisVersion: ANALYSIS_VERSION, promptVersion: PROMPT_VERSION, throughMessageId, status: 'completed' },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
  })
  if (existing) return getAIShadow(db, conversationId)
  const started = Date.now()
  try {
    const output = await provider(config, messages)
    const result = validateAndAttachEvidence(output.result, messages)
    const analysis = await db.aIShadowAnalysis.create({ data: {
      conversationId, analysisVersion: ANALYSIS_VERSION, throughMessageId, status: 'completed',
      result: result as Prisma.InputJsonValue, model: config.model, promptVersion: PROMPT_VERSION,
      latencyMs: output.latencyMs, inputTokens: output.inputTokens, outputTokens: output.outputTokens
    } })
    const latest = await latestMessage(db, conversationId)
    return { analysis, freshness: latest?.id === throughMessageId ? 'current' : 'stale', enabled: true, latestMessageId: latest?.id ?? null }
  } catch (error) {
    const errorCode = error instanceof AIShadowError ? error.code : error instanceof ZodError ? 'CONTRACT_INVALID' : error instanceof Error && ['INVALID_EVIDENCE_REFERENCE', 'UNSUPPORTED_EXPLICIT_FACT'].includes(error.message) ? error.message : 'ANALYSIS_FAILED'
    const analysis = await db.aIShadowAnalysis.create({ data: {
      conversationId, analysisVersion: ANALYSIS_VERSION, throughMessageId, status: 'failed',
      promptVersion: PROMPT_VERSION, model: config.model, latencyMs: Date.now() - started, errorCode
    } })
    const latest = await latestMessage(db, conversationId)
    return { analysis, freshness: latest?.id === throughMessageId ? 'current' : 'stale', enabled: true, latestMessageId: latest?.id ?? null }
  }
}

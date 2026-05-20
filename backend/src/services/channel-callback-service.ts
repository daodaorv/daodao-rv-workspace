import crypto from 'node:crypto'
import { env } from '../config/env.js'

export type SignedChannelCallbackPayload = Record<string, unknown> & {
  channel?: unknown
  channelTransactionNo?: unknown
  timestamp?: unknown
  nonce?: unknown
  signature?: unknown
}

export type ChannelCallbackVerificationResult = {
  verified: boolean
  signatureStatus: 'verified' | 'invalid' | 'missing_secret'
  errorMessage?: string
}

function normalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => normalizeValue(item))
  }
  if (value && typeof value === 'object') {
    const source = value as Record<string, unknown>
    return Object.keys(source)
      .filter((key) => source[key] !== undefined && key !== 'signature')
      .sort()
      .reduce<Record<string, unknown>>((result, key) => {
        result[key] = normalizeValue(source[key])
        return result
      }, {})
  }
  return value
}

function canonicalizePayload(payload: Record<string, unknown>) {
  return JSON.stringify(normalizeValue(payload))
}

function parseChannelSecrets() {
  const secrets = new Map<string, string>()
  const source = env.CHANNEL_CALLBACK_SECRETS.trim()
  if (!source) {
    return secrets
  }

  if (source.startsWith('{')) {
    const parsed = JSON.parse(source) as Record<string, unknown>
    for (const [channel, secret] of Object.entries(parsed)) {
      if (typeof secret === 'string' && secret.trim()) {
        secrets.set(channel, secret.trim())
      }
    }
    return secrets
  }

  for (const segment of source.split(',')) {
    const [channel, ...secretParts] = segment.split(':')
    const secret = secretParts.join(':').trim()
    if (channel?.trim() && secret) {
      secrets.set(channel.trim(), secret)
    }
  }
  return secrets
}

export function getChannelCallbackSecret(channel: string) {
  return parseChannelSecrets().get(channel) ?? null
}

export function signChannelCallbackPayload(payload: Record<string, unknown>, secret: string) {
  return crypto
    .createHmac('sha256', secret)
    .update(canonicalizePayload(payload))
    .digest('hex')
}

function timingSafeEquals(left: string, right: string) {
  const leftBuffer = Buffer.from(left)
  const rightBuffer = Buffer.from(right)
  if (leftBuffer.length !== rightBuffer.length) {
    return false
  }
  return crypto.timingSafeEqual(leftBuffer, rightBuffer)
}

export function verifyChannelCallbackPayload(payload: SignedChannelCallbackPayload): ChannelCallbackVerificationResult {
  const channel = typeof payload.channel === 'string' ? payload.channel.trim() : ''
  const signature = typeof payload.signature === 'string' ? payload.signature.trim() : ''
  const secret = channel ? getChannelCallbackSecret(channel) : null

  if (!secret) {
    return {
      verified: false,
      signatureStatus: 'missing_secret',
      errorMessage: 'channel callback secret is not configured'
    }
  }

  const expected = signChannelCallbackPayload(payload, secret)
  if (!signature || !timingSafeEquals(signature, expected)) {
    return {
      verified: false,
      signatureStatus: 'invalid',
      errorMessage: 'channel callback signature verification failed'
    }
  }

  return {
    verified: true,
    signatureStatus: 'verified'
  }
}

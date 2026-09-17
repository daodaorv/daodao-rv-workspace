import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { signJunziqianFields } from './junziqian-auth.js'

// Provider protocol only. No business route is allowed to treat these calls as approval to sign.
export const JUNZIQIAN_SANDBOX_URL = 'https://api.sandbox.junziqian.com'
export const JUNZIQIAN_PRODUCTION_URL = 'https://api.junziqian.com'

export interface JunziqianCredentials {
  appKey: string
  appSecret: string
}

export class JunziqianError extends Error {
  readonly code: string
  constructor(code: string) {
    super(`君子签请求未完成（${code}）`)
    this.name = 'JunziqianError'
    this.code = code
  }
}

function validateCredentials(credentials: JunziqianCredentials) {
  if (!credentials.appKey?.trim() || !credentials.appSecret?.trim()) {
    throw new JunziqianError('MISSING_CREDENTIALS')
  }
}

export function buildJunziqianAuth(
  credentials: JunziqianCredentials,
  timestamp = Date.now(),
  nonce = randomBytes(16).toString('hex')
) {
  validateCredentials(credentials)
  if (!Number.isSafeInteger(timestamp) || timestamp <= 0 || !/^[0-9a-f]{32}$/.test(nonce)) {
    throw new JunziqianError('INVALID_AUTH_INPUT')
  }
  return signJunziqianFields(credentials.appKey, credentials.appSecret, timestamp, nonce)
}

export type JunziqianSignStatus = 'unsigned' | 'signed' | 'refused' | 'preserved' | 'invalidated'
export function parseJunziqianSignStatus(value: unknown): JunziqianSignStatus {
  const statuses = ['unsigned', 'signed', 'refused', 'preserved', 'invalidated'] as const
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 4) {
    throw new JunziqianError('INVALID_SIGN_STATUS')
  }
  return statuses[value]
}

/** Verify original decoded form strings BEFORE JSON parsing. This does not persist/deduplicate callbacks. */
export function verifyJunziqianCallback(
  rawForm: string,
  credentials: JunziqianCredentials,
  now = Date.now(),
  maxAgeMs = 15 * 60 * 1000
): { method: string; version: string; data: string; timestamp: number; eventKey: string } | null {
  validateCredentials(credentials)
  if (!Number.isSafeInteger(now) || !Number.isSafeInteger(maxAgeMs) || maxAgeMs <= 0) return null
  if (Buffer.byteLength(rawForm, 'utf8') > 256 * 1024) return null
  const form = new URLSearchParams(rawForm)
  const keys = ['method', 'version', 'data', 'timestamp', 'sign', 'appkey']
  if ([...form.keys()].some(key => !keys.includes(key))) return null
  if (keys.some(key => form.getAll(key).length !== 1 || !form.get(key))) return null
  const method = form.get('method')!
  const version = form.get('version')!
  const data = form.get('data')!
  const timestamp = form.get('timestamp')!
  const sign = form.get('sign')!
  if (form.get('appkey') !== credentials.appKey || !/^[a-f0-9]{40}$/.test(sign)) return null
  if (!/^\d{13}$/.test(timestamp) || !Number.isSafeInteger(Number(timestamp))) return null
  if (Number(timestamp) > now + 60_000 || now - Number(timestamp) > maxAgeMs) return null
  const expected = createHash('sha1')
    .update(`data${data}method${method}version${version}timestamp${timestamp}appKey${credentials.appKey}appSecret${credentials.appSecret}`, 'utf8')
    .digest()
  if (!timingSafeEqual(expected, Buffer.from(sign, 'hex'))) return null
  // Durable consumer must also deduplicate business event (applyNo + signer + status + optTime).
  return { method, version, data, timestamp: Number(timestamp), eventKey: createHash('sha256').update(sign).digest('hex') }
}

/** Read-only foundation: deliberately has no create, revoke, notify, authorise or auto-sign method. */
export class JunziqianReadClient {
  readonly #credentials: JunziqianCredentials
  readonly #serviceUrl: string
  readonly #fetch: typeof fetch
  readonly #timeoutMs: number

  constructor(options: JunziqianCredentials & { serviceUrl?: string; fetcher?: typeof fetch; timeoutMs?: number }) {
    validateCredentials(options)
    const serviceUrl = options.serviceUrl ?? JUNZIQIAN_SANDBOX_URL
    if (![JUNZIQIAN_SANDBOX_URL, JUNZIQIAN_PRODUCTION_URL].includes(serviceUrl)) {
      throw new JunziqianError('INVALID_SERVICE_URL')
    }
    const timeoutMs = options.timeoutMs ?? 10_000
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30_000) {
      throw new JunziqianError('INVALID_TIMEOUT')
    }
    this.#credentials = { appKey: options.appKey, appSecret: options.appSecret }
    this.#serviceUrl = serviceUrl
    this.#fetch = options.fetcher ?? fetch
    this.#timeoutMs = timeoutMs
  }

  async #post(path: string, parameters: Record<string, string> = {}): Promise<unknown> {
    const body = new URLSearchParams({ ...parameters, ...buildJunziqianAuth(this.#credentials) })
    try {
      const response = await this.#fetch(`${this.#serviceUrl}${path}`, {
        method: 'POST',
        body,
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(this.#timeoutMs)
      })
      if (!response.ok) throw new JunziqianError('HTTP_ERROR')
      const payload: unknown = await response.json()
      if (!payload || typeof payload !== 'object' || !('success' in payload) || typeof payload.success !== 'boolean') {
        throw new JunziqianError('INVALID_RESPONSE')
      }
      if (!payload.success) {
        // Never propagate provider msg/resultCode: they may contain submitted personal data or secrets.
        throw new JunziqianError('PROVIDER_REJECTED')
      }
      return 'data' in payload ? payload.data : undefined
    } catch (error) {
      if (error instanceof JunziqianError) throw error
      // Do not log fetch causes, response bodies, credentials or request parameters.
      throw new JunziqianError('TRANSPORT_OR_RESPONSE_ERROR')
    }
  }

  async ping(): Promise<void> {
    await this.#post('/v2/ping')
  }

  async organizationAuditStatus(email: string): Promise<'pending' | 'approved' | 'rejected'> {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new JunziqianError('INVALID_EMAIL')
    const data = await this.#post('/v2/user/organizationAuditStatus', { emailOrMobile: email })
    if (!data || typeof data !== 'object' || !('status' in data) || ![0, 1, 2].includes(data.status as number)) {
      throw new JunziqianError('INVALID_AUDIT_STATUS')
    }
    return (['pending', 'approved', 'rejected'] as const)[data.status as number]
  }

  async signStatus(applyNo: string): Promise<JunziqianSignStatus> {
    if (!/^APL[A-Za-z0-9_-]{1,100}$/.test(applyNo)) throw new JunziqianError('INVALID_APPLY_NO')
    // No signer parameters: this queries the whole contract, not a single signatory.
    return parseJunziqianSignStatus(await this.#post('/v2/sign/status', { applyNo }))
  }
}

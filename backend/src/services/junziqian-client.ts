import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { signJunziqianFields } from '../lib/junziqian-auth.js'

const safeProviderCodes = new Set([
  'ACCOUNT_NOT_EXISTS', 'ACCOUNT_BALANCE_INSUFFICIENT', 'HTTP_PARAM_ERROR', 'HTTP_SIGN_TIMEOUT',
  'APPKEY_INACTIVE', 'PERMISSION_DENIED', 'PERMISSION_CLOSE', 'SERVICE_INTERNAL_ERROR',
  'BUSINESS_ERROR', 'NOT_INIT', 'REPEAT_DEAL', 'IDEN_AUTH_ERROR', 'SERV_CERT_NOT_APPLY',
  'CERT_NOT_APPLY', 'CONTRACT_NOT_EXISTS', 'SIGN_INFO_NOT_EXISTS', 'SIGN_STATUS_ERROR',
  'TEMPLATE_NOT_EXISTS', 'DFS_ERROR', 'LOCK_EXCEPTION'
])

/** Vendor protocol: developer prerequisites and async callback documentation. */
export interface JunziqianConfig {
  appKey: string
  appSecret: string
  environment?: 'sandbox' | 'production'
}

export class JunziqianError extends Error {
  readonly code: string
  constructor(code: string) {
    // Never expose upstream messages: they can contain identity numbers or credentials.
    super(`君子签请求失败（${code}）`)
    this.code = code
  }
}

export function junziqianConfigFromEnv(env = process.env): JunziqianConfig {
  const environment = env.JUNZIQIAN_ENVIRONMENT || 'sandbox'
  if (environment !== 'sandbox' && environment !== 'production') throw new JunziqianError('INVALID_ENVIRONMENT')
  const appKey = env.JUNZIQIAN_APP_KEY?.trim() || ''
  const appSecret = env.JUNZIQIAN_APP_SECRET?.trim() || ''
  if (!appKey || !appSecret) throw new JunziqianError('MISSING_CREDENTIALS')
  return { appKey, appSecret, environment }
}

export function junziqianAuth(config: JunziqianConfig, ts = Date.now(), nonce = randomBytes(16).toString('hex')) {
  if (!config.appKey?.trim() || !config.appSecret?.trim()) throw new JunziqianError('MISSING_CREDENTIALS')
  if (!Number.isSafeInteger(ts) || ts <= 0 || !/^[a-f0-9]{32}$/.test(nonce)) throw new JunziqianError('INVALID_SIGNATURE_INPUT')
  return signJunziqianFields(config.appKey, config.appSecret, ts, nonce)
}

export interface JunziqianCallback {
  method: string
  version: string
  timestamp: string
  data: string
  appkey: string
  sign: string
}

/** Verify the original data STRING before JSON parsing; reserialization invalidates signatures. */
export function verifyJunziqianCallback(input: JunziqianCallback & Record<string, unknown>, config: JunziqianConfig): boolean {
  const keys = ['method', 'version', 'timestamp', 'data', 'appkey', 'sign']
  if (keys.some(key => typeof input[key] !== 'string') || Object.keys(input).some(key => !keys.includes(key))) return false
  if (Object.values(input).some(value => typeof value !== 'string')) return false
  if (input.appkey !== config.appKey || !/^\d{13}$/.test(input.timestamp) || !/^[a-f0-9]{40}$/i.test(input.sign)) return false
  if (input.version !== '1.0.0') return false
  const expected = createHash('sha1').update(
    `data${input.data}method${input.method}version${input.version}timestamp${input.timestamp}appKey${input.appkey}appSecret${config.appSecret}`,
    'utf8'
  ).digest()
  return timingSafeEqual(expected, Buffer.from(input.sign, 'hex'))
  // Provider supports delayed/manual retries: persistence must deduplicate events, not reject old timestamps.
}

export type JunziqianStatus = 'pending' | 'signed' | 'refused' | 'preserved' | 'voided'
export function mapJunziqianStatus(value: unknown): JunziqianStatus {
  const statuses: Record<number, JunziqianStatus> = { 0: 'pending', 1: 'signed', 2: 'refused', 3: 'preserved', 4: 'voided' }
  if (typeof value !== 'number' || !Number.isInteger(value) || !(value in statuses)) throw new JunziqianError('INVALID_STATUS')
  return statuses[value]
}

export interface JunziqianSigner {
  fullName: string
  identityType: 1 | 2 | 3 | 4 | 11 | 12
  identityCard: string
  mobile?: string
  email?: string
  searchKey: string
}

export class JunziqianClient {
  private readonly baseUrl: string
  private readonly transport: typeof fetch
  private readonly config: JunziqianConfig
  constructor(config: JunziqianConfig, options: { fetch?: typeof fetch; serviceUrl?: string } = {}) {
    this.config = { ...config }
    if (!config.appKey?.trim() || !config.appSecret?.trim()) throw new JunziqianError('MISSING_CREDENTIALS')
    this.baseUrl = 'https://api.sandbox.junziqian.com'
    if (config.environment === 'production' || (options.serviceUrl && options.serviceUrl !== this.baseUrl)) throw new JunziqianError('SANDBOX_ONLY')
    this.transport = options.fetch ?? fetch
  }

  private async post(endpoint: string, params: Record<string, string> = {}, multipart = false): Promise<unknown> {
    const fields = { ...params, ...junziqianAuth(this.config) }
    const body = multipart ? new FormData() : new URLSearchParams()
    for (const [key, value] of Object.entries(fields)) body.append(key, value)
    let response: Response
    try {
      response = await this.transport(`${this.baseUrl}${endpoint}`, {
        method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(15000)
      })
    } catch {
      // An applySign timeout is ambiguous: never automatically retry contract creation.
      throw new JunziqianError('TRANSPORT_OR_RESPONSE_ERROR')
    }
    if (!response.ok) throw new JunziqianError(`HTTP_${response.status}`)
    let result: { success?: boolean; data?: unknown; resultCode?: unknown }
    try { result = await response.json() as typeof result } catch { throw new JunziqianError('TRANSPORT_OR_RESPONSE_ERROR') }
    if (!result || typeof result !== 'object') throw new JunziqianError('INVALID_RESPONSE')
    if (result.success !== true) {
      const code = typeof result.resultCode === 'string' && safeProviderCodes.has(result.resultCode)
        ? result.resultCode : 'PROVIDER_REJECTED'
      throw new JunziqianError(code)
    }
    return result.data
  }

  async ping(): Promise<void> { await this.post('/v2/ping') }

  async organizationStatus(email: string): Promise<number> {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new JunziqianError('INVALID_EMAIL')
    const data = await this.post('/v2/user/organizationAuditStatus', { emailOrMobile: email }) as { status?: unknown } | null
    if (!data || ![0, 1, 2].includes(data.status as number)) throw new JunziqianError('INVALID_RESPONSE')
    return data.status as number
  }

  async status(applyNo: string): Promise<JunziqianStatus> {
    return mapJunziqianStatus(await this.contractStatus(applyNo))
  }

  async contractStatus(applyNo: string): Promise<number> {
    if (!/^APL[a-zA-Z0-9_-]{1,100}$/.test(applyNo)) throw new JunziqianError('INVALID_APPLY_NUMBER')
    const value = await this.post('/v2/sign/status', { applyNo })
    mapJunziqianStatus(value)
    return value as number
  }

  async fileLink(applyNo: string): Promise<string> {
    if (await this.status(applyNo) !== 'preserved') throw new JunziqianError('NOT_PRESERVED')
    return this.linkResult(await this.post('/v2/sign/linkFile', { applyNo }))
  }

  async evidenceLink(applyNo: string, signer: JunziqianSigner): Promise<string> {
    if (await this.status(applyNo) !== 'preserved') throw new JunziqianError('NOT_PRESERVED')
    return this.linkResult(await this.post('/v2/sign/presLinkFile', {
      applyNo, fullName: signer.fullName, identityCard: signer.identityCard,
      identityType: String(signer.identityType), dealType: '1'
    }))
  }

  private linkResult(value: unknown): string {
    if (typeof value !== 'string') throw new JunziqianError('INVALID_RESPONSE')
    let url: URL
    try { url = new URL(value) } catch { throw new JunziqianError('INVALID_RESPONSE') }
    if (url.protocol !== 'https:' || url.username || url.password) throw new JunziqianError('UNSAFE_LINK')
    return value
  }

  async signingLink(applyNo: string, signer: Pick<JunziqianSigner, 'fullName' | 'identityCard' | 'identityType'>): Promise<string> {
    return this.linkResult(await this.post('/v2/sign/link', {
      applyNo, fullName: signer.fullName, identityCard: signer.identityCard,
      identityType: String(signer.identityType), validDays: '1', useCustomDomain: '1'
    }))
  }

  /** PDF API-template发起。模板正文和签字域均由君子签PDF模板维护。 */
  async createPdfTemplateContract(input: { title: string; templateNo: string; templateParams: Record<string, string>; signers: JunziqianSigner[]; callbackUrl: string }): Promise<string> {
    if (!input.title.trim() || input.title.length > 100 || !input.templateNo.trim() || !input.signers.length) throw new JunziqianError('INVALID_CONTRACT')
    const callback = new URL(input.callbackUrl)
    if (callback.protocol !== 'https:' || callback.username || callback.password) throw new JunziqianError('INVALID_CALLBACK')
    const identities = new Set<string>()
    for (const signer of input.signers) {
      if (!signer.fullName.trim() || !signer.identityCard.trim() || !signer.searchKey.trim()) throw new JunziqianError('INVALID_SIGNER')
      if (identities.has(signer.identityCard)) throw new JunziqianError('DUPLICATE_SIGNER')
      identities.add(signer.identityCard)
      if (signer.identityType >= 11 ? !signer.email : !/^1\d{10}$/.test(signer.mobile || '')) throw new JunziqianError('INVALID_SIGNER')
    }
    const data = await this.post('/v2/sign/applySign', {
      contractName: input.title, templateNo: input.templateNo, templateParams: JSON.stringify(input.templateParams), fileType: '4', positionType: '1',
      serverCa: '1', dealType: '0', canRefuse: '1', isArchive: '1', notifyUrl: input.callbackUrl,
      signatories: JSON.stringify(input.signers.map(signer => ({ ...signer, serverCaAuto: 0, noNeedVerify: 0, signLevel: 1 })))
    }, true)
    if (typeof data !== 'string' || !/^APL[a-zA-Z0-9]+$/.test(data)) throw new JunziqianError('INVALID_APPLY_NUMBER')
    return data
  }
}

export const signJunziqianRequest = junziqianAuth

export async function probeJunziqian(config: JunziqianConfig, email: string, options: { fetch?: typeof fetch; serviceUrl?: string } = {}) {
  const result: { connectivity: 'passed' | 'failed'; organization: 'unchecked' | 'pending' | 'approved' | 'rejected'; signingEnabled: false; errorCode: string | null } = {
    connectivity: 'failed', organization: 'unchecked', signingEnabled: false, errorCode: null
  }
  try {
    const client = new JunziqianClient(config, options)
    await client.ping()
    result.connectivity = 'passed'
    if (email) result.organization = (['pending', 'approved', 'rejected'] as const)[await client.organizationStatus(email)]
  } catch (error) {
    result.errorCode = error instanceof JunziqianError ? error.code : 'CHECK_FAILED'
  }
  return result
}

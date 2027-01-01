import { hasMainlandMobile, mainlandMobilePattern } from '../../lib/business-phone.js'
import { customAlphabet } from 'nanoid'
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import { z } from 'zod'
import { hashPassword, hashRefreshToken, verifyPassword } from '../../lib/auth.js'
import { createBusinessHttpError } from '../../lib/http-error.js'
import { success } from '../../lib/response.js'
import {
  type AccountWithLicense,
  createCustomerAccount,
  findAccountByInviteCode,
  findAccountByPhone,
  toUserPayload
} from '../../services/account-service.js'
import { settleRegistrationInviteReward } from '../../services/invite-reward-service.js'
import { createSession, revokeSession, rotateSession } from '../../services/session-service.js'
import { createHash, randomUUID } from 'node:crypto'
import { alipayConfig } from '../../services/online-payment-gateway.js'
import { getSystemSettingPayload } from '../../services/system-settings-service.js'
import { prisma } from '../../lib/prisma.js'
import { resetPaymentPassword, setPaymentPassword } from '../../services/payment-password-service.js'
import { smsChallenges } from '../../services/sms-challenge.js'

const inviteAlphabet = customAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 8)

const sendCodeSchema = z.object({
  phone: z.string().regex(mainlandMobilePattern, '请输入有效的手机号'),
  type: z.enum(['login', 'register', 'bind', 'reset_password', 'reset-password', 'payment-password-reset']).default('login')
})

const registerSchema = z.object({
  phone: z.string().min(11),
  code: z.string().min(4),
  password: z.string().min(6).optional(),
  nickname: z.string().optional(),
  inviteCode: z.string().trim().min(4).max(32).optional()
})

const loginSchema = z.object({
  phone: z.string().min(11),
  password: z.string().min(6)
})

const loginWithCodeSchema = z.object({
  phone: z.string().min(11),
  code: z.string().min(4)
})

const resetPasswordSchema = z.object({
  phone: z.string().min(11),
  code: z.string().min(4),
  password: z.string().min(6)
})
const paymentPasswordSchema = z.object({ oldPassword: z.string().optional(), newPassword: z.string() }).strict()
const paymentPasswordResetSchema = z.object({ phone: z.string().min(11), code: z.string().min(4), newPassword: z.string() }).strict()

const platformLoginSchema = z.object({
  code: z.string().min(1)
})
const bindWechatIdentitySchema = z.object({ code: z.string().trim().min(1) })

const usernameLoginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(6)
})

const refreshTokenSchema = z.object({
  refreshToken: z.string().min(10)
})

const bindPhoneSchema = z.object({
  phone: z.string().regex(mainlandMobilePattern, '请输入11位有效手机号'),
  code: z.string().optional()
})

function isAbortError(error: unknown) {
  return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')
}

async function fetchWechatJson<T>(
  request: { log: { warn: (payload: Record<string, unknown>, message: string) => void } },
  operation: string,
  input: string | URL,
  init?: RequestInit
): Promise<{ response: Response; payload: T } | { error: 'unavailable' | 'invalid-response' }> {
  let response: Response
  try {
    response = await fetch(input, init)
  } catch (error) {
    request.log.warn({ provider: 'wechat', operation, reason: isAbortError(error) ? 'timeout' : 'network' }, '微信开放接口不可达')
    return { error: 'unavailable' }
  }

  try {
    return { response, payload: await response.json() as T }
  } catch {
    request.log.warn({ provider: 'wechat', operation, statusCode: response.status }, '微信开放接口返回了无法解析的响应')
    return { error: 'invalid-response' }
  }
}

async function platformIdentityLogin(app: FastifyInstance, channel: 'wechat' | 'alipay', externalId: string, profile: { displayName?: string; avatar?: string; phone?: string; metadata?: Record<string, unknown> }, refreshTokenTtlDays: number) {
  let result
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      result = await app.prisma.$transaction(async (tx) => {
    const existing = await tx.customerIdentity.findUnique({ where: { channel_externalId: { channel, externalId } } })
    let account = existing?.accountId ? await tx.account.findUnique({ where: { id: existing.accountId } }) : null
    const isNewUser = !account
    if (!account) account = await tx.account.create({ data: { phone: profile.phone?.trim() || `${channel}_${createHash('sha256').update(externalId).digest('hex').slice(0, 24)}`, passwordHash: await hashPassword(randomUUID()), nickname: profile.displayName || (channel === 'wechat' ? '微信用户' : '支付宝用户'), userType: 'customer', roles: [{ id: 1, code: 'normal', name: '普通用户', type: 'customer' }] }, include: { avatarAsset: true } })
    if (!account) throw new Error('平台账号创建失败')
    await tx.customerIdentity.upsert({ where: { channel_externalId: { channel, externalId } }, create: { channel, externalId, accountId: account.id, displayName: profile.displayName, phone: profile.phone, metadata: { provider: channel, ...profile.metadata } }, update: { accountId: account.id, displayName: profile.displayName, phone: profile.phone, metadata: { provider: channel, ...profile.metadata } } })
    return { accountId: account.id, isNewUser }
      }, { isolationLevel: 'Serializable', maxWait: 5000, timeout: 10000 })
      break
    } catch (error) {
      if (attempt === 2 || !(error && typeof error === 'object' && 'code' in error && (error.code === 'P2034' || error.code === 'P2002'))) throw error
    }
  }
  if (!result) throw new Error('平台账号登录事务未完成')
  const { isNewUser } = result
  const account = await app.prisma.account.findUnique({ where: { id: result.accountId }, include: { avatarAsset: true } })
  if (!account) throw new Error('平台账号不存在')
  if (account.status !== 'active' || account.userType !== 'customer') {
    throw Object.assign(new Error('该账号无法使用平台客户登录'), { statusCode: 403 })
  }
  const roles = account.roles as Array<{ id: number; code: string; name: string; type: string }>
  const session = await createSession(app, { id: account.id, phone: account.phone, userType: account.userType, roles }, refreshTokenTtlDays)
  return success({ token: session.token, refreshToken: session.refreshToken, user: await toUserPayload(account), isNewUser })
}

async function issueSession(
  app: FastifyInstance,
  account: AccountWithLicense,
  refreshTokenTtlDays: number,
  isNewUser = false
) {
  if (account.status !== 'active') {
    throw Object.assign(new Error('账号尚未通过审核或已停用'), { statusCode: 403 })
  }

  const roles = account.roles as Array<{ id: number; code: string; name: string; type: string }>
  const session = await createSession(
    app,
    { id: account.id, phone: account.phone, userType: account.userType, roles },
    refreshTokenTtlDays
  )

  return success({
    token: session.token,
    refreshToken: session.refreshToken,
    user: await toUserPayload(account),
    isNewUser
  })
}

async function generateUniqueInviteCode() {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = `DD${inviteAlphabet()}`
    const existing = await findAccountByInviteCode(candidate)
    if (!existing) {
      return candidate
    }
  }

  throw new Error('invite code generation failed')
}

async function updateBoundPhone(app: FastifyInstance, accountId: string, phone: string) {
  try {
    await app.prisma.$transaction(async (tx) => {
      await tx.account.update({ where: { id: accountId }, data: { phone } })
      await tx.customerIdentity.updateMany({ where: { accountId }, data: { phone } })
    })
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      throw createBusinessHttpError(409, '该手机号已绑定其他账号')
    }
    throw error
  }
}

export async function registerAuthRoutes(app: FastifyInstance, options: { refreshTokenTtlDays: number; jwtSecret: string; pcOrigins: string[]; secure: boolean }) {
  function pcRequest(request: FastifyRequest) {
    if (request.headers['x-pc-session'] !== '1') return false
    if (!options.pcOrigins.includes(request.headers.origin ?? '')) throw createBusinessHttpError(403, '管理端请求来源不受信任')
    return true
  }
  function readCookie(request: FastifyRequest) {
    return request.headers.cookie?.split(';').map(item => item.trim()).find(item => item.startsWith('pc_refresh='))?.slice('pc_refresh='.length)
  }
  function setCookie(reply: FastifyReply, token: string) {
    const age = token ? options.refreshTokenTtlDays * 86400 : 0
    reply.header('Cache-Control', 'no-store')
    reply.header('Set-Cookie', 'pc_refresh=' + token + '; Path=/api/v1/auth; HttpOnly; SameSite=Strict; Max-Age=' + age + (options.secure ? '; Secure' : ''))
  }
  app.post('/v1/auth/pc-logout', async (request, reply) => {
    if (!pcRequest(request)) throw createBusinessHttpError(403, '请从管理端退出登录')
    const token = readCookie(request)
    if (token) await app.prisma.session.updateMany({ where: { refreshTokenHash: hashRefreshToken(token), revokedAt: null }, data: { revokedAt: new Date() } })
    setCookie(reply, '')
    return success({ success: true })
  })
  const { issue, consumeVerificationCode } = smsChallenges(app.prisma, options.jwtSecret)
  app.get('/v1/auth/workspace', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { sub, sessionId, userType } = request.user
    if (userType !== 'staff' || !sessionId) return reply.code(403).send({ message: '仅员工可访问工作台' })
    const session = await prisma.session.findFirst({
      where: { id: sessionId, accountId: sub, revokedAt: null, expiresAt: { gt: new Date() }, account: { status: 'active', userType: 'staff' } },
      select: { currentStoreId: true, account: { select: { staffScope: true, staffStores: { select: { store: { select: { id: true, name: true } } }, orderBy: { storeId: 'asc' } } } } }
    })
    if (!session) return reply.code(401).send({ message: '员工会话已失效' })
    const stores = session.account.staffStores.map(binding => binding.store)
    const currentStoreId = stores.some(store => store.id === session.currentStoreId) ? session.currentStoreId : null
    return success({ scope: currentStoreId ? 'store' : session.account.staffScope, headquartersAvailable: session.account.staffScope === 'headquarters', stores, currentStoreId })
  })

  app.put('/v1/auth/workspace', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { sub, sessionId, userType } = request.user
    if (userType !== 'staff' || !sessionId) return reply.code(403).send({ message: '仅员工可切换工作门店' })
    const { storeId } = z.object({ storeId: z.string().trim().min(1).nullable() }).strict().parse(request.body)
    const changed = await prisma.session.updateMany({
      where: { id: sessionId, accountId: sub, revokedAt: null, expiresAt: { gt: new Date() },
        account: { userType: 'staff', status: 'active', ...(storeId === null ? { staffScope: 'headquarters' } : { OR: [{ staffScope: 'store' }, { usesScopedRoleGrants: true }], staffStores: { some: { storeId } } }) } },
      data: { currentStoreId: storeId }
    })
    if (!changed.count) return reply.code(403).send({ message: '当前会话无法切换到该门店' })
    return success({ currentStoreId: storeId })
  })
  app.post('/v1/auth/send-code', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request) => {
    const body = sendCodeSchema.parse(request.body)
    const type = body.type === 'reset_password' ? 'reset-password' : body.type
    return success(await issue(body.phone, type))
  })

  app.post('/v1/auth/register', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    const body = registerSchema.parse(request.body)
    if (!await consumeVerificationCode(body.phone, body.code, 'register')) {
      return reply.status(400).send({ code: 400, message: '验证码无效或已过期', data: null })
    }
    const existing = await findAccountByPhone(body.phone)
    if (existing) {
      return reply.status(400).send({ code: 400, message: '该手机号已注册', data: null })
    }

    let referrerId: string | undefined
    if (body.inviteCode) {
      const referrer = await findAccountByInviteCode(body.inviteCode)
      if (!referrer) {
        return reply.status(400).send({ code: 400, message: '邀请码无效', data: null })
      }
      referrerId = referrer.id
    }

    const inviteCode = await generateUniqueInviteCode()
    const now = new Date()
    const passwordHash = await hashPassword(body.password ?? randomUUID())
    try {
      const createdAccount = await app.prisma.$transaction(async (tx) => {
        const account = await createCustomerAccount({
          phone: body.phone,
          passwordHash,
          nickname: body.nickname ?? `用户${body.phone.slice(-4)}`,
          inviteCode,
          referredById: referrerId,
          referredAt: referrerId ? now : undefined
        }, tx)
        if (referrerId) {
          await settleRegistrationInviteReward(tx, {
            inviterAccountId: referrerId,
            invitedAccountId: account.id,
            settledAt: now
          })
        }
        return account
      })
      return issueSession(app, createdAccount, options.refreshTokenTtlDays, true)
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002' && await findAccountByPhone(body.phone)) {
        return reply.status(400).send({ code: 400, message: '该手机号已注册', data: null })
      }
      throw error
    }
  })

  app.post('/v1/auth/login', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    const pc = pcRequest(request)
    const parsed = loginSchema.safeParse(request.body)
    if (!parsed.success) {
      return reply.status(400).send({ code: 400, message: '请填写有效的手机号和密码', data: null })
    }
    const body = parsed.data
    const account = await findAccountByPhone(body.phone)

    if (!account || !(await verifyPassword(body.password, account.passwordHash))) {
      return reply.status(401).send({ code: 401, message: '手机号或密码错误', data: null })
    }
    if (account.status !== 'active') {
      return reply.status(403).send({ code: 403, message: '账号尚未通过审核或已停用', data: null })
    }

    const result = await issueSession(app, account, options.refreshTokenTtlDays)
    if (!pc) return result
    const { refreshToken, ...data } = result.data
    setCookie(reply, refreshToken)
    return success(data)
  })

  app.post('/v1/auth/login-with-code', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    const body = loginWithCodeSchema.parse(request.body)
    if (!await consumeVerificationCode(body.phone, body.code ?? '', 'login')) {
      return reply.status(400).send({ code: 400, message: '验证码无效或已过期', data: null })
    }
    const account = await findAccountByPhone(body.phone)

    if (!account) {
      return reply.status(404).send({ code: 404, message: '账号不存在', data: null })
    }

    return issueSession(app, account, options.refreshTokenTtlDays)
  })

  app.post('/v1/auth/reset-password', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    const body = resetPasswordSchema.parse(request.body)
    if (!await consumeVerificationCode(body.phone, body.code, 'reset-password')) {
      return reply.status(400).send({ code: 400, message: '验证码无效或已过期', data: null })
    }
    const account = await findAccountByPhone(body.phone)

    if (!account) {
      return reply.status(404).send({ code: 404, message: '账号不存在', data: null })
    }

    const passwordHash = await hashPassword(body.password)
    await app.prisma.$transaction([
      app.prisma.account.update({ where: { id: account.id }, data: { passwordHash } }),
      app.prisma.session.updateMany({ where: { accountId: account.id, revokedAt: null }, data: { revokedAt: new Date() } })
    ])

    return success({ success: true })
  })

  app.get('/v1/auth/payment-password/status', { preHandler: [app.authenticate] }, async (request, reply) => {
    const account = await app.prisma.account.findUnique({
      where: { id: request.user.sub },
      select: { paymentPasswordHash: true }
    })
    if (!account) return reply.status(404).send({ code: 404, message: '账号不存在', data: null })
    reply.header('Cache-Control', 'no-store')
    return success({ configured: Boolean(account.paymentPasswordHash) })
  })

  app.post('/v1/auth/payment-password', { preHandler: [app.authenticate] }, async (request) => {
    const body = paymentPasswordSchema.parse(request.body)
    try {
      await setPaymentPassword(app.prisma, request.user.sub, body.newPassword, body.oldPassword)
    } catch (error) {
      throw Object.assign(new Error(error instanceof Error ? error.message : '支付密码设置失败'), { statusCode: 409 })
    }
    return success({ success: true })
  })

  app.post('/v1/auth/payment-password/reset', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    const body = paymentPasswordResetSchema.parse(request.body)
    if (!await consumeVerificationCode(body.phone, body.code, 'payment-password-reset')) return reply.status(400).send({ code: 400, message: '验证码无效或已过期', data: null })
    const account = await findAccountByPhone(body.phone)
    if (!account) return reply.status(404).send({ code: 404, message: '账号不存在', data: null })
    try {
      await resetPaymentPassword(app.prisma, account.id, body.newPassword)
    } catch (error) {
      throw Object.assign(new Error(error instanceof Error ? error.message : '支付密码设置失败'), { statusCode: 409 })
    }
    return success({ success: true })
  })

  app.post('/v1/auth/wechat-login', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    const body = platformLoginSchema.parse(request.body)
    const { config } = await getSystemSettingPayload(prisma, 'wechat')
    const appId = config.appId?.trim()
    const secret = config.appSecret?.trim()
    if (!appId || !secret) return reply.status(503).send({ code: 503, message: '微信小程序 AppID/AppSecret 未配置', data: null })
    const query = new URLSearchParams({ appid: appId, secret, js_code: body.code, grant_type: 'authorization_code' })
    const upstream = await fetchWechatJson<{ openid?: string; unionid?: string; errcode?: number; errmsg?: string }>(request, 'code2session', `https://api.weixin.qq.com/sns/jscode2session?${query}`, { signal: AbortSignal.timeout(10000) })
    if ('error' in upstream) return reply.status(upstream.error === 'unavailable' ? 503 : 502).send({ code: upstream.error === 'unavailable' ? 503 : 502, message: upstream.error === 'unavailable' ? '微信服务暂时不可达，请稍后重试' : '微信授权响应无效，请稍后重试', data: null })
    const { response: sessionResponse, payload: session } = upstream
    if (!sessionResponse.ok || session.errcode || !session.openid) return reply.status(502).send({ code: 502, message: session.errmsg || '微信授权失败，请重试', data: null })
    return platformIdentityLogin(app, 'wechat', session.openid, { metadata: { appId, unionId: session.unionid ?? null } }, options.refreshTokenTtlDays)
  })

  app.post('/v1/auth/wechat-phone', { preHandler: [app.authenticate] }, async (request, reply) => {
    const body = z.object({ code: z.string().trim().min(1) }).parse(request.body)
    const { config } = await getSystemSettingPayload(prisma, 'wechat')
    const appId = config.appId?.trim()
    const secret = config.appSecret?.trim()
    if (!appId || !secret) return reply.status(503).send({ code: 503, message: '微信小程序 AppID/AppSecret 未配置', data: null })
    const tokenUpstream = await fetchWechatJson<{ access_token?: string; errcode?: number; errmsg?: string }>(request, 'access-token', `https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(appId)}&secret=${encodeURIComponent(secret)}`, { signal: AbortSignal.timeout(10000) })
    if ('error' in tokenUpstream) return reply.status(tokenUpstream.error === 'unavailable' ? 503 : 502).send({ code: tokenUpstream.error === 'unavailable' ? 503 : 502, message: tokenUpstream.error === 'unavailable' ? '微信服务暂时不可达，请稍后重试' : '微信授权响应无效，请稍后重试', data: null })
    const { response: tokenResponse, payload: token } = tokenUpstream
    if (!tokenResponse.ok || token.errcode || !token.access_token) return reply.status(502).send({ code: 502, message: token.errmsg || '微信手机号授权配置无效，请重试', data: null })
    const phoneUpstream = await fetchWechatJson<{ phone_info?: { phoneNumber?: string }; errcode?: number; errmsg?: string }>(request, 'phone-number', `https://api.weixin.qq.com/wxa/business/getuserphonenumber?access_token=${encodeURIComponent(token.access_token)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: body.code }), signal: AbortSignal.timeout(10000) })
    if ('error' in phoneUpstream) return reply.status(phoneUpstream.error === 'unavailable' ? 503 : 502).send({ code: phoneUpstream.error === 'unavailable' ? 503 : 502, message: phoneUpstream.error === 'unavailable' ? '微信服务暂时不可达，请稍后重试' : '微信手机号授权响应无效，请稍后重试', data: null })
    const { response: phoneResponse, payload: phonePayload } = phoneUpstream
    if (!phoneResponse.ok || phonePayload.errcode || !phonePayload.phone_info?.phoneNumber) return reply.status(502).send({ code: 502, message: phonePayload.errmsg || '微信手机号授权失败，请重试', data: null })
    const phone = phonePayload.phone_info.phoneNumber
    if (request.user.userType === 'staff' && !hasMainlandMobile(phone)) {
      return reply.status(400).send({ code: 400, message: '请输入11位有效手机号', data: null })
    }
    await updateBoundPhone(app, request.user.sub, phone)
    return success({ phone })
  })

  app.post('/v1/auth/bind-wechat-identity', { preHandler: [app.authenticate] }, async (request, reply) => {
    const body = bindWechatIdentitySchema.parse(request.body)
    const { config: identityConfig } = await getSystemSettingPayload(prisma, 'wechat')
    const appId = identityConfig.appId?.trim()
    const query = new URLSearchParams({ appid: appId || '', secret: identityConfig.appSecret?.trim() ?? '', js_code: body.code, grant_type: 'authorization_code' })
    if (!query.get('secret')) return reply.status(503).send({ code: 503, message: '微信小程序 AppSecret 未配置', data: null })
    const response = await fetch(`https://api.weixin.qq.com/sns/jscode2session?${query}`, { signal: AbortSignal.timeout(10000) })
    const data = await response.json() as { openid?: string; unionid?: string; errcode?: number; errmsg?: string }
    if (!response.ok || data.errcode || !data.openid) return reply.status(502).send({ code: 502, message: data.errmsg || '微信身份授权失败，请重试', data: null })
    const existing = await app.prisma.customerIdentity.findUnique({ where: { channel_externalId: { channel: 'wechat', externalId: data.openid } } })
    if (existing?.accountId && existing.accountId !== request.user.sub) return reply.status(409).send({ code: 409, message: '该微信身份已绑定其他账号', data: null })
    const identity = await app.prisma.customerIdentity.upsert({
      where: { channel_externalId: { channel: 'wechat', externalId: data.openid } },
      create: { channel: 'wechat', externalId: data.openid, accountId: request.user.sub, metadata: { appId, unionId: data.unionid ?? null } },
      update: { accountId: request.user.sub, metadata: { appId, unionId: data.unionid ?? null } }
    })
    return success({ bound: true, identityId: identity.id, appId })
  })

  app.post('/v1/auth/alipay-login', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    const body = platformLoginSchema.parse(request.body)
    const config = await alipayConfig()
    if (!config.enabled) return reply.status(503).send({ code: 503, message: '支付宝开放平台登录尚未开通', data: null })
    const identity = await config.sdk.exec('alipay.system.oauth.token', { grantType: 'authorization_code', code: body.code }, { validateSign: true })
    const externalId = String(identity.openId || identity.userId || '')
    if (identity.errorResponse || !externalId) return reply.status(502).send({ code: 502, message: '支付宝授权失败，请重试', data: null })
    return platformIdentityLogin(app, 'alipay', externalId, {}, options.refreshTokenTtlDays)
  })

  app.post('/v1/auth/douyin-login', async (request, reply) => {
    if (process.env.NODE_ENV !== 'test') {
      return reply.status(503).send({ code: 503, message: '平台账号登录尚未开通，请使用手机号登录', data: null })
    }
    platformLoginSchema.parse(request.body)
    const account = await findAccountByPhone('13800000000')
    if (!account) {
      return reply.status(404).send({ code: 404, message: '默认账号不存在', data: null })
    }
    return issueSession(app, account, options.refreshTokenTtlDays)
  })

  app.post('/v1/auth/username-login', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    const body = usernameLoginSchema.parse(request.body)
    const account = await findAccountByPhone(body.username)

    if (!account || !(await verifyPassword(body.password, account.passwordHash))) {
      return reply.status(401).send({ code: 401, message: '账号或密码错误', data: null })
    }

    return issueSession(app, account, options.refreshTokenTtlDays)
  })

  app.post('/v1/auth/refresh-token', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request, reply) => {
    const pc = pcRequest(request)
    const token = pc ? readCookie(request) : refreshTokenSchema.parse(request.body).refreshToken
    if (pc && !token && request.headers['x-pc-restore'] === '1') return success(null)
    const expected = request.headers['x-pc-account']
    const session = token && await rotateSession(app, token, options.refreshTokenTtlDays, pc && typeof expected === 'string' ? expected : undefined)

    if (!session) {
      return reply.status(401).send({ code: 401, message: '会话已失效，请重新登录', data: null })
    }

    if (!pc) return success(session)
    setCookie(reply, session.refreshToken)
    return success({ token: session.token })
  })

  app.post('/v1/auth/bind-phone', { preHandler: [app.authenticate] }, async (request, reply) => {
    const parsed = bindPhoneSchema.safeParse(request.body)
    if (!parsed.success) {
      if (parsed.error.issues.some(issue => issue.path[0] === 'phone')) {
        return reply.status(400).send({ code: 400, message: '请输入11位有效手机号', data: null })
      }
      throw parsed.error
    }
    const body = parsed.data
    if (!await consumeVerificationCode(body.phone, body.code ?? '', 'bind')) {
      return reply.status(400).send({ code: 400, message: '验证码无效或已过期', data: null })
    }
    await updateBoundPhone(app, request.user.sub, body.phone)
    return success({ success: true, phone: body.phone })
  })

  app.post('/v1/auth/logout', { preHandler: [app.authenticate] }, async (request) => {
    const { sub, sessionId } = request.user
    if (!sessionId) throw createBusinessHttpError(401, '会话已失效，请重新登录')
    const tokens = [(request.body as { refreshToken?: unknown } | undefined)?.refreshToken, request.headers['x-refresh-token']]
    await revokeSession(sub, sessionId, tokens.filter((token): token is string => typeof token === 'string' && token.length > 0))

    return success({ success: true })
  })
}

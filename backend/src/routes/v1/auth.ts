import { customAlphabet } from 'nanoid'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { hashPassword, verifyPassword } from '../../lib/auth.js'
import { success } from '../../lib/response.js'
import {
  createCustomerAccount,
  findAccountByInviteCode,
  findAccountByPhone,
  toUserPayload
} from '../../services/account-service.js'
import { settleRegistrationInviteReward } from '../../services/invite-reward-service.js'
import { createSession, revokeSession, rotateSession } from '../../services/session-service.js'

const inviteAlphabet = customAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 8)

const sendCodeSchema = z.object({
  phone: z.string().min(11),
  type: z.string().optional()
})

const registerSchema = z.object({
  phone: z.string().min(11),
  code: z.string().optional(),
  password: z.string().min(6).default('Passw0rd!'),
  nickname: z.string().optional(),
  avatar: z.string().optional(),
  inviteCode: z.string().trim().min(4).max(32).optional()
})

const loginSchema = z.object({
  phone: z.string().min(11),
  password: z.string().min(6)
})

const loginWithCodeSchema = z.object({
  phone: z.string().min(11),
  code: z.string().optional()
})

const mobileAdminRegistrationSchema = z.object({
  phone: z.string().trim().min(11).max(20),
  password: z.string().min(6).max(128),
  applicantName: z.string().trim().min(1).max(60),
  requestedIdentity: z.enum(['fulfillment_operator', 'vehicle_inspector', 'store_service', 'other']),
  storeId: z.string().trim().max(64).optional(),
  reason: z.string().trim().min(1).max(300)
})

const resetPasswordSchema = z.object({
  phone: z.string().min(11),
  code: z.string().min(4),
  password: z.string().min(6)
})

const platformLoginSchema = z.object({
  code: z.string().min(1),
  phoneCode: z.string().optional(),
  encryptedData: z.string().optional(),
  iv: z.string().optional()
})

const usernameLoginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(6)
})

const refreshTokenSchema = z.object({
  refreshToken: z.string().min(10)
})

const bindPhoneSchema = z.object({
  phone: z.string().min(11),
  code: z.string().optional()
})

async function issueSession(
  app: FastifyInstance,
  phone: string,
  refreshTokenTtlDays: number,
  isNewUser = false
) {
  const account = await findAccountByPhone(phone)

  if (!account) {
    return null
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

export async function registerAuthRoutes(app: FastifyInstance, options: { refreshTokenTtlDays: number }) {
  app.post('/v1/auth/send-code', async (request) => {
    const body = sendCodeSchema.parse(request.body)
    return success({ codeId: `code_${body.phone}`, expireIn: 300, success: true })
  })

  app.post('/v1/auth/register', async (request, reply) => {
    const body = registerSchema.parse(request.body)
    const existing = await findAccountByPhone(body.phone)
    if (existing) {
      return reply.status(400).send({ code: 400, message: 'phone already registered', data: null })
    }

    let referrerId: string | undefined
    if (body.inviteCode) {
      const referrer = await findAccountByInviteCode(body.inviteCode)
      if (!referrer) {
        return reply.status(400).send({ code: 400, message: 'invite code invalid', data: null })
      }
      referrerId = referrer.id
    }

    const inviteCode = await generateUniqueInviteCode()
    const now = new Date()
    const createdAccount = await createCustomerAccount({
      phone: body.phone,
      passwordHash: await hashPassword(body.password),
      nickname: body.nickname ?? `user-${body.phone.slice(-4)}`,
      avatar: body.avatar ?? 'https://example.com/avatar/default.png',
      inviteCode,
      referredById: referrerId,
      referredAt: referrerId ? now : undefined
    })

    if (referrerId) {
      await app.prisma.$transaction((tx) =>
        settleRegistrationInviteReward(tx, {
          inviterAccountId: referrerId,
          invitedAccountId: createdAccount.id,
          settledAt: now
        })
      )
    }

    return issueSession(app, body.phone, options.refreshTokenTtlDays, true)
  })

  app.post('/v1/auth/login', async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body)
    if (!parsed.success) {
      return reply.status(400).send({ code: 400, message: '请填写有效的手机号和密码', data: null })
    }
    const body = parsed.data
    const account = await findAccountByPhone(body.phone)

    if (!account || !(await verifyPassword(body.password, account.passwordHash))) {
      return reply.status(401).send({ code: 401, message: 'phone or password invalid', data: null })
    }
    if (account.status !== 'active') {
      return reply.status(403).send({ code: 403, message: '账号尚未通过审核或已停用', data: null })
    }

    return issueSession(app, body.phone, options.refreshTokenTtlDays)
  })

  app.post('/v1/auth/login-with-code', async (request, reply) => {
    const body = loginWithCodeSchema.parse(request.body)
    const account = await findAccountByPhone(body.phone)

    if (!account) {
      return reply.status(404).send({ code: 404, message: 'account not found', data: null })
    }

    return issueSession(app, body.phone, options.refreshTokenTtlDays)
  })

  app.post('/v1/auth/mobile-admin-register', async (request, reply) => {
    const body = mobileAdminRegistrationSchema.parse(request.body)
    const existing = await findAccountByPhone(body.phone)
    if (existing) {
      return reply.status(409).send({ code: 409, message: '手机号已注册，请直接登录或联系管理员', data: null })
    }

    const identityLabels = {
      fulfillment_operator: '现场履约人员',
      vehicle_inspector: '车辆核验人员',
      store_service: '门店服务人员',
      other: '其他岗位'
    } as const
    const inviteCode = await generateUniqueInviteCode()
    const applicationNo = `SAA${new Date().toISOString().slice(0, 10).replaceAll('-', '')}${inviteAlphabet().slice(0, 6)}`
    const result = await app.prisma.$transaction(async (tx) => {
      const account = await tx.account.create({
        data: {
          phone: body.phone,
          passwordHash: await hashPassword(body.password),
          nickname: body.applicantName,
          avatar: 'https://example.com/avatar/default.png',
          userType: 'customer',
          status: 'pending',
          roles: [{ id: 1, code: 'normal', name: '普通用户', type: 'customer' }],
          inviteCode
        }
      })
      const application = await tx.staffAccountApplication.create({
        data: {
          applicationNo,
          accountId: account.id,
          targetUserType: 'mobile_admin',
          roleCode: 'mobile_admin',
          applicantName: body.applicantName,
          applicantPhone: body.phone,
          storeId: body.storeId?.trim() || null,
          reason: `申请身份：${identityLabels[body.requestedIdentity]}；申请说明：${body.reason}`
        }
      })
      return application
    })

    return success({
      id: result.id,
      applicationNo: result.applicationNo,
      status: result.status,
      targetUserType: result.targetUserType,
      roleCode: result.roleCode,
      applicantPhone: result.applicantPhone,
      message: '注册资料已提交，请等待管理端审核并分配岗位'
    })
  })

  app.post('/v1/auth/reset-password', async (request, reply) => {
    const body = resetPasswordSchema.parse(request.body)
    const account = await findAccountByPhone(body.phone)

    if (!account) {
      return reply.status(404).send({ code: 404, message: 'account not found', data: null })
    }

    await app.prisma.account.update({
      where: { id: account.id },
      data: {
        passwordHash: await hashPassword(body.password)
      }
    })

    return success({ success: true })
  })

  app.post('/v1/auth/wechat-login', async (request, reply) => {
    if (process.env.NODE_ENV !== 'test') {
      return reply.status(503).send({ code: 503, message: '平台账号登录尚未开通，请使用手机号登录', data: null })
    }
    platformLoginSchema.parse(request.body)
    const response = await issueSession(app, '13800000000', options.refreshTokenTtlDays)
    if (!response) {
      return reply.status(404).send({ code: 404, message: 'default account missing', data: null })
    }
    return response
  })

  app.post('/v1/auth/alipay-login', async (request, reply) => {
    if (process.env.NODE_ENV !== 'test') {
      return reply.status(503).send({ code: 503, message: '平台账号登录尚未开通，请使用手机号登录', data: null })
    }
    platformLoginSchema.parse(request.body)
    const response = await issueSession(app, '13800000000', options.refreshTokenTtlDays)
    if (!response) {
      return reply.status(404).send({ code: 404, message: 'default account missing', data: null })
    }
    return response
  })

  app.post('/v1/auth/douyin-login', async (request, reply) => {
    if (process.env.NODE_ENV !== 'test') {
      return reply.status(503).send({ code: 503, message: '平台账号登录尚未开通，请使用手机号登录', data: null })
    }
    platformLoginSchema.parse(request.body)
    const response = await issueSession(app, '13800000000', options.refreshTokenTtlDays)
    if (!response) {
      return reply.status(404).send({ code: 404, message: 'default account missing', data: null })
    }
    return response
  })

  app.post('/v1/auth/username-login', async (request, reply) => {
    const body = usernameLoginSchema.parse(request.body)
    const account = await findAccountByPhone(body.username)

    if (!account || !(await verifyPassword(body.password, account.passwordHash))) {
      return reply.status(401).send({ code: 401, message: 'username or password invalid', data: null })
    }

    return issueSession(app, body.username, options.refreshTokenTtlDays)
  })

  app.post('/v1/auth/refresh-token', async (request, reply) => {
    const body = refreshTokenSchema.parse(request.body)
    const session = await rotateSession(app, body.refreshToken, options.refreshTokenTtlDays)

    if (!session) {
      return reply.status(401).send({ code: 401, message: 'refresh token invalid', data: null })
    }

    return success(session)
  })

  app.post('/v1/auth/bind-phone', async (request) => {
    const body = bindPhoneSchema.parse(request.body)
    return success({ success: true, phone: body.phone })
  })

  app.post('/v1/auth/logout', { preHandler: [app.authenticate] }, async (request) => {
    const refreshToken = (request.body as { refreshToken?: string } | undefined)?.refreshToken
      ?? request.headers['x-refresh-token']

    if (typeof refreshToken === 'string' && refreshToken) {
      await revokeSession(refreshToken)
    }

    return success({ success: true })
  })
}

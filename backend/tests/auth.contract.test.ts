import { describe, expect, it, vi } from 'vitest'
import { buildTestApp } from './helpers/test-app.js'
import { prisma } from '../src/lib/prisma.js'
import { hashPassword, verifyPassword } from '../src/lib/auth.js'
import * as credentials from '../src/lib/auth.js'
import * as sms from '../src/services/notification-service.js'
import * as inviteReward from '../src/services/invite-reward-service.js'

describe('auth contract', () => {
  it('consumes a payment password reset code once and unlocks the account', async () => {
    const app = await buildTestApp()
    const phone = '13800000000'
    const account = await prisma.account.findFirstOrThrow({ where: { phone } })
    const { paymentPasswordHash, paymentPasswordFailedAttempts, paymentPasswordLockedUntil } = account
    try {
      await prisma.account.update({ where: { id: account.id }, data: {
        paymentPasswordHash: await hashPassword('123456'),
        paymentPasswordLockedUntil: new Date(Date.now() + 60_000)
      } })
      const challenge = await app.inject({ method: 'POST', url: '/api/v1/auth/send-code', payload: { phone, type: 'payment-password-reset' } })
      expect(challenge.statusCode).toBe(200)
      const payload = { phone, code: challenge.json().data.code, newPassword: '654321' }
      const reset = () => app.inject({ method: 'POST', url: '/api/v1/auth/payment-password/reset', payload })
      expect((await reset()).statusCode).toBe(200)
      expect((await reset()).statusCode).toBe(400)
      const updated = await prisma.account.findUniqueOrThrow({ where: { id: account.id } })
      expect(updated.paymentPasswordLockedUntil).toBeNull()
      expect(updated.paymentPasswordFailedAttempts).toBe(0)
      expect(updated.paymentPasswordHash).toBeTruthy()
      await expect(verifyPassword('654321', updated.paymentPasswordHash!)).resolves.toBe(true)
      await expect(verifyPassword('123456', updated.paymentPasswordHash!)).resolves.toBe(false)
    } finally {
      await prisma.account.update({ where: { id: account.id }, data: { paymentPasswordHash, paymentPasswordFailedAttempts, paymentPasswordLockedUntil } })
      await app.close()
    }
  })
  it.each(['/v1/auth/login', '/api/v1/auth/login'])('rejects missing login fields on %s without a server error', async (url) => {
    const app = await buildTestApp()
    try {
      for (const payload of [{}, { phone: '00000000000' }, { phone: 'short', password: 'short' }]) {
        const response = await app.inject({ method: 'POST', url, payload })
        expect(response.statusCode).toBe(400)
        expect(response.json()).toEqual({ code: 400, message: '请填写有效的手机号和密码', data: null })
      }
    } finally {
      await app.close()
    }
  })

  it('returns wrapped send-code response', async () => {
    const app = await buildTestApp()
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/send-code',
      payload: {
        phone: '13800138000',
        type: 'login'
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        expireIn: 300,
        code: expect.stringMatching(/^\d{6}$/)
      }
    })

    await app.close()
  })

  it('rejects invalid phone numbers and fails closed when the SMS channel rejects delivery', async () => {
    const app = await buildTestApp()
    const send = vi.spyOn(sms, 'sendVerificationCodeSms').mockRejectedValue(new Error('短信渠道暂不可用'))
    const phone = '13800138251'
    try {
      const issue = (phoneNumber: string) => app.inject({ method: 'POST', url: '/api/v1/auth/send-code', payload: { phone: phoneNumber, type: 'login' } })
      expect((await issue('00000000000')).statusCode).toBe(400)
      vi.stubEnv('NODE_ENV', 'production')
      expect((await issue(phone)).statusCode).toBe(503)
      expect(send).toHaveBeenCalledTimes(1)
      const [, destination, code, purpose] = send.mock.calls[0]
      expect([destination, code, purpose]).toEqual([phone, expect.stringMatching(/^\d{6}$/), 'login'])
      vi.unstubAllEnvs()
      const rejected = await app.inject({ method: 'POST', url: '/api/v1/auth/login-with-code', payload: { phone, code } })
      expect(rejected.statusCode).toBe(400)
    } finally {
      vi.unstubAllEnvs()
      send.mockRestore()
      await app.close()
    }
  })

  it('registers without an optional password using a generated credential', async () => {
    const app = await buildTestApp()
    const phone = '13800138255'
    const hash = vi.spyOn(credentials, 'hashPassword')
    try {
      const challenge = await app.inject({ method: 'POST', url: '/api/v1/auth/send-code', payload: { phone, type: 'register' } })
      const response = await app.inject({ method: 'POST', url: '/api/v1/auth/register', payload: { phone, code: challenge.json().data.code } })
      expect(response.statusCode).toBe(200)
      expect(hash).toHaveBeenCalledWith(expect.stringMatching(/^[0-9a-f-]{36}$/))
    } finally {
      hash.mockRestore()
      await prisma.account.deleteMany({ where: { phone } })
      await app.close()
    }
  })

  it('preserves both accounts and their identities when a verified phone is already bound', async () => {
    const app = await buildTestApp()
    const phone = '13800138256'
    const occupiedPhone = '13800138257'
    const password = 'AuthTest1234'
    const passwordHash = await hashPassword(password)
    const [account, owner] = await Promise.all([phone, occupiedPhone].map(accountPhone => prisma.account.create({
      data: { phone: accountPhone, passwordHash, nickname: '手机归属测试账号', userType: 'customer', roles: [] }
    })))
    try {
      await prisma.customerIdentity.createMany({ data: [account, owner].map(item => ({
        channel: 'wechat', externalId: `contract-${item.id}`, accountId: item.id, phone: item.phone
      })) })
      const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password } })
      expect(login.statusCode).toBe(200)
      const issued = await app.inject({ method: 'POST', url: '/api/v1/auth/send-code', payload: { phone: occupiedPhone, type: 'bind' } })
      expect(issued.statusCode).toBe(200)
      const bound = await app.inject({
        method: 'POST', url: '/api/v1/auth/bind-phone',
        headers: { authorization: `Bearer ${login.json().data.token}` }, payload: { phone: occupiedPhone, code: issued.json().data.code }
      })
      expect(bound.statusCode).toBe(409)
      for (const item of [account, owner]) {
        expect(await prisma.account.findUnique({ where: { id: item.id }, select: { phone: true } })).toEqual({ phone: item.phone })
        expect(await prisma.customerIdentity.findFirst({ where: { accountId: item.id }, select: { phone: true } })).toEqual({ phone: item.phone })
      }
    } finally {
      await prisma.customerIdentity.deleteMany({ where: { accountId: { in: [account.id, owner.id] } } })
      await prisma.account.deleteMany({ where: { id: { in: [account.id, owner.id] } } })
      await app.close()
    }
  })

  it('rolls back a registration when required referral persistence fails', async () => {
    const app = await buildTestApp()
    const phone = '13800138252'
    const inviterPhone = '13800138253'
    const inviter = await prisma.account.create({ data: {
      phone: inviterPhone, passwordHash: 'unused', nickname: '邀请码测试账号', inviteCode: 'DDAUTHW1',
      userType: 'customer', roles: []
    } })
    const settle = vi.spyOn(inviteReward, 'settleRegistrationInviteReward').mockRejectedValue(new Error('奖励记录写入失败'))
    try {
      const challenge = await app.inject({ method: 'POST', url: '/api/v1/auth/send-code', payload: { phone, type: 'register' } })
      const result = await app.inject({ method: 'POST', url: '/api/v1/auth/register', payload: {
        phone, code: challenge.json().data.code, password: 'AuthTest1234', inviteCode: inviter.inviteCode
      } })
      expect(result.statusCode).toBe(500)
      expect(await prisma.account.count({ where: { phone } })).toBe(0)
    } finally {
      settle.mockRestore()
      await prisma.account.deleteMany({ where: { phone } })
      await prisma.account.delete({ where: { id: inviter.id } })
      await app.close()
    }
  })

  it('rejects new sessions for inactive accounts and rotates an active refresh token once', async () => {
    const app = await buildTestApp()
    const phone = '13800138254'
    const password = 'AuthTest1234'
    const account = await prisma.account.create({ data: {
      phone, passwordHash: await hashPassword(password), nickname: '会话测试账号',
      userType: 'customer', roles: []
    } })
    const post = (path: string, payload: object) => app.inject({ method: 'POST', url: `/api/v1/auth/${path}`, payload })
    try {
      const login = await post('login', { phone, password })
      expect(login.statusCode).toBe(200)
      const original = login.json().data.refreshToken as string
      const results = await Promise.all([post('refresh-token', { refreshToken: original }), post('refresh-token', { refreshToken: original })])
      expect(results.map(result => result.statusCode).sort()).toEqual([200, 401])
      const successor = results.find(result => result.statusCode === 200)?.json().data.refreshToken as string
      await prisma.account.update({ where: { id: account.id }, data: { status: 'disabled' } })

      const challenge = await post('send-code', { phone, type: 'login' })
      expect((await post('login-with-code', { phone, code: challenge.json().data.code })).statusCode).toBe(403)
      expect((await post('username-login', { username: phone, password })).statusCode).toBe(403)
      expect((await post('refresh-token', { refreshToken: successor })).statusCode).toBe(401)
    } finally {
      await prisma.session.deleteMany({ where: { accountId: account.id } })
      await prisma.account.delete({ where: { id: account.id } })
      await app.close()
    }
  })

  it('registers with inviteCode end-to-end when inviter code exists', async () => {
    const app = await buildTestApp()
    const inviteCode = 'DDAUTH01'
    const inviterPhone = '13800138120'
    const phone = '13800138123'

    await prisma.account.deleteMany({ where: { phone } })
    await prisma.account.upsert({
      where: { phone: inviterPhone },
      update: {
        passwordHash: await hashPassword('Passw0rd!'),
        nickname: '邀请人测试用户',
        userType: 'customer',
        roles: [{ id: 1, code: 'normal', name: '普通用户', type: 'customer' }],
        inviteCode
      },
      create: {
        phone: inviterPhone,
        passwordHash: await hashPassword('Passw0rd!'),
        nickname: '邀请人测试用户',
        userType: 'customer',
        roles: [{ id: 1, code: 'normal', name: '普通用户', type: 'customer' }],
        inviteCode
      }
    })

    const codeResponse = await app.inject({ method: 'POST', url: '/api/v1/auth/send-code', payload: { phone, type: 'register' } })
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        phone,
        code: codeResponse.json().data.code,
        password: 'Passw0rd!',
        nickname: '邀请注册用户',
        inviteCode
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        token: expect.any(String),
        refreshToken: expect.any(String),
        isNewUser: true,
        user: {
          phone,
          nickname: '邀请注册用户'
        }
      }
    })

    const created = await prisma.account.findUnique({ where: { phone } })
    const inviter = await prisma.account.findFirst({ where: { inviteCode } })
    expect(created?.referredById).toBe(inviter?.id)
    expect(created?.inviteCode).toMatch(/^DD[A-Z0-9]{8}$/)

    const rewardLedger = created
      ? await prisma.inviteRewardLedger.findUnique({
          where: {
            invitedAccountId_rewardSource: {
              invitedAccountId: created.id,
              rewardSource: 'register'
            }
          }
        })
      : null
    expect(rewardLedger).toMatchObject({
      inviterAccountId: inviter?.id,
      invitedAccountId: created?.id,
      rewardAmount: 500,
      rewardStatus: 'pending',
      rewardSource: 'register'
    })

    const statusUrl = '/api/v1/auth/payment-password/status'
    const headers = { authorization: `Bearer ${response.json().data.token}` }
    expect((await app.inject({ url: statusUrl })).statusCode).toBe(401)
    const readStatus = () => app.inject({ url: statusUrl, headers })
    const beforeSetup = await readStatus()
    expect(beforeSetup.statusCode).toBe(200)
    expect(beforeSetup.json().data).toEqual({ configured: false })
    const setup = await app.inject({ method: 'POST', url: '/api/v1/auth/payment-password', headers, payload: { newPassword: '012345' } })
    expect(setup.statusCode).toBe(200)
    const afterSetup = await readStatus()
    expect(afterSetup.statusCode).toBe(200)
    expect(afterSetup.json().data).toEqual({ configured: true })

    await prisma.inviteRewardLedger.deleteMany({ where: { invitedAccountId: created?.id } })
    await prisma.account.deleteMany({ where: { phone: { in: [phone, inviterPhone] } } })
    await app.close()
  })

  it('resets password through the user auth contract without fake success', async () => {
    const app = await buildTestApp()
    const phone = '13800138234'
    const oldPassword = 'Passw0rd!'
    const newPassword = 'NewPassw0rd!'

    await prisma.account.deleteMany({ where: { phone } })

    const registerCodeResponse = await app.inject({ method: 'POST', url: '/api/v1/auth/send-code', payload: { phone, type: 'register' } })
    const registerResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        phone,
        code: registerCodeResponse.json().data.code,
        password: oldPassword,
        nickname: '重置密码测试用户'
      }
    })
    expect(registerResponse.statusCode).toBe(200)

    const requestReset = () => app.inject({ method: 'POST', url: '/api/v1/auth/send-code', payload: { phone, type: 'reset_password' } })
    expect((await requestReset()).statusCode).toBe(429)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 61000)
    const resetCodeResponse = await requestReset().finally(() => vi.useRealTimers())
    expect(resetCodeResponse.statusCode).toBe(200)
    const resetResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      payload: {
        phone,
        code: resetCodeResponse.json().data.code,
        password: newPassword
      }
    })
    expect(resetResponse.statusCode).toBe(200)
    const previous = registerResponse.json().data
    expect((await app.inject({ url: '/api/v1/users/profile', headers: { authorization: 'Bearer ' + previous.token } })).statusCode).toBe(401)
    expect((await app.inject({ method: 'POST', url: '/api/v1/auth/refresh-token', payload: { refreshToken: previous.refreshToken } })).statusCode).toBe(401)
    expect(resetResponse.json()).toMatchObject({
      code: 0,
      data: {
        success: true
      }
    })

    const oldLoginResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        phone,
        password: oldPassword
      }
    })
    expect(oldLoginResponse.statusCode).toBe(401)

    const newLoginResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        phone,
        password: newPassword
      }
    })
    expect(newLoginResponse.statusCode).toBe(200)
    expect(newLoginResponse.json()).toMatchObject({
      code: 0,
      data: {
        token: expect.any(String),
        user: {
          phone
        }
      }
    })

    await prisma.account.deleteMany({ where: { phone } })
    await app.close()
  })

  it('does not reset password for missing accounts', async () => {
    const app = await buildTestApp()
    const phone = '13999998888'
    const codeResponse = await app.inject({ method: 'POST', url: '/api/v1/auth/send-code', payload: { phone, type: 'reset_password' } })
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      payload: {
        phone,
        code: codeResponse.json().data.code,
        password: 'NewPassw0rd!'
      }
    })

    expect(response.statusCode).toBe(404)
    expect(response.json()).toMatchObject({
      code: 404,
      message: '账号不存在'
    })

    await app.close()
  })

  it('rejects invalid and replayed verification codes', async () => {
    const app = await buildTestApp()
    const phone = '13800138999'
    const sent = await app.inject({ method: 'POST', url: '/api/v1/auth/send-code', payload: { phone, type: 'login' } })
    const code = sent.json().data.code
    const invalid = await app.inject({ method: 'POST', url: '/api/v1/auth/login-with-code', payload: { phone, code: '000000' } })
    expect(invalid.statusCode).toBe(400)
    const replay = await app.inject({ method: 'POST', url: '/api/v1/auth/login-with-code', payload: { phone, code } })
    expect(replay.statusCode).toBe(404)
    const replayAgain = await app.inject({ method: 'POST', url: '/api/v1/auth/login-with-code', payload: { phone, code } })
    expect(replayAgain.statusCode).toBe(400)
    await app.close()
  })

})

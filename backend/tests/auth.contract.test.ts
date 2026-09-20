import { describe, expect, it } from 'vitest'
import { buildTestApp } from './helpers/test-app.js'
import { prisma } from '../src/lib/prisma.js'
import { hashPassword } from '../src/lib/auth.js'

describe('auth contract', () => {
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
        expireIn: 300
      }
    })

    await app.close()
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
        avatar: 'https://example.com/avatar/default.png',
        userType: 'customer',
        roles: [{ id: 1, code: 'normal', name: '普通用户', type: 'customer' }],
        inviteCode
      },
      create: {
        phone: inviterPhone,
        passwordHash: await hashPassword('Passw0rd!'),
        nickname: '邀请人测试用户',
        avatar: 'https://example.com/avatar/default.png',
        userType: 'customer',
        roles: [{ id: 1, code: 'normal', name: '普通用户', type: 'customer' }],
        inviteCode
      }
    })

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        phone,
        code: '1234',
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

    const registerResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        phone,
        code: '123456',
        password: oldPassword,
        nickname: '重置密码测试用户'
      }
    })
    expect(registerResponse.statusCode).toBe(200)

    const resetResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      payload: {
        phone,
        code: '654321',
        password: newPassword
      }
    })
    expect(resetResponse.statusCode).toBe(200)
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
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      payload: {
        phone: '13999998888',
        code: '123456',
        password: 'NewPassw0rd!'
      }
    })

    expect(response.statusCode).toBe(404)
    expect(response.json()).toMatchObject({
      code: 404,
      message: 'account not found'
    })

    await app.close()
  })

  it('creates a pending mobile-admin registration for PC review and blocks login before approval', async () => {
    const app = await buildTestApp()
    const phone = '13700009981'
    await prisma.account.deleteMany({ where: { phone } })

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/mobile-admin-register',
      payload: {
        phone,
        password: 'Passw0rd!',
        applicantName: '移动端申请人',
        requestedIdentity: 'vehicle_inspector',
        storeId: 'store_hz_001',
        reason: '有车辆核验经验'
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: { status: 'pending', applicationNo: expect.stringMatching(/^SAA\d{8}/) }
    })
    const application = await prisma.staffAccountApplication.findFirst({ where: { applicantPhone: phone } })
    expect(application).toMatchObject({
      targetUserType: 'mobile_admin',
      roleCode: 'mobile_admin',
      status: 'pending'
    })
    expect(application?.reason).toContain('申请身份：车辆核验人员')

    const loginResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { phone, password: 'Passw0rd!' }
    })
    expect(loginResponse.statusCode).toBe(403)

    await prisma.account.deleteMany({ where: { phone } })
    await app.close()
  })
})

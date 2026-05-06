import { describe, expect, it } from 'vitest'
import { buildTestApp } from './helpers/test-app.js'
import { prisma } from '../src/lib/prisma.js'

describe('auth contract', () => {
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
    const inviteCode = 'DDTEST01'
    const phone = '13800138123'

    await prisma.account.deleteMany({ where: { phone } })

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
    await prisma.account.deleteMany({ where: { phone } })
    await app.close()
  })
})

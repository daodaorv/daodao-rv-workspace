import { createHmac, randomInt, randomUUID } from 'node:crypto'
import { Prisma, type PrismaClient } from '@prisma/client'
import { createBusinessHttpError } from '../lib/http-error.js'
import { sendVerificationCodeSms } from './notification-service.js'

const chinaDay = (time: number) => Math.floor((time + 8 * 3600000) / 86400000)
const digest = (secret: string, id: string, code: string) =>
  createHmac('sha256', secret).update(`sms:${id}:${code}`).digest('hex')

export function smsChallenges(db: PrismaClient, secret: string) {
  async function issue(phone: string, purpose: string) {
    const previous = await db.smsChallenge.findUnique({ where: { phone } })
    const sentAt = new Date()
    const dayCount = previous && chinaDay(+previous.sentAt) === chinaDay(+sentAt) ? previous.dayCount + 1 : 1
    const limited = createBusinessHttpError(429, '验证码发送过于频繁，请稍后再试')
    if (dayCount > 10 || (previous && +sentAt - +previous.sentAt < 60000)) throw limited

    // 先以唯一手机号和版本号抢占额度。渠道超时也计入，避免已投递但未收到回执时重复发送。
    const codeId = randomUUID()
    const data = { phone, purpose, sentAt, dayCount, codeId, digest: null, attempts: 0 }
    if (previous) {
      const claimed = await db.smsChallenge.updateMany({ where: { phone, codeId: previous.codeId }, data })
      if (!claimed.count) throw limited
    } else {
      try { await db.smsChallenge.create({ data }) } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw limited
        throw error
      }
    }
    const code = String(randomInt(100000, 1000000))
    if (process.env.NODE_ENV !== 'test') {
      try { await sendVerificationCodeSms(db, phone, code, purpose) } catch {
        throw createBusinessHttpError(503, '验证码短信发送失败，请稍后重试')
      }
    }
    const activated = await db.smsChallenge.updateMany({ where: { phone, codeId }, data: { digest: digest(secret, codeId, code) } })
    if (!activated.count) throw limited
    return { codeId, expireIn: 300, success: true, ...(process.env.NODE_ENV === 'test' ? { code } : {}) }
  }

  async function consumeVerificationCode(phone: string, code: string, purpose: string) {
    const row = await db.smsChallenge.findUnique({ where: { phone } })
    if (!row?.digest || purpose !== row.purpose) return false
    const valid = row.digest === digest(secret, row.codeId, code)
    const updated = await db.smsChallenge.updateMany({
      where: { phone, codeId: row.codeId, digest: row.digest, attempts: { lt: 5 }, sentAt: { gt: new Date(Date.now() - 300000) } },
      data: valid ? { digest: null } : { attempts: { increment: 1 } }
    })
    return valid && updated.count === 1
  }
  return { issue, consumeVerificationCode }
}

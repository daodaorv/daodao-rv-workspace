import type { Prisma } from '@prisma/client'

const reminderWindowMs = 24 * 60 * 60 * 1000

export const rentalReturnSmsTypes = ['rental_return_reminder', 'rental_return_notice_reminder'] as const
export const scheduledReturnSmsPrefix = 'scheduled-return-sms-'
export const ineligibleReturnSmsReason = '订单已不符合还车短信发送条件，已跳过发送'
const [reminderType, noticeType] = rentalReturnSmsTypes
type ReturnSmsType = typeof rentalReturnSmsTypes[number]

export function isRentalReturnSms(type: string): type is ReturnSmsType {
  return type === reminderType || type === noticeType
}

export function isRentalReturnSmsDue(type: ReturnSmsType, returnTime: Date, now: Date) {
  const remaining = returnTime.getTime() - now.getTime()
  return type === reminderType ? remaining > 0 && remaining <= reminderWindowMs : remaining <= 0
}

// The caller holds the order lock in the transaction that changes status or return time.
export async function scheduleRentalReturnSms(
  tx: Prisma.TransactionClient,
  order: { id: string; accountId: string; orderNo: string; returnTime: Date },
  now = new Date()
) {
  const returnTime = order.returnTime.toISOString()
  const prefix = `${scheduledReturnSmsPrefix}${order.id}-`
  const scheduleId = `${prefix}${order.returnTime.getTime()}-`
  await tx.notificationMessage.updateMany({
    where: {
      id: { startsWith: prefix },
      NOT: { id: { startsWith: scheduleId } },
      status: { in: ['pending', 'failed'] }
    },
    data: { status: 'skipped', metadata: { orderId: order.id, failureReason: '约定还车时间已变更，原预约已取消' } }
  })
  const phases = [
    { type: reminderType, title: '还车提醒', content: '即将到达约定还车时间。', at: order.returnTime.getTime() - reminderWindowMs },
    { type: noticeType, title: '还车通知提醒', content: '已到达约定还车时间。', at: order.returnTime.getTime() }
  ]
  for (const phase of phases) {
    if (phase.type === reminderType && order.returnTime <= now) continue
    const id = `${scheduleId}${phase.type}`
    const nextAttemptAt = new Date(Math.max(now.getTime(), phase.at)).toISOString()
    const metadata = { orderId: order.id, returnTime, nextAttemptAt }
    await tx.notificationMessage.updateMany({
      where: { id, status: 'skipped', metadata: { path: '$.failureReason', equals: ineligibleReturnSmsReason } },
      data: { status: 'pending', metadata }
    })
    await tx.notificationMessage.upsert({
      where: { id },
      update: {},
      create: {
        id, recipientAccountId: order.accountId, type: phase.type, channel: 'sms',
        title: phase.title, content: `订单 ${order.orderNo} ${phase.content}`, status: 'pending',
        metadata
      }
    })
  }
}

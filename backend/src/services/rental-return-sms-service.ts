import type { PrismaClient } from '@prisma/client'

const reminderWindowMs = 24 * 60 * 60 * 1000

export const rentalReturnSmsTypes = ['rental_return_reminder', 'rental_return_notice_reminder'] as const
const [reminderType, noticeType] = rentalReturnSmsTypes
type ReturnSmsType = typeof rentalReturnSmsTypes[number]

export function isRentalReturnSms(type: string): type is ReturnSmsType {
  return type === reminderType || type === noticeType
}

export function isRentalReturnSmsDue(type: ReturnSmsType, returnTime: Date, now: Date) {
  const remaining = returnTime.getTime() - now.getTime()
  return type === reminderType ? remaining > 0 && remaining <= reminderWindowMs : remaining < 0
}

export async function queueRentalReturnSms(prisma: PrismaClient, now = new Date()) {
  const windowEnd = new Date(now.getTime() + reminderWindowMs)
  // At the deadline neither SMS is due. The overdue SMS becomes due on the next poll.
  const candidates = await prisma.$queryRaw<Array<{ id: string; returnTime: Date; messageId: string }>>`
    SELECT o.id, o.returnTime, CONCAT('return-sms-', o.id, '-', LEFT(DATE_FORMAT(o.returnTime, '%Y%m%d%H%i%s%f'), 17), '-',
      IF(o.returnTime > ${now}, 'before', 'after')) AS messageId
    FROM \`Order\` o
    WHERE o.status = 'in_use' AND o.returnTime <= ${windowEnd} AND o.returnTime <> ${now}
      AND NOT EXISTS (
        SELECT 1 FROM NotificationMessage n
        WHERE n.id = CONCAT('return-sms-', o.id, '-', LEFT(DATE_FORMAT(o.returnTime, '%Y%m%d%H%i%s%f'), 17), '-',
          IF(o.returnTime > ${now}, 'before', 'after'))
      )
    ORDER BY o.returnTime, o.id LIMIT 100`
  for (const candidate of candidates) {
    await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${candidate.id} FOR UPDATE`
      const order = await tx.order.findUnique({
        where: { id: candidate.id },
        select: { id: true, accountId: true, orderNo: true, returnTime: true, status: true }
      })
      if (!order || order.status !== 'in_use' || order.returnTime.getTime() !== candidate.returnTime.getTime()) return
      if (await tx.notificationMessage.findUnique({ where: { id: candidate.messageId }, select: { id: true } })) return
      const beforeReturn = order.returnTime > now
      const title = beforeReturn ? '还车提醒' : '还车通知提醒'
      await tx.notificationMessage.create({ data: {
        id: candidate.messageId,
        recipientAccountId: order.accountId,
        type: beforeReturn ? reminderType : noticeType,
        channel: 'sms',
        title,
        content: `订单 ${order.orderNo} ${beforeReturn ? '即将到达约定还车时间。' : '已超过约定还车时间。'}`,
        status: 'pending',
        metadata: { orderId: order.id, returnTime: order.returnTime.toISOString() }
      } })
    })
  }
}

import type { BusinessOnlineRefund, PrismaClient } from '@prisma/client'

import { centsToYuan } from './wallet-service.js'

/** Preserve the existing membership operator contract while channel refunds use the shared ledger. */
export async function toMembershipChannelRefundPayload(client: PrismaClient, row: BusinessOnlineRefund) {
  const order = await client.membershipOrder.findUniqueOrThrow({ where: { id: row.businessId }, include: { package: true, account: true } })
  const reviewer = row.reviewedById ? await client.account.findUnique({ where: { id: row.reviewedById }, select: { id: true, phone: true, nickname: true } }) : null
  const statuses: Record<string, [string, string]> = { PENDING_REVIEW: ['pending', '待审核'], APPROVED: ['approved', '审核通过'], SUBMITTING: ['processing', '提交渠道中'], PROCESSING: ['processing', '渠道退款中'], SUCCEEDED: ['succeeded', '退款完成'], REJECTED: ['rejected', '已驳回'], CLOSED: ['closed', '已关闭'], ABNORMAL: ['abnormal', '退款异常'] }
  const [status, statusText] = statuses[row.status] ?? [row.status.toLowerCase(), '待核查']
  const metadata = row.metadata as Record<string, unknown> | null
  return { id: row.id, refundNo: row.refundNo, orderId: order.id, orderNo: order.orderNo, accountId: row.accountId, amount: centsToYuan(row.amount), reason: row.reason, status, statusText, reviewRemark: typeof metadata?.reviewRemark === 'string' ? metadata.reviewRemark : null, reviewedAt: row.reviewedAt?.toISOString() ?? null, reviewedById: row.reviewedById, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(), channelStatus: row.status, channelRefundNo: row.channelRefundNo, order: { id: order.id, orderNo: order.orderNo, packageId: order.packageId, packageName: order.package.name, paymentMethod: row.provider }, account: { id: row.accountId, phone: order.account.phone, nickname: order.account.nickname }, reviewer }
}

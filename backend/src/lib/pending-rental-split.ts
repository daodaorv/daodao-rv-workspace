import type { Order, Payment } from '@prisma/client'

export function pendingRentalSplit(order: Pick<Order, 'id' | 'orderNo' | 'status' | 'actualAmount'>, payments: Payment[]) {
  if (order.status !== 'pending') return null
  const active = payments.filter(item => item.orderId === order.id && ['pending', 'success'].includes(item.status))
  if (active.length !== 2 || active.some(item => item.orderNo !== order.orderNo || item.amount <= 0)) return null
  const wallet = active.find(item => item.paymentMethod === 'balance' && item.status === 'success')
  const channel = active.find(item => item.status === 'pending')
  if (!wallet || !channel || (channel.paymentMethod !== 'wechat' && channel.paymentMethod !== 'alipay') ||
      wallet.amount + channel.amount !== order.actualAmount) return null
  const metadata = channel.paymentParams
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata) || metadata.mode !== 'online') return null
  return { paymentNo: channel.paymentNo, paymentMethod: channel.paymentMethod, balanceCents: wallet.amount, channelCents: channel.amount }
}

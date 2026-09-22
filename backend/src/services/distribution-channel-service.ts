import type { Prisma } from '@prisma/client'

export async function resolveDistributionChannel(tx: Prisma.TransactionClient, code?: string | null) {
  if (!code?.trim()) return null
  const channel = await tx.distributionChannelCode.findFirst({ where: { code: code.trim(), status: 'active', partner: { status: 'active', roles: { some: { status: 'active', role: { in: ['distributor', 'store'] } } } } }, select: { id: true, code: true, partnerId: true, basisPoints: true } })
  return channel
}

import type { Prisma } from '@prisma/client'

export async function resolveResourceAttribution(tx: Prisma.TransactionClient, resourceType: 'vehicle' | 'campsite' | 'tour', resourceId: string) {
  const now = new Date()
  const bindings = await tx.cooperationResourceBinding.findMany({ where: { resourceType, resourceId, status: 'active', partner: { status: 'active' }, OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: now } }], AND: [{ OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }] }] }, select: { partnerId: true, relationRole: true, basisPoints: true, config: true, partner: { select: { roles: { where: { status: 'active' }, select: { role: true } } } } }, orderBy: { createdAt: 'asc' } })
  return { resourceType, resourceId, partners: bindings.filter(item => item.partner.roles.some(role => role.role === item.relationRole)).map(item => ({ partnerId: item.partnerId, relationRole: item.relationRole, basisPoints: item.basisPoints, config: item.config })) }
}

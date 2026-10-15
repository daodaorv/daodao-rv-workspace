import type { Prisma } from '@prisma/client'
import { requiredVehicleSourceRoles } from './vehicle-source-rules.js'

export async function resolveResourceAttribution(tx: Prisma.TransactionClient, resourceType: 'vehicle' | 'campsite' | 'tour', resourceId: string) {
  const now = new Date()
  const vehicle = resourceType === 'vehicle' ? await tx.vehicle.findUnique({ where: { id: resourceId }, select: { sourceType: true, sourceOwnerId: true } }) : null
  const bindings = await tx.cooperationResourceBinding.findMany({ where: { resourceType, resourceId, status: 'active', partner: { status: 'active' }, OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: now } }], AND: [{ OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }] }] }, select: { partnerId: true, relationRole: true, basisPoints: true, config: true, partner: { select: { roles: { where: { status: 'active' }, select: { role: true } } } } }, orderBy: { createdAt: 'asc' } })
  const partners = bindings.filter(item => {
    const roles = new Set(item.partner.roles.map(role => role.role))
    if (!roles.has(item.relationRole)) return false
    if (resourceType === 'vehicle' && item.relationRole === 'vehicle_source') {
      return !!vehicle && ['partner', 'agency'].includes(vehicle.sourceType) && vehicle.sourceOwnerId === item.partnerId && requiredVehicleSourceRoles(vehicle.sourceType).every(role => roles.has(role))
    }
    return true
  }).map(item => ({ partnerId: item.partnerId, relationRole: item.relationRole, basisPoints: item.basisPoints, config: item.config }))
  if (resourceType === 'vehicle') {
    const assignment = await tx.vehicleOperatingAssignment.findFirst({ where: { vehicleId: resourceId, endedAt: null, partner: { status: 'active', roles: { some: { role: 'agency', status: 'active' } } } }, select: { partnerId: true, basisPoints: true, id: true, partner: { select: { roles: { where: { status: 'active' }, select: { role: true } } } } } })
    if (assignment && assignment.partner.roles.some(role => role.role === 'operator')) partners.push({ partnerId: assignment.partnerId, relationRole: 'operator', basisPoints: assignment.basisPoints, config: { assignmentId: assignment.id } })
  }
  return { resourceType, resourceId, partners }
}

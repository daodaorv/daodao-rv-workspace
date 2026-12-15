import type { Order, Prisma } from '@prisma/client'
import { createBusinessHttpError } from '../lib/http-error.js'
import { hostingContractIsEffective } from './hosting-completion-snapshot.js'
import { capturePartnerSupplyCost } from './vehicle-cost-service.js'
import { requireListedHostingForRental } from './hosting-rental-admission.js'
import { isSpecialOfferOrder } from './special-offer-settlement.js'
import { checkRentalInventory } from './rental-inventory.js'

export async function replaceInUseVehicle(tx: Prisma.TransactionClient, order: Order, input: { previousVehicleId: string; vehicleId: string; reason: string }, actorId: string) {
  const fail = (message: string): never => { throw createBusinessHttpError(409, message) }
  if (order.status !== 'in_use' || order.archivedAt || order.cancellationRequestStatus === 'pending' || isSpecialOfferOrder(order)) fail('订单当前不能进行租期中换车')
  const evidence = order.attributionSnapshot && typeof order.attributionSnapshot === 'object' && !Array.isArray(order.attributionSnapshot) ? order.attributionSnapshot : {}
  const segments = Array.isArray(evidence.rentalFulfillmentSegments) ? [...evidence.rentalFulfillmentSegments] : []
  const last = segments.at(-1)
  if (order.vehicleId === input.vehicleId && last && typeof last === 'object' && !Array.isArray(last) && last.previousVehicleId === input.previousVehicleId && last.actorId === actorId && last.reason === input.reason) return { vehicleId: order.vehicleId, effectiveAt: last.startedAt }
  if (input.previousVehicleId !== order.vehicleId || input.vehicleId === order.vehicleId) fail('订单车辆已变化，请刷新后重新核对交接车辆')
  await tx.$queryRaw`SELECT id FROM Vehicle WHERE id IN (${input.previousVehicleId}, ${input.vehicleId}) ORDER BY id FOR UPDATE`
  const now = new Date()
  if (order.returnTime <= now) fail('订单已到约定还车时间，请先核对续租或还车状态')
  const vehicle = await tx.vehicle.findUniqueOrThrow({ where: { id: input.vehicleId } })
  if (vehicle.storeId !== order.pickupStoreId || vehicle.status !== 'available' || !Array.isArray(vehicle.businessForms) || !vehicle.businessForms.includes('rental')) fail('请选择执行门店当前可租的车辆')
  await requireListedHostingForRental(tx, vehicle.id)
  const inventory = await checkRentalInventory(tx, { vehicleId: vehicle.id, pickupStoreId: order.pickupStoreId, returnStoreId: order.returnStoreId, pickupTime: now, returnTime: order.returnTime, now })
  if (!inventory.available) fail(inventory.reason === 'locked' ? '替换车辆在剩余租期内已被占用' : inventory.message)
  if (!segments.length) {
    const original = await tx.hostingOrderCompletionSnapshot.findUnique({ where: { orderId: order.id } })
    if (!original || original.vehicleId !== order.vehicleId || original.status !== 'eligible' || !evidence.hostingPickup) throw createBusinessHttpError(409, '缺少原车实际交车时的分润依据，请先核对交车记录')
    segments.push({ vehicleId: original.vehicleId, sourceType: 'hosting', startedAt: original.capturedAt.toISOString(), role: 'hosting_owner', partyId: original.ownerAccountId, basisPoints: original.revenueSharePercent == null ? null : original.revenueSharePercent * 100, contractNo: original.contractNo, bindingId: original.bindingId })
  }
  const previous = segments[segments.length - 1]
  if (!previous || typeof previous !== 'object' || Array.isArray(previous) || previous.vehicleId !== order.vehicleId || typeof previous.startedAt !== 'string' || Date.parse(previous.startedAt) >= now.getTime()) throw createBusinessHttpError(409, '前一履约段的车辆或生效时间异常')
  const startedAt = now.toISOString()
  segments[segments.length - 1] = { ...previous, endedAt: startedAt }
  const next = { vehicleId: vehicle.id, startedAt, previousVehicleId: order.vehicleId, actorId, reason: input.reason, sourceType: vehicle.sourceType === 'agency' ? 'partner' : vehicle.sourceType }
  if (next.sourceType === 'hosting') {
    const contracts = (await tx.hostingVehicleBinding.findMany({ where: { vehicleId: vehicle.id, status: 'active', contractStatus: 'active', terminatedAt: null } })).filter(c => hostingContractIsEffective(c, now))
    const c = contracts[0]
    if (contracts.length !== 1 || !c || c.revenueSharePercent == null) throw createBusinessHttpError(409, '替换车辆缺少唯一有效的托管合同或分润比例')
    segments.push({ ...next, role: 'hosting_owner', partyId: c.accountId, basisPoints: c.revenueSharePercent * 100, contractNo: c.contractNo, bindingId: c.id, contractUpdatedAt: c.updatedAt.toISOString() })
  } else if (next.sourceType === 'partner') {
    const cost = await capturePartnerSupplyCost(tx, vehicle.id, vehicle.sourceOwnerId, now)
    if (typeof cost.reviewReason === 'string') throw createBusinessHttpError(409, cost.reviewReason)
    segments.push({ ...next, ...cost } as Prisma.JsonObject)
  } else if (next.sourceType === 'self_operated') segments.push({ ...next, partyId: null, role: null })
  else fail('替换车辆来源待核对')
  await tx.vehicleLock.updateMany({ where: { vehicleId: order.vehicleId, orderNo: order.orderNo, releasedAt: null }, data: { releasedAt: now } })
  await tx.vehicleLock.create({ data: { vehicleId: vehicle.id, accountId: order.accountId, orderNo: order.orderNo, startDate: now, endDate: order.returnTime, expiresAt: order.returnTime, createdById: actorId, reason: input.reason } })
  await tx.vehicle.updateMany({ where: { id: order.vehicleId, status: 'rented' }, data: { status: 'available' } })
  await tx.vehicle.update({ where: { id: vehicle.id }, data: { status: 'rented' } })
  await tx.order.update({ where: { id: order.id }, data: { vehicleId: vehicle.id, attributionSnapshot: { ...evidence, rentalFulfillmentSegments: segments } as Prisma.InputJsonObject } })
  await tx.orderStatusLog.create({ data: { orderId: order.id, status: order.status, message: '租期中实际换车：' + input.reason } })
  await tx.handoffServiceOrder.updateMany({
    where: { platformOrderId: order.id, source: 'platform' },
    data: { vehiclePlate: vehicle.licensePlate ?? '', version: { increment: 1 } }
  })
  return { vehicleId: vehicle.id, effectiveAt: startedAt }
}

export async function closeRentalSupplySegment(tx: Prisma.TransactionClient, orderId: string, at: Date) {
  const returnedOrder = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { attributionSnapshot: true } })
  const evidence = returnedOrder.attributionSnapshot
  if (evidence && typeof evidence === 'object' && !Array.isArray(evidence) && Array.isArray(evidence.rentalFulfillmentSegments)) {
    const segments = [...evidence.rentalFulfillmentSegments]
    const last = segments.at(-1)
    if (last && typeof last === 'object' && !Array.isArray(last) && !last.endedAt) {
      segments[segments.length - 1] = { ...last, endedAt: at.toISOString() }
      await tx.order.update({ where: { id: orderId }, data: { attributionSnapshot: { ...evidence, rentalFulfillmentSegments: segments } as Prisma.InputJsonObject } })
    }
  }
}

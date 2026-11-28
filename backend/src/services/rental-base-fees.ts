import type { PrismaClient } from '@prisma/client'
import { resolveDrivingRouteDistanceKm } from './driving-route-distance.js'
import { getSystemSettingPayload } from './system-settings-service.js'

export async function resolveRentalBaseFees(db: PrismaClient, input: { pickupStore: { id: string; cityId: string; latitude: number; longitude: number; rentalServiceFeeCents: number }; returnStore: { id: string; cityId: string; latitude: number; longitude: number; supportsCrossStoreReturn: boolean }; isDifferentLocation: boolean; operationalTransfer?: boolean }) {
  const storeServiceFeeCents = Math.max(0, input.pickupStore.rentalServiceFeeCents || 0)
  if (!input.isDifferentLocation || input.pickupStore.cityId === input.returnStore.cityId) return { storeServiceFeeCents, crossStoreReturnFeeCents: 0, crossStoreReturnCharge: null, baseFees: { storeServiceFee: { storeId: input.pickupStore.id, amountCents: storeServiceFeeCents, excludeFromCommission: true }, crossStoreReturn: null } }
  if (!input.operationalTransfer && !input.returnStore.supportsCrossStoreReturn) throw new Error('目标门店不支持异地还车')
  const setting = await getSystemSettingPayload(db, 'store_fee')
  const config = setting.config as { perKmFeeCents?: number }
  const perKmFeeCents = Math.max(0, Number(config.perKmFeeCents || 0))
  if (!perKmFeeCents) throw new Error('系统未配置异地还车每公里单价')
  const route = await resolveDrivingRouteDistanceKm(db, { latitude: input.pickupStore.latitude, longitude: input.pickupStore.longitude }, { latitude: input.returnStore.latitude, longitude: input.returnStore.longitude })
  const amountCents = Math.round(route.distanceKm * perKmFeeCents)
  const crossStoreReturnCharge = { amountCents, distanceKm: route.distanceKm, billableDistanceKm: route.distanceKm, pickupStoreId: input.pickupStore.id, returnStoreId: input.returnStore.id, provider: route.provider, perKmFeeCents }
  return { storeServiceFeeCents, crossStoreReturnFeeCents: amountCents, crossStoreReturnCharge, baseFees: { storeServiceFee: { storeId: input.pickupStore.id, amountCents: storeServiceFeeCents, excludeFromCommission: true }, crossStoreReturn: { ...crossStoreReturnCharge, excludeFromCommission: true } } }
}

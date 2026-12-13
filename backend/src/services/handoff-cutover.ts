import type { Prisma } from '@prisma/client'
import { createBusinessHttpError } from '../lib/http-error.js'

export const handoffIntakePaused = () => process.env.HANDOFF_SERVICES_PAUSE_INTAKE === 'true'

export async function requireLegacyPlatformHandoffCreation(tx: Prisma.TransactionClient, order: {id: string; pickupStoreId: string; returnStoreId: string}) {
  // Serialize with platform plan creation and use locking reads, not a stale transaction snapshot.
  const [current] = await tx.$queryRaw<{pickupStoreId:string;returnStoreId:string;createdAt:Date}[]>`SELECT pickupStoreId,returnStoreId,createdAt FROM \`Order\` WHERE id=${order.id} FOR UPDATE`
  if (!current || current.pickupStoreId !== order.pickupStoreId || current.returnStoreId !== order.returnStoreId) throw createBusinessHttpError(409,'订单门店已变更，请刷新后重试')
  const plans = await tx.$queryRaw<{id:string}[]>`SELECT id FROM HandoffServiceOrder WHERE platformOrderId=${order.id} FOR UPDATE`
  if (plans.length) throw createBusinessHttpError(409,'该平台订单已有取还车服务单，不可重复录入')
  const cutover = handoffCutoverDate()
  if (cutover && current.createdAt < cutover) return
  const pilotStore = process.env.HANDOFF_PLATFORM_PILOT_STORE_ID?.trim()
  if (pilotStore && (order.pickupStoreId !== pilotStore || order.returnStoreId !== pilotStore)) return
  requireLegacyHandoffCreation()
}

export function requireLegacyHandoffCreation(external?: { storeId: string; payerPartnerId: string | null }) {
  if (process.env.HANDOFF_SERVICES_ENABLED === 'true') {
    const pilotStore = process.env.HANDOFF_EXTERNAL_PILOT_STORE_ID?.trim()
    const pilotPartner = process.env.HANDOFF_EXTERNAL_PILOT_PARTNER_ID?.trim()
    if (external && pilotStore && pilotPartner && (external.storeId !== pilotStore || external.payerPartnerId !== pilotPartner)) return
    throw createBusinessHttpError(409, '取还车及停车已移至增值费用中心，请使用取还车服务')
  }
}

export function handoffCutoverDate(value = process.env.HANDOFF_SERVICES_CUTOVER_AT) {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null
  // Date accepts e.g. February 30 and normalizes it into March. Never shift a configured cutover silently.
  const localPart = value.slice(0, 19)
  const wallClock = new Date(localPart + 'Z')
  if (!Number.isFinite(wallClock.getTime()) || wallClock.toISOString().slice(0, 19) !== localPart) return null
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date : null
}

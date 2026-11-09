import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { createBusinessHttpError } from '../lib/http-error.js'
import { consumeMembershipEntitlement, releaseMembershipEntitlement, reserveMembershipEntitlement, type EntitlementDatabase } from './membership-entitlement-service.js'

export const rentalBenefitSelectionSchema = z.array(z.object({
  entitlementId: z.string().trim().min(1).max(191),
  quantity: z.literal(1),
  expectedVersion: z.number().int().min(0)
}).strict()).max(1)
export type RentalBenefitSelection = z.infer<typeof rentalBenefitSelectionSchema>
export interface RentalMembershipBenefitSnapshot {
  entitlementId: string
  benefitId: string
  benefitType: 'DEPOSIT_WAIVER'
  quantity: number
  sourceType: string
  sourceId: string | null
  businessType: 'rental_order'
  businessId: string
  state: 'reserved' | 'consumed' | 'released'
  effect: { kind: 'rental_deposit_waiver'; guaranteeType: 'rental_deposit' }
}

/** Only this server-owned structured configuration is currently executable. Display text is never parsed. */
export function resolveRentalMembershipConsumer(type: string, value: string | null) {
  if (type !== 'DEPOSIT_WAIVER' || !value) return null
  let configuration: unknown
  try { configuration = JSON.parse(value) } catch { return null }
  const parsed = z.object({ consumer: z.literal('rental_deposit'), waiver: z.literal('full') }).strict().safeParse(configuration)
  if (!parsed.success) return null
  return { kind: 'rental_deposit_waiver' as const, guaranteeType: 'rental_deposit' as const }
}

export async function listRentalMembershipBenefits(db: EntitlementDatabase, accountId: string) {
  const now = new Date()
  const rows = await db.membershipEntitlement.findMany({ where: { accountId, status: { in: ['active', 'reserved'] },
    remainingQuantity: { gte: 1 }, validFrom: { lte: now }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    include: { benefit: true }, orderBy: [{ expiresAt: 'asc' }, { id: 'asc' }] })
  return rows.flatMap(row => {
    const effect = resolveRentalMembershipConsumer(row.benefit.type, row.benefit.value)
    return effect ? [{ entitlementId: row.id, benefitId: row.benefitId, benefitName: row.benefit.name,
      benefitType: row.benefit.type, quantity: 1 as const, expectedVersion: row.version, expiresAt: row.expiresAt?.toISOString() ?? null,
      effect, quantityUnit: '次/订单' }] : []
  })
}

export async function reserveRentalMembershipBenefits(tx: Prisma.TransactionClient, input: {
  accountId: string; orderId: string; benefitSelection: RentalBenefitSelection
}) {
  const selections = rentalBenefitSelectionSchema.parse(input.benefitSelection)
  const snapshots: RentalMembershipBenefitSnapshot[] = []
  for (const selection of selections) {
    await tx.$queryRaw`SELECT id FROM MembershipEntitlement WHERE id = ${selection.entitlementId} FOR UPDATE`
    const row = await tx.membershipEntitlement.findUnique({ where: { id: selection.entitlementId }, include: { benefit: true } })
    if (!row || row.accountId !== input.accountId) throw createBusinessHttpError(403, '会员权益不属于当前用户')
    const effect = resolveRentalMembershipConsumer(row.benefit.type, row.benefit.value)
    if (!effect) throw createBusinessHttpError(409, '权益配置不可用')
    await reserveMembershipEntitlement(tx, { ...selection, accountId: input.accountId,
      businessType: 'rental_order', businessId: input.orderId, idempotencyKey: `rental:${input.orderId}:reserve:${row.id}`,
      operatorId: input.accountId, reason: '租赁订单创建预占会员权益' })
    snapshots.push({ entitlementId: row.id, benefitId: row.benefitId, benefitType: 'DEPOSIT_WAIVER', quantity: selection.quantity,
      sourceType: row.sourceType, sourceId: row.sourceId, businessType: 'rental_order', businessId: input.orderId, state: 'reserved', effect })
  }
  return snapshots
}

function snapshotObject(value: Prisma.JsonValue | null): Prisma.JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

export function rentalMembershipSnapshots(value: Prisma.JsonValue | null): RentalMembershipBenefitSnapshot[] {
  const items = snapshotObject(value).membershipBenefits
  if (!Array.isArray(items)) return []
  // Historical snapshots are not silently reinterpreted as this service's business reservation.
  return items.filter(item => item !== null && typeof item === 'object' && !Array.isArray(item) && item.businessType === 'rental_order') as unknown as RentalMembershipBenefitSnapshot[]
}

export function assertRentalMembershipPayable(value: Prisma.JsonValue | null) {
  if (rentalMembershipSnapshots(value).some(row => row.state === 'released')) throw createBusinessHttpError(409, '会员权益预占已释放，请重新创建订单')
}

export async function transitionRentalMembershipBenefits(tx: Prisma.TransactionClient, orderId: string, action: 'consume' | 'release') {
  await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${orderId} FOR UPDATE`
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } })
  const rows = rentalMembershipSnapshots(order.pricingSnapshot)
  if (!rows.length) return
  if (action === 'consume') assertRentalMembershipPayable(order.pricingSnapshot)
  for (const item of [...rows].sort((a, b) => a.entitlementId.localeCompare(b.entitlementId))) {
    if (item.businessId !== order.id) throw createBusinessHttpError(409, '会员权益业务快照不匹配')
    if (item.state !== 'reserved') continue
    await tx.$queryRaw`SELECT id FROM MembershipEntitlement WHERE id = ${item.entitlementId} FOR UPDATE`
    const entitlement = await tx.membershipEntitlement.findUniqueOrThrow({ where: { id: item.entitlementId } })
    const operation = action === 'consume' ? consumeMembershipEntitlement : releaseMembershipEntitlement
    await operation(tx, { entitlementId: item.entitlementId, quantity: item.quantity, accountId: order.accountId,
      expectedVersion: entitlement.version, businessType: 'rental_order', businessId: order.id,
      idempotencyKey: `rental:${order.id}:${action}:${item.entitlementId}`, operatorId: order.accountId,
      reason: action === 'consume' ? '租赁支付成功核销会员权益' : '租赁支付失败或超时释放会员权益' })
    item.state = action === 'consume' ? 'consumed' : 'released'
  }
  await tx.order.update({ where: { id: order.id }, data: { pricingSnapshot: {
    ...snapshotObject(order.pricingSnapshot), membershipBenefits: rows as unknown as Prisma.InputJsonArray
  } } })
}

export function hasRentalDepositWaiver(value: Prisma.JsonValue | null) {
  return rentalMembershipSnapshots(value).some(row => row.state === 'consumed' && row.benefitType === 'DEPOSIT_WAIVER' &&
    row.effect?.kind === 'rental_deposit_waiver' && row.effect.guaranteeType === 'rental_deposit')
}

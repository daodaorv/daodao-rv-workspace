import { randomUUID } from 'node:crypto'
import type { Prisma, PrismaClient } from '@prisma/client'
import { createBusinessHttpError } from '../lib/http-error.js'

/** Units represent uses/qualifications, never a monetary amount. Pricing is owned by each consumer. */
export const MEMBERSHIP_ENTITLEMENT_TYPES = {
  DISCOUNT: { consumer: 'rental_pricing', quantityUnit: '次/订单', reservation: 'supported', restoration: 'original_quantity', monetaryEffect: 'rental_discount' },
  COUPON: { consumer: 'coupon_service', quantityUnit: '张/单位', reservation: 'supported', restoration: 'original_quantity', monetaryEffect: 'coupon_service' },
  FREE_SERVICE: { consumer: 'additional_service_selector', quantityUnit: '次', reservation: 'supported', restoration: 'original_quantity', monetaryEffect: 'none' },
  DEPOSIT_WAIVER: { consumer: 'deposit_calculator', quantityUnit: '次/订单', reservation: 'supported', restoration: 'original_quantity', monetaryEffect: 'none' },
  PRIORITY_BOOKING: { consumer: 'booking_rules', quantityUnit: '次/订单', reservation: 'business_confirmation', restoration: 'original_quantity', monetaryEffect: 'none' },
  DEDICATED_SUPPORT: { consumer: 'support_assignment', quantityUnit: '次或资格', reservation: 'business_confirmation', restoration: 'manual_review', monetaryEffect: 'none' }
} as const

export type MembershipEntitlementType = keyof typeof MEMBERSHIP_ENTITLEMENT_TYPES
export type EntitlementDatabase = PrismaClient | Prisma.TransactionClient
export interface MembershipEntitlementOperationInput {
  entitlementId: string
  quantity: number
  businessType: string
  businessId: string
  idempotencyKey: string
  expectedVersion: number
  operatorId?: string | null
  reason: string
  /** Set by the business consumer after confirming the type's reservation rules. */
  reservationConfirmed?: boolean
  /** Required by user-scoped callers; global administration supplies its separate authorization. */
  accountId?: string
}

type Action = 'reserve' | 'consume' | 'release' | 'restore' | 'manual_consume' | 'freeze' | 'revoke' | 'expire'
function fail(message: string, statusCode = 409): never { throw createBusinessHttpError(statusCode, message) }

export function getMembershipEntitlementTypeMetadata(type: string) {
  if (!Object.hasOwn(MEMBERSHIP_ENTITLEMENT_TYPES, type)) return null
  return MEMBERSHIP_ENTITLEMENT_TYPES[type as MembershipEntitlementType]
}

export async function withMembershipEntitlementTransaction<T>(database: EntitlementDatabase, run: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return '$transaction' in database ? database.$transaction(run) : run(database)
}

function validate(input: MembershipEntitlementOperationInput, action: Action) {
  const minimum = ['freeze', 'revoke', 'expire'].includes(action) ? 0 : 1
  if (!Number.isSafeInteger(input.quantity) || input.quantity < minimum || input.quantity > 2147483647) fail('会员权益操作数量无效', 400)
  if (!Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 0) fail('会员权益版本无效', 400)
  for (const [value, max] of [[input.businessType, 64], [input.businessId, 191], [input.idempotencyKey, 191], [input.reason, 2000]] as const) {
    if (typeof value !== 'string' || !value.trim() || value !== value.trim() || value.length > max) fail('会员权益业务来源、幂等键或原因无效', 400)
  }
}

async function mutate(tx: Prisma.TransactionClient, action: Action, input: MembershipEntitlementOperationInput, manual = false) {
  validate(input, action)
  // Lock before establishing any consistent-read snapshot, so concurrent retries see the committed event.
  await tx.$queryRaw`SELECT id FROM MembershipEntitlement WHERE id = ${input.entitlementId} FOR UPDATE`
  const entitlement = await tx.membershipEntitlement.findUnique({ where: { id: input.entitlementId }, include: { benefit: true } })
  if (!entitlement) fail('会员权益不存在', 404)
  if (input.accountId !== undefined && entitlement.accountId !== input.accountId) fail('会员权益不属于当前用户', 403)
  const eventAction = action === 'manual_consume' ? 'consume' : action
  const previous = await tx.membershipEntitlementEvent.findUnique({
    where: { entitlementId_idempotencyKey: { entitlementId: input.entitlementId, idempotencyKey: input.idempotencyKey } }
  })
  if (previous) {
    const metadata = previous.metadata as { reservationConfirmed?: boolean; manual?: boolean } | null
    if (previous.action !== eventAction || previous.businessType !== input.businessType || previous.businessId !== input.businessId ||
      previous.quantity !== input.quantity || previous.reason !== input.reason || previous.operatorId !== (input.operatorId ?? null) ||
      previous.expectedVersion !== input.expectedVersion || Boolean(metadata?.reservationConfirmed) !== Boolean(input.reservationConfirmed) ||
      Boolean(metadata?.manual) !== manual) fail('幂等键已用于不同的会员权益操作')
    return entitlement
  }
  if (entitlement.version !== input.expectedVersion) fail('会员权益版本冲突，请刷新后重试')
  const typeMetadata = getMembershipEntitlementTypeMetadata(entitlement.benefit.type)
  const isValid = entitlement.validFrom <= new Date() && (!entitlement.expiresAt || entitlement.expiresAt > new Date())
  const availableState = ['active', 'reserved', 'consumed'].includes(entitlement.status)
  if (['reserve', 'consume', 'restore', 'manual_consume'].includes(action) && (!isValid || !availableState)) {
    fail(manual ? '会员权益当前不可核销' : '会员权益当前状态或有效期不支持此操作', manual ? 400 : 409)
  }
  let remaining = entitlement.remainingQuantity
  let reserved = entitlement.reservedQuantity
  let used = entitlement.usedQuantity
  let status: string | undefined

  if (action === 'reserve') {
    if (!typeMetadata) fail('会员权益类型尚未定义业务消费者')
    if (typeMetadata.reservation === 'business_confirmation' && !input.reservationConfirmed) fail('该权益预占需要业务确认')
    if (entitlement.status === 'consumed' || remaining < input.quantity) fail('会员权益剩余次数不足')
    remaining -= input.quantity
    reserved += input.quantity
  } else if (action === 'manual_consume') {
    if (remaining < input.quantity) fail('会员权益剩余次数不足', 400)
    remaining -= input.quantity
    used += input.quantity
  } else if (['consume', 'release', 'restore'].includes(action)) {
    if (!availableState) fail('会员权益当前状态不支持此操作')
    if (!typeMetadata) fail('会员权益类型尚未定义业务消费者')
    const events = await tx.membershipEntitlementEvent.findMany({ where: {
      entitlementId: input.entitlementId, businessType: input.businessType, businessId: input.businessId
    } })
    let businessReserved = 0
    let businessUsed = 0
    for (const event of events) {
      const quantity = event.quantity ?? 0
      if (event.action === 'reserve') businessReserved += quantity
      if (event.action === 'release' || event.action === 'consume') businessReserved -= quantity
      if (event.action === 'consume') businessUsed += quantity
      if (event.action === 'restore') businessUsed -= quantity
    }
    if (action === 'restore') {
      if (typeMetadata.restoration === 'manual_review') fail('该权益返还需要人工复核')
      if (businessUsed < input.quantity || used < input.quantity) fail('当前业务没有足够的已核销权益可返还')
      used -= input.quantity
      remaining += input.quantity
    } else {
      if (businessReserved < input.quantity || reserved < input.quantity) fail('当前业务没有足够的预占权益')
      reserved -= input.quantity
      if (action === 'release') remaining += input.quantity
      else used += input.quantity
    }
  } else if (action === 'freeze') {
    if (['revoked', 'expired', 'frozen'].includes(entitlement.status)) fail('会员权益当前不可冻结', 400)
    status = 'frozen'
  } else if (action === 'revoke') {
    if (entitlement.status === 'revoked') fail('会员权益已撤销', 400)
    if (reserved > 0) fail('会员权益存在业务预占，不能撤销')
    status = 'revoked'
    remaining = 0
  } else if (action === 'expire') {
    if (!entitlement.expiresAt || entitlement.expiresAt > new Date() || entitlement.status !== 'active' || reserved > 0) fail('会员权益尚不能整理为过期')
    status = 'expired'
    remaining = 0
  }
  status ??= reserved > 0 ? 'reserved' : remaining > 0 ? 'active' : 'consumed'
  const changed = await tx.membershipEntitlement.updateMany({
    where: { id: entitlement.id, version: input.expectedVersion, status: entitlement.status },
    data: { remainingQuantity: remaining, reservedQuantity: reserved, usedQuantity: used, status, version: { increment: 1 } }
  })
  if (changed.count !== 1) fail('会员权益版本冲突，请刷新后重试')
  await tx.membershipEntitlementEvent.create({ data: {
    entitlementId: entitlement.id, action: eventAction, quantity: input.quantity,
    beforeRemaining: entitlement.remainingQuantity, afterRemaining: remaining,
    businessType: input.businessType, businessId: input.businessId, idempotencyKey: input.idempotencyKey,
    expectedVersion: input.expectedVersion, operatorId: input.operatorId, reason: input.reason,
    metadata: { beforeReserved: entitlement.reservedQuantity, afterReserved: reserved, resultingVersion: input.expectedVersion + 1,
      benefitType: entitlement.benefit.type, typeMetadata, manual, reservationConfirmed: Boolean(input.reservationConfirmed) }
  } })
  return tx.membershipEntitlement.findUniqueOrThrow({ where: { id: entitlement.id } })
}

const operate = (database: EntitlementDatabase, action: Action, input: MembershipEntitlementOperationInput) =>
  withMembershipEntitlementTransaction(database, tx => mutate(tx, action, input))

export const reserveMembershipEntitlement = (database: EntitlementDatabase, input: MembershipEntitlementOperationInput) => operate(database, 'reserve', input)
export const consumeMembershipEntitlement = (database: EntitlementDatabase, input: MembershipEntitlementOperationInput) => operate(database, 'consume', input)
export const releaseMembershipEntitlement = (database: EntitlementDatabase, input: MembershipEntitlementOperationInput) => operate(database, 'release', input)
export const restoreMembershipEntitlement = (database: EntitlementDatabase, input: MembershipEntitlementOperationInput) => operate(database, 'restore', input)

export interface AdminEntitlementOperationInput {
  quantity?: number
  reason: string
  operatorId?: string
  accountId?: string
  expectedVersion?: number
  idempotencyKey?: string
}

/** Manual operations consume available units without inventing a business reservation. */
export async function administerMembershipEntitlement(database: EntitlementDatabase, entitlementId: string,
  action: 'manual_consume' | 'freeze' | 'revoke' | 'expire', input: AdminEntitlementOperationInput) {
  return withMembershipEntitlementTransaction(database, async tx => {
    await tx.$queryRaw`SELECT id FROM MembershipEntitlement WHERE id = ${entitlementId} FOR UPDATE`
    const entitlement = await tx.membershipEntitlement.findUnique({ where: { id: entitlementId } })
    if (!entitlement) return null
    if (input.accountId !== undefined && input.accountId !== entitlement.accountId) fail('会员权益不属于当前用户', 403)
    if (!input.idempotencyKey && ((action === 'freeze' && entitlement.status === 'frozen') || (action === 'revoke' && entitlement.status === 'revoked'))) return entitlement
    if (action === 'expire' && (entitlement.status !== 'active' || entitlement.reservedQuantity > 0)) return entitlement
    const previous = input.idempotencyKey ? await tx.membershipEntitlementEvent.findUnique({ where: { entitlementId_idempotencyKey: { entitlementId, idempotencyKey: input.idempotencyKey } } }) : null
    return mutate(tx, action, { entitlementId, accountId: input.accountId, quantity: input.quantity ?? previous?.quantity ?? entitlement.remainingQuantity,
      businessType: action === 'expire' ? 'system_expiry' : 'manual_admin', businessId: entitlementId,
      idempotencyKey: input.idempotencyKey ?? randomUUID(), expectedVersion: input.expectedVersion ?? entitlement.version, reason: input.reason, operatorId: input.operatorId }, true)
  })
}

import { createHash } from 'node:crypto'
import type { Prisma, PrismaClient, ValueFee } from '@prisma/client'
import { createHttpError } from '../routes/admin-helpers.js'

export type CustomerValueFeeRecord = Pick<ValueFee,
  'id' | 'version' | 'code' | 'name' | 'description' | 'businessLine' | 'feeType' |
  'pricingUnit' | 'priceCents' | 'scopeType' | 'required' | 'defaultSelected' |
  'sort' | 'maxDays' | 'status'> & {
    quantityUnit?: ValueFee['quantityUnit']
    maxQuantity?: ValueFee['maxQuantity']
    excludeFromCommission?: ValueFee['excludeFromCommission']
    scope: unknown
    effectiveFrom?: Date | null
    effectiveTo?: Date | null
  }

export type CustomerFeeSelection = { feeId: string; version: number; quantity?: number }
export type CustomerFeeMeasures = {
  days?: number
  nights?: number
  people?: number
  adults?: number
  children?: number
  distanceKm?: number
}

export function isRentalInsuranceFee(fee: { code: string; feeType: string }) {
  return fee.code.startsWith('rental-insurance-')
}

export function isCompleteRentalFee(fee: CustomerValueFeeRecord) {
  if (fee.businessLine !== 'rental') return true
  if (!fee.feeType || fee.excludeFromCommission === undefined || fee.excludeFromCommission === null) return false
  return true
}
export type CustomerFeeContext = {
  businessLine: string
  scene: string
  storeId?: string
  resourceType?: string
  resourceId?: string
  at?: Date
}

type QuoteInput = CustomerFeeContext & {
  fees: CustomerValueFeeRecord[]
  measures: CustomerFeeMeasures
  selections: CustomerFeeSelection[]
}

function scopeOf(fee: CustomerValueFeeRecord): Record<string, unknown> {
  return fee.scope && typeof fee.scope === 'object' && !Array.isArray(fee.scope)
    ? fee.scope as Record<string, unknown>
    : {}
}

export function isCustomerFeeApplicable(fee: CustomerValueFeeRecord, context: CustomerFeeContext) {
  if (fee.status !== 'active' || fee.businessLine !== context.businessLine) return false
  const at = context.at ?? new Date()
  if (fee.effectiveFrom && fee.effectiveFrom > at) return false
  if (fee.effectiveTo && fee.effectiveTo < at) return false
  const scope = scopeOf(fee)
  if (Array.isArray(scope.scenes) && !scope.scenes.includes(context.scene)) return false
  if (fee.scopeType === 'store') {
    if (!context.storeId || !Array.isArray(scope.storeIds) || !scope.storeIds.includes(context.storeId)) return false
  }
  if (fee.scopeType === 'resource') {
    if (scope.resourceType !== context.resourceType) return false
    const ids = Array.isArray(scope.resourceIds) ? scope.resourceIds : scope.resourceId ? [scope.resourceId] : []
    if (!context.resourceId || !ids.includes(context.resourceId)) return false
  }
  return true
}

export async function listCustomerValueFeeOptions(
  db: Prisma.TransactionClient | PrismaClient,
  context: CustomerFeeContext
) {
  const fees = await db.valueFee.findMany({
    where: { businessLine: context.businessLine, status: 'active' },
    orderBy: [{ sort: 'asc' }, { id: 'asc' }]
  })
  return fees.filter(fee => isCompleteRentalFee(fee) && isCustomerFeeApplicable(fee, context))
}

function positiveMeasure(value: number | undefined, label: string) {
  if (value === undefined || !Number.isFinite(value) || value < 0) {
    throw createHttpError(400, `${label}缺失或无效，不能计算费用`)
  }
  return value
}

function billingQuantity(fee: CustomerValueFeeRecord, measures: CustomerFeeMeasures, quantity: number) {
  const scope = scopeOf(fee)
  if (fee.pricingUnit === 'per_day') {
    const basis = scope.billingBasis === 'night' ? 'nights' : 'days'
    const actual = positiveMeasure(measures[basis], basis === 'nights' ? '入住晚数' : '使用天数')
    return Math.min(actual, fee.maxDays ?? actual) * quantity
  }
  if (fee.pricingUnit === 'per_person') {
    const basis = scope.billingBasis === 'adult' ? 'adults' : scope.billingBasis === 'child' ? 'children' : 'people'
    return positiveMeasure(measures[basis], '人数') * quantity
  }
  if (fee.pricingUnit === 'per_km') return positiveMeasure(measures.distanceKm, '里程') * quantity
  return quantity
}

export function quoteCustomerValueFees(input: QuoteInput) {
  const applicable = input.fees
    .filter(fee => isCustomerFeeApplicable(fee, input))
    .sort((a, b) => a.sort - b.sort || a.id.localeCompare(b.id))
  const byId = new Map(applicable.map(fee => [fee.id, fee]))
  const selectedIds = new Set<string>()
  const items = input.selections.map(selection => {
    if (selectedIds.has(selection.feeId)) throw createHttpError(400, '费用项目不能重复选择')
    selectedIds.add(selection.feeId)
    const fee = byId.get(selection.feeId)
    if (!fee || !isCompleteRentalFee(fee) || fee.version !== selection.version) throw createHttpError(409, '费用配置已变化，请重新确认')
    const quantity = selection.quantity ?? 1
    const maxQuantity = fee.maxQuantity ?? 100
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > maxQuantity) throw createHttpError(400, `费用数量必须为1到${maxQuantity}的整数`)
    if (fee.pricingUnit === 'per_order' && quantity !== 1) throw createHttpError(400, '每单费用只能计算一次')
    const billableQuantity = billingQuantity(fee, input.measures, quantity)
    const amountCents = Math.round(fee.priceCents * billableQuantity)
    return {
      feeId: fee.id, version: fee.version, code: fee.code, name: fee.name,
      description: fee.description ?? '', feeType: fee.feeType,
      pricingUnit: fee.pricingUnit, priceCents: fee.priceCents,
      maxDays: fee.maxDays, quantity, billableQuantity, amountCents,
      quantityUnit: fee.quantityUnit ?? null,
      maxQuantity: fee.maxQuantity ?? null,
      excludeFromCommission: fee.excludeFromCommission ?? null
    }
  })
  const missing = applicable.find(fee => fee.required && !selectedIds.has(fee.id))
  if (missing) throw createHttpError(409, `必选费用“${missing.name}”未选择，请重新确认`)
  if (items.filter(item => isRentalInsuranceFee(item)).length > 1) {
    throw createHttpError(400, '保险费用只能选择一项')
  }
  const totalAmountCents = items.reduce((sum, item) => sum + item.amountCents, 0)
  const digest = createHash('sha256').update(JSON.stringify({
    businessLine: input.businessLine, scene: input.scene, storeId: input.storeId,
    resourceType: input.resourceType, resourceId: input.resourceId,
    measures: input.measures,
    catalog: applicable.map(fee => [fee.id, fee.version, fee.status, fee.required]),
    items
  })).digest('hex')
  return { items, totalAmountCents, quoteVersion: digest }
}

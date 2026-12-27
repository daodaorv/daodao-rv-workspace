import type { Prisma, PrismaClient, ValueFee } from '@prisma/client'
import { insensitiveWhere } from '../lib/mysql-search.js'
import { feeDescriptionSchema } from '../lib/value-fee-description.js'
import { z } from 'zod'
import { staticParkingAddonCategory } from './static-parking-addons.js'
import { createHttpError } from '../routes/admin-helpers.js'

export const pricingUnits = ['per_order', 'per_day', 'per_km', 'per_person', 'fixed'] as const
export const rentalQuantityUnits = ['item', 'set'] as const

export function isAdminValueFeeApplicable(
  fee: { scopeType: string; scope: unknown },
  context: { scopeType: 'platform' | 'store'; storeId?: string | null; resourceType?: string; resourceId?: string }
) {
  if (context.scopeType === 'platform') return true
  const scope = fee.scope && typeof fee.scope === 'object' && !Array.isArray(fee.scope) ? fee.scope as Record<string, unknown> : {}
  if (fee.scopeType === 'platform') return true
  if (fee.scopeType === 'store') return Boolean(context.storeId && Array.isArray(scope.storeIds) && scope.storeIds.includes(context.storeId))
  if (fee.scopeType === 'resource') {
    const ids = Array.isArray(scope.resourceIds) ? scope.resourceIds : scope.resourceId ? [scope.resourceId] : []
    return Boolean(context.resourceType && context.resourceId && scope.resourceType === context.resourceType && ids.includes(context.resourceId))
  }
  return false
}

export function assertAdminValueFeeApplicable(
  fee: { scopeType: string; scope: unknown },
  context: { scopeType: 'platform' | 'store'; storeId?: string | null; resourceType?: string; resourceId?: string }
) {
  if (!isAdminValueFeeApplicable(fee, context)) throw createHttpError(403, '无权操作其他数据范围的费用')
}

export type FeeAdminScope = { scopeType: 'platform' | 'store'; storeId?: string | null }
type FeeScope = { scopeType: string; scope: unknown }

function canManageFeeScope(fee: FeeScope, context: FeeAdminScope) {
  if (context.scopeType === 'platform') return true
  if (!context.storeId || fee.scopeType !== 'store') return false
  const ids = (fee.scope as { storeIds?: unknown } | null)?.storeIds
  return Array.isArray(ids) && ids.length > 0 && ids.every(id => id === context.storeId)
}

export function assertManageableFeeScope(fee: FeeScope, context: FeeAdminScope) {
  if (!canManageFeeScope(fee, context)) throw createHttpError(403, '当前账号无法维护该数据范围的费用')
}

export function feeActions(fee: FeeScope, context: FeeAdminScope, permissions: string[]) {
  if (!canManageFeeScope(fee, context)) return []
  return ['value-fees.update', 'value-fees.disable', 'value-fees.delete'].filter(code => permissions.includes(code))
}

export function isRentalFeeConfigured(value: Pick<ValueFee, 'businessLine' | 'feeType' | 'excludeFromCommission'>) {
  if (value.businessLine !== 'rental') return true
  if (!value.feeType || value.excludeFromCommission === null || value.excludeFromCommission === undefined) return false
  return value.excludeFromCommission !== null && value.excludeFromCommission !== undefined
}

export function getRentalFeeConfigurationIssues(value: Pick<ValueFee, 'businessLine' | 'feeType' | 'excludeFromCommission'>) {
  if (value.businessLine !== 'rental') return [] as string[]
  const issues: string[] = []
  if (!value.feeType) issues.push('缺少费用类型')
  if (value.excludeFromCommission === null || value.excludeFromCommission === undefined) issues.push('未配置是否参与分润')
  return issues
}
export const valueFeeBaseSchema = z.object({
  code: z.string().trim().min(1).max(80).optional(),
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(1000).optional(),
  descriptionContent: feeDescriptionSchema.optional(),
  mediaUploadSessionIds: z.array(z.string().trim().min(1)).max(4).optional(),
  businessLine: z.enum(['rental', 'campsite', 'tour', 'cooperation', 'hosting', 'static_parking']),
  feeType: z.string().trim().min(1).max(80),
  quantityUnit: z.enum(rentalQuantityUnits).nullable().optional(),
  pricingUnit: z.enum(pricingUnits),
  priceCents: z.number().int().nonnegative().max(2147483647),
  maxQuantity: z.number().int().positive().max(1000).nullable().optional(),
  excludeFromCommission: z.boolean().nullable().optional(),
  scopeType: z.enum(['platform', 'store', 'resource']).default('platform'),
  scope: z.record(z.string(), z.unknown()).default({}),
  required: z.boolean().default(false),
  defaultSelected: z.boolean().default(false),
  sort: z.number().int().min(0).max(100000).default(0),
  maxDays: z.number().int().positive().max(365).nullable().default(null)
}).strict()

export function validateValueFeeRules(value: z.infer<typeof valueFeeBaseSchema>, ctx: z.RefinementCtx) {
  if (value.mediaUploadSessionIds?.length && !value.descriptionContent) ctx.addIssue({ code: 'custom', path: ['descriptionContent'], message: '绑定媒体需要提交费用说明' })
  if (value.businessLine === 'static_parking' || value.feeType === staticParkingAddonCategory) {
    if (value.businessLine !== 'static_parking' || value.feeType !== staticParkingAddonCategory ||
      value.pricingUnit !== 'per_order' || value.scopeType !== 'platform' || Object.keys(value.scope).length ||
      value.required || value.defaultSelected) {
      ctx.addIssue({ code: 'custom', path: ['feeType'], message: '静态停放保管增值仅支持全平台、每单计费，由车主自选' })
    }
  }
  if (value.businessLine === 'rental') {
    if (!value.feeType) ctx.addIssue({ code: 'custom', path: ['feeType'], message: '租赁费用必须选择费用类型' })
    if (value.excludeFromCommission === undefined || value.excludeFromCommission === null) {
      ctx.addIssue({ code: 'custom', path: ['excludeFromCommission'], message: '租赁费用必须配置是否参与分润' })
    }
    if (value.maxQuantity !== null && value.maxQuantity !== undefined && !value.quantityUnit) {
      ctx.addIssue({ code: 'custom', path: ['quantityUnit'], message: '设置数量上限时必须选择件或套' })
    }
    if (value.quantityUnit && value.pricingUnit === 'per_order' && value.maxQuantity !== null && value.maxQuantity !== undefined) {
      ctx.addIssue({ code: 'custom', path: ['maxQuantity'], message: '每单费用不能设置多件/多套数量上限' })
    }
  }
  if (value.scopeType === 'store' && !Array.isArray(value.scope.storeIds)) {
    ctx.addIssue({ code: 'custom', path: ['scope', 'storeIds'], message: '门店范围必须选择至少一个门店' })
  }
  if (value.scopeType === 'resource' && !value.scope.resourceType) {
    ctx.addIssue({ code: 'custom', path: ['scope', 'resourceType'], message: '资源范围必须选择资源类型' })
  }
  if (value.pricingUnit !== 'per_day' && value.maxDays !== null) {
    ctx.addIssue({ code: 'custom', path: ['maxDays'], message: '只有按日计费可以设置收费封顶天数' })
  }
}

export const valueFeeCreateSchema = valueFeeBaseSchema.superRefine(validateValueFeeRules)

export type ValueFeeCreateInput = z.infer<typeof valueFeeCreateSchema>

const codeAliases: Record<string, string> = {
  保险费: 'insurance',
  附加服务费: 'additional-service',
  整理服务费: 'cleaning-service',
  停车费: 'parking'
}

export function normalizeValueFeeCode(code: string | undefined, name: string, businessLine?: string) {
  const source = code?.trim() || codeAliases[name.trim()] || name.trim()
  const normalized = source.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  const prefix = businessLine?.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')
  return [prefix, normalized].filter(Boolean).join('-') || 'value-fee'
}

export function toValueFeePayload(item: Pick<ValueFee, 'id' | 'code' | 'name' | 'description' | 'descriptionContent' | 'businessLine' | 'feeType' | 'quantityUnit' | 'pricingUnit' | 'priceCents' | 'maxQuantity' | 'excludeFromCommission' | 'scopeType' | 'scope' | 'required' | 'defaultSelected' | 'maxDays' | 'sourceType' | 'sourceId' | 'version' | 'status' | 'createdAt' | 'updatedAt'>) {
  const payload = item
  return {
    ...payload,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString()
  }
}

export async function listValueFees(
  prisma: Prisma.TransactionClient | PrismaClient,
  input: { page: number; pageSize: number; keyword?: string; businessLine?: string; status?: string; pricingUnit?: string },
  context?: { scopeType: 'platform' | 'store'; storeId?: string | null }
): Promise<{ items: ReturnType<typeof toValueFeePayload>[]; total: number; page: number; pageSize: number; pages: number }> {
  if ('$transaction' in prisma) {
    // Keep store membership, total and page rows on the same MySQL snapshot.
    return prisma.$transaction(tx => listValueFees(tx, input, context), { isolationLevel: 'RepeatableRead' })
  }
  const where: Prisma.ValueFeeWhereInput = {
    ...(input.keyword ? await insensitiveWhere(prisma, 'ValueFee', ['name', 'code'], input.keyword) : {}),
    ...(input.businessLine ? { businessLine: input.businessLine } : {}),
    ...(input.status ? { status: input.status } : {}),
    ...(input.pricingUnit ? { pricingUnit: input.pricingUnit } : {})
  }
  if (context?.scopeType === 'store') {
    where.OR = [{ scopeType: 'platform' }]
    if (context.storeId) {
      // MySQL JSON_CONTAINS also matches values inside nested arrays. Match direct store IDs only.
      const storeFees = await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM ValueFee WHERE scopeType = 'store'
          AND JSON_TYPE(JSON_EXTRACT(scope, '$.storeIds')) = 'ARRAY'
          AND JSON_OVERLAPS(JSON_EXTRACT(scope, '$.storeIds'), JSON_ARRAY(${context.storeId}))`
      where.OR.push({ scopeType: 'store', id: { in: storeFees.map(fee => fee.id) } })
    }
  }
  const [total, items] = await Promise.all([
    prisma.valueFee.count({ where }),
    prisma.valueFee.findMany({ where, orderBy: [{ sort: 'asc' }, { updatedAt: 'desc' }, { id: 'asc' }], skip: (input.page - 1) * input.pageSize, take: input.pageSize })
  ])
  return { items: items.map(toValueFeePayload), total, page: input.page, pageSize: input.pageSize, pages: Math.ceil(total / input.pageSize) }
}

export async function findActiveValueFeeByCode(
  prisma: Prisma.TransactionClient | PrismaClient,
  code: string,
  businessLine?: string
) {
  return prisma.valueFee.findFirst({
    where: {
      code,
      status: 'active',
      ...(businessLine ? { businessLine } : {})
    }
  })
}

export function calculateValueFeeAmount(item: Pick<ValueFee, 'priceCents' | 'pricingUnit'> & { maxDays?: number | null }, quantity: number) {
  const normalizedQuantity = Number.isFinite(quantity) && quantity > 0 ? quantity : 1
  const billableQuantity = item.pricingUnit === 'per_day' && item.maxDays != null
    ? Math.min(normalizedQuantity, item.maxDays)
    : normalizedQuantity
  return item.pricingUnit === 'per_day' || item.pricingUnit === 'per_person' || item.pricingUnit === 'per_km'
    ? Math.round(item.priceCents * billableQuantity)
    : item.priceCents
}

export function assertValueFeeVersion(current: Pick<ValueFee, 'version'>, expectedVersion: number) {
  if (current.version !== expectedVersion) throw createHttpError(409, '费用配置已更新，请刷新后重试')
}

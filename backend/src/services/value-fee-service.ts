import type { Prisma, PrismaClient, ValueFee } from '@prisma/client'
import { insensitiveWhere } from '../lib/mysql-search.js'
import { z } from 'zod'
import { createHttpError } from '../routes/admin-helpers.js'

export const pricingUnits = ['per_order', 'per_day', 'per_km', 'per_person', 'fixed'] as const
export const valueFeeBaseSchema = z.object({
  code: z.string().trim().min(1).max(80).optional(),
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(1000).default(''),
  businessLine: z.enum(['rental', 'campsite', 'tour', 'cooperation', 'hosting']),
  feeType: z.string().trim().min(1).max(80),
  pricingUnit: z.enum(pricingUnits),
  priceCents: z.number().int().nonnegative().max(2147483647),
  scopeType: z.enum(['platform', 'store', 'resource']).default('platform'),
  scope: z.record(z.unknown()).default({}),
  required: z.boolean().default(false),
  defaultSelected: z.boolean().default(false),
  sort: z.number().int().min(0).max(100000).default(0),
  maxDays: z.number().int().positive().max(365).nullable().default(null)
}).strict()

export function validateValueFeeRules(value: z.infer<typeof valueFeeBaseSchema>, ctx: z.RefinementCtx) {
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
  门店服务费: 'store-service',
  异地还车费: 'cross-store-return',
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

export function toValueFeePayload(item: Pick<ValueFee, 'id' | 'code' | 'name' | 'description' | 'businessLine' | 'feeType' | 'pricingUnit' | 'priceCents' | 'scopeType' | 'scope' | 'required' | 'defaultSelected' | 'maxDays' | 'sourceType' | 'sourceId' | 'version' | 'status' | 'createdAt' | 'updatedAt'>) {
  return {
    ...item,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString()
  }
}

export async function listValueFees(prisma: Prisma.TransactionClient | PrismaClient, input: { page: number; pageSize: number; keyword?: string; businessLine?: string; status?: string; pricingUnit?: string }) {
  const where: Prisma.ValueFeeWhereInput = {
    ...(input.keyword ? await insensitiveWhere(prisma, 'ValueFee', ['name', 'code'], input.keyword) : {}),
    ...(input.businessLine ? { businessLine: input.businessLine } : {}),
    ...(input.status ? { status: input.status } : {}),
    ...(input.pricingUnit ? { pricingUnit: input.pricingUnit } : {})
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

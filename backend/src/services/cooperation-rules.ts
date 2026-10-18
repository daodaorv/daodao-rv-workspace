import { z } from 'zod'

const revenueShare = z.array(z.object({ partyId: z.string().trim().min(1).max(100), basisPoints: z.number().int().min(0).max(10000) }).strict()).max(100)
  .refine(items => new Set(items.map(p => p.partyId)).size === items.length, '分润主体不能重复')
  .refine(items => items.length === 0 || items.reduce((sum, p) => sum + p.basisPoints, 0) === 10000, '分润比例合计必须为100%')
const commission = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('fixed'), amountCents: z.number().int().min(0).max(100000000) }).strict(),
  z.object({ mode: z.literal('percentage'), basisPoints: z.number().int().min(0).max(10000) }).strict()
])
export const cooperationRuleSchema = z.discriminatedUnion('businessType', [
  z.object({ businessType: z.literal('temporary'), handoverPairCents: z.number().int().nonnegative().max(100000000), parkingDayCents: z.number().int().nonnegative().max(100000000), longStayRule: z.literal('calendar_boundary_eight_hours'), revenueShare }).strict(),
  z.object({ businessType: z.literal('managed'), revenueShare: revenueShare.refine(items => items.length > 0, '代运营须配置分润主体') }).strict(),
  z.object({ businessType: z.literal('consignment'), commission, parkingWaived: z.literal(true), waiverConditions: z.string().trim().min(1).max(1000), payer: z.literal('consignor'), revenueShare }).strict()
])

export const partnerInputSchema = z.object({
  name: z.string().trim().min(2).max(120), entityType: z.enum(['company', 'individual']), entityName: z.string().trim().min(2).max(120),
  contactName: z.string().trim().min(1).max(60), contactPhone: z.string().trim().regex(/^1[3-9]\d{9}$/),
  storeScopeMode: z.enum(['all_stores', 'selected_stores']).default('selected_stores'),
  storeIds: z.array(z.string().min(1)).max(100).default([]).refine(ids => new Set(ids).size === ids.length, '门店不能重复'), remark: z.string().trim().max(1000).default('')
}).strict()

export const partnerTransitions: Record<string, readonly string[]> = {
  draft: ['pending'], rejected: ['pending'], pending: ['active', 'rejected'], active: ['paused', 'terminated'], paused: ['active', 'terminated'], terminated: []
}

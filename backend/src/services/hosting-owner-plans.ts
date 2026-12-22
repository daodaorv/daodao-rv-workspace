import { z } from 'zod'

// 托管协议 V1.2 第 3 条。百分比始终指甲方（车主），仅用于新签。
export const ownerPlans = [
  { code: 'A', revenueSharePercent: 30, maintenanceBy: 'platform' },
  { code: 'B', revenueSharePercent: 40, maintenanceBy: 'owner' }
] as const
export type OwnerShare = typeof ownerPlans[number]['revenueSharePercent']
export const invalidOwnerPlan = '请选择托管方案，车主分成仅支持30%或40%'
export const unresolvedOwnerPlan = '原申请的托管方案未明确，暂不能审核通过或签约'
export const ownerShareSchema = z.custom<OwnerShare>(value => ownerPlans.some(plan => plan.revenueSharePercent === value), invalidOwnerPlan)

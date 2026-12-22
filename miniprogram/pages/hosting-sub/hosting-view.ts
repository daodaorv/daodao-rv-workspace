import * as hosting from '../../api/hosting'

export type OwnerPlan =
  | { code: 'A'; revenueSharePercent: 30; maintenanceBy: 'platform' }
  | { code: 'B'; revenueSharePercent: 40; maintenanceBy: 'owner' }

export interface ApplicationProgress {
  id: string
  applicationNo: string
  status: string
  createdAt: string
  rejectionReason?: string | null
  assetStatus?: string | null
  fulfillmentTaskStatus?: string | null
  revenueSharePercent?: number | null
}

export interface HostingProgress {
  purchase: ApplicationProgress[]
  ownerCar: ApplicationProgress[]
}

const hostingViews = hosting as typeof hosting & {
  getHostingOwnerPlans?: () => Promise<OwnerPlan[]>
  getHostingApplicationProgress?: () => Promise<HostingProgress>
}

export async function loadOwnerPlans(): Promise<OwnerPlan[]> {
  const plans = await hostingViews.getHostingOwnerPlans?.()
  if (!Array.isArray(plans) || plans.length !== 2) throw new Error('托管方案加载失败，请重试')
  const codes = new Set<OwnerPlan['code']>()
  for (const plan of plans) {
    const valid = (plan?.code === 'A' && plan.revenueSharePercent === 30 && plan.maintenanceBy === 'platform')
      || (plan?.code === 'B' && plan.revenueSharePercent === 40 && plan.maintenanceBy === 'owner')
    if (!valid || codes.has(plan.code)) throw new Error('托管方案加载失败，请重试')
    codes.add(plan.code)
  }
  return plans
}

export function formatOwnerPlan(plan: OwnerPlan): string {
  const maintenance = plan.maintenanceBy === 'owner' ? '车主' : '叨叨房车'
  return `${plan.code} 方案 · 车主分成 ${plan.revenueSharePercent}% · ${maintenance}承担维保`
}

export async function loadHostingProgress(): Promise<HostingProgress> {
  const progress = await hostingViews.getHostingApplicationProgress?.()
  if (!progress) throw new Error('申请进度加载失败，请重试')
  return progress
}

export function isUnsignedLegacyApplication(item: ApplicationProgress): boolean {
  return item.assetStatus === 'pending' && [null, 60, 70].includes(item.revenueSharePercent ?? null)
}

export function canReapplyOwnerCar(item: ApplicationProgress): boolean {
  return item.status === 'rejected' && isUnsignedLegacyApplication(item)
}

export function applicationStatus(status: string, ownerCar: boolean): string {
  const labels: Record<string, string> = {
    pending: '待审核', approved: '审核通过', rejected: ownerCar ? '已退回' : '已驳回',
    verify_pending: '待现场核验', verified: '已核验'
  }
  return labels[status] ?? '等待更新'
}

export function taskStatus(status: string): string {
  const labels: Record<string, string> = {
    pending: '待接单', assigned: '待接单', accepted: '已接单',
    in_progress: '履约中', completed: '已完成', cancelled: '已取消'
  }
  return labels[status] ?? '等待更新'
}

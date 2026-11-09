import type { AdminMembershipBenefitRecord, AdminMembershipBenefitType, AdminMembershipEntitlementActionParams, AdminMembershipEntitlementConsumeParams, AdminMembershipEntitlementEventRecord, AdminMembershipEntitlementRecord, AdminMembershipGrowthLedgerRecord, AdminMembershipOrderRecord, AdminMembershipUserEntitlementsPayload, AdminMembershipPackageRecord, AdminMembershipRefundRecord, AdjustAdminMembershipGrowthParams, ReviewAdminMembershipRefundParams, UpdateAdminMembershipBenefitParams, UpdateAdminMembershipPackageParams } from '@/api/types/membership'

type UnsafeRecord = Record<string, unknown>

export type EditableAdminMembershipPackageDraft = {
  name: string
  price: number
  originalPrice: number
  durationMonths: number
  isRecommended: boolean
  active: boolean
  autoRenewEnabled: boolean
  autoRenewDescription: string
  sort: number
  benefitIds: string[]
}

export type EditableAdminMembershipBenefitDraft = {
  name: string
  description: string
  icon: string
  type: AdminMembershipBenefitType
  value: string
  grantQuantity: number
  validityDays: number
  active: boolean
  sort: number
}

type AdminMembershipOperationStatsInput = {
  orders?: Array<Partial<AdminMembershipOrderRecord>>
  refunds?: Array<Partial<AdminMembershipRefundRecord> & { refundAmount?: unknown }>
  growthLedgers?: Array<Partial<AdminMembershipGrowthLedgerRecord>>
  entitlements?: Array<Partial<AdminMembershipEntitlementRecord>>
}

function isRecord(value: unknown): value is UnsafeRecord {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function normalizeBoolean(value: unknown) {
  return typeof value === 'boolean' ? value : false
}

function normalizeStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean)
    : []
}

function normalizePositiveInteger(value: unknown, fallback: number) {
  const normalized = typeof value === 'string' ? value.trim() : value
  const parsed = typeof normalized === 'number' ? normalized : Number(normalized)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

function normalizeNonNegativeInteger(value: unknown, fallback: number) {
  const normalized = typeof value === 'string' ? value.trim() : value
  const parsed = typeof normalized === 'number' ? normalized : Number(normalized)
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback
}

const membershipBenefitTypes = [
  'DISCOUNT',
  'COUPON',
  'FREE_SERVICE',
  'PRIORITY_BOOKING',
  'DEPOSIT_WAIVER',
  'DEDICATED_SUPPORT'
] as const

function normalizeMembershipBenefitType(value: unknown): AdminMembershipBenefitType {
  const normalized = normalizeString(value)
  return membershipBenefitTypes.includes(normalized as typeof membershipBenefitTypes[number])
    ? (normalized as AdminMembershipBenefitType)
    : 'DISCOUNT'
}

export function evaluateAdminMembershipLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

export function normalizeAdminMembershipStatusFilter(value: unknown) {
  const normalized = normalizeString(value)
  return normalized && normalized !== 'all' ? normalized : undefined
}

export function normalizeAdminMembershipBenefitTypeFilter(value: unknown) {
  const normalized = normalizeString(value)
  return normalized && normalized !== 'all' ? normalized : undefined
}

export function normalizeAdminMembershipBenefitPayload(value: unknown): AdminMembershipBenefitRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    name: normalizeString(source.name),
    description: normalizeString(source.description),
    icon: normalizeString(source.icon),
    type: normalizeMembershipBenefitType(source.type),
    value: normalizeString(source.value) || undefined,
    grantQuantity: normalizePositiveInteger(source.grantQuantity, 1),
    validityDays: normalizePositiveInteger(source.validityDays, 0) || undefined,
    active: normalizeBoolean(source.active),
    sort: normalizeNumber(source.sort),
    packageCount: normalizeNumber(source.packageCount),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

export function normalizeAdminMembershipPackagePayload(value: unknown): AdminMembershipPackageRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    name: normalizeString(source.name),
    price: normalizeNumber(source.price),
    originalPrice: normalizeNumber(source.originalPrice),
    durationMonths: normalizePositiveInteger(source.durationMonths, 1),
    isRecommended: normalizeBoolean(source.isRecommended),
    active: normalizeBoolean(source.active),
    autoRenewEnabled: normalizeBoolean(source.autoRenewEnabled),
    autoRenewDescription: normalizeString(source.autoRenewDescription),
    sort: normalizeNumber(source.sort),
    benefitCount: normalizeNumber(source.benefitCount),
    benefits: Array.isArray(source.benefits)
      ? source.benefits.map(normalizeAdminMembershipBenefitPayload).filter((benefit) => Boolean(benefit.id))
      : [],
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

export function normalizeAdminMembershipPackageListPayload(payload: { packages: unknown }) {
  return {
    packages: Array.isArray(payload.packages)
      ? payload.packages.map(normalizeAdminMembershipPackagePayload).filter((item) => Boolean(item.id))
      : []
  }
}

export function normalizeAdminMembershipBenefitListPayload(payload: { benefits: unknown }) {
  return {
    benefits: Array.isArray(payload.benefits)
      ? payload.benefits.map(normalizeAdminMembershipBenefitPayload).filter((item) => Boolean(item.id))
      : []
  }
}

export function createEditableAdminMembershipPackageDraft(packageRecord: unknown): EditableAdminMembershipPackageDraft {
  const normalized = normalizeAdminMembershipPackagePayload(packageRecord)

  return {
    name: normalized.name,
    price: normalized.price,
    originalPrice: normalized.originalPrice,
    durationMonths: normalized.durationMonths,
    isRecommended: normalized.isRecommended,
    active: normalized.active,
    autoRenewEnabled: normalized.autoRenewEnabled,
    autoRenewDescription: normalized.autoRenewDescription,
    sort: normalized.sort,
    benefitIds: normalized.benefits.map((benefit) => benefit.id)
  }
}

export function createEditableAdminMembershipBenefitDraft(benefitRecord: unknown): EditableAdminMembershipBenefitDraft {
  const normalized = normalizeAdminMembershipBenefitPayload(benefitRecord)

  return {
    name: normalized.name,
    description: normalized.description,
    icon: normalized.icon,
    type: normalizeMembershipBenefitType(normalized.type),
    value: normalized.value ?? '',
    grantQuantity: normalized.grantQuantity,
    validityDays: normalized.validityDays ?? 0,
    active: normalized.active,
    sort: normalized.sort
  }
}

export function buildAdminMembershipPackageUpdatePlan(options: {
  activePackageId: string
  packageId: unknown
  name: unknown
  price: unknown
  originalPrice: unknown
  durationMonths: unknown
  isRecommended: unknown
  active: unknown
  autoRenewEnabled: unknown
  autoRenewDescription: unknown
  sort: unknown
  benefitIds: unknown
}) {
  if (options.activePackageId) {
    return { status: 'busy' } as const
  }

  const packageId = normalizeString(options.packageId)
  if (!packageId) {
    return { status: 'invalid', message: 'missing package id' } as const
  }

  const name = normalizeString(options.name)
  if (!name) {
    return { status: 'invalid', message: '请填写套餐名称' } as const
  }

  const autoRenewDescription = normalizeString(options.autoRenewDescription)
  if (!autoRenewDescription) {
    return { status: 'invalid', message: '请填写自动续费说明' } as const
  }

  const benefitIds = normalizeStringArray(options.benefitIds)
  if (benefitIds.length === 0) {
    return { status: 'invalid', message: '请选择至少一个权益' } as const
  }

  const price = normalizeNonNegativeInteger(options.price, 0)
  const originalPrice = normalizeNonNegativeInteger(options.originalPrice, 0)
  const durationMonths = normalizePositiveInteger(options.durationMonths, 1)
  const sort = normalizeNonNegativeInteger(options.sort, 0)

  const payload: UpdateAdminMembershipPackageParams = {
    name,
    price,
    originalPrice,
    durationMonths,
    isRecommended: normalizeBoolean(options.isRecommended),
    active: normalizeBoolean(options.active),
    autoRenewEnabled: normalizeBoolean(options.autoRenewEnabled),
    autoRenewDescription,
    sort,
    benefitIds
  }

  return {
    status: 'ready',
    packageId,
    payload
  } as const
}

export function buildAdminMembershipBenefitUpdatePlan(options: {
  activeBenefitId: string
  benefitId: unknown
  name: unknown
  description: unknown
  icon: unknown
  type: unknown
  value: unknown
  grantQuantity?: unknown
  validityDays?: unknown
  active: unknown
  sort: unknown
}) {
  if (options.activeBenefitId) {
    return { status: 'busy' } as const
  }

  const benefitId = normalizeString(options.benefitId)
  if (!benefitId) {
    return { status: 'invalid', message: 'missing benefit id' } as const
  }

  const name = normalizeString(options.name)
  if (!name) {
    return { status: 'invalid', message: '请填写权益名称' } as const
  }

  const description = normalizeString(options.description)
  if (!description) {
    return { status: 'invalid', message: '请填写权益说明' } as const
  }

  const icon = normalizeString(options.icon)
  if (!icon) {
    return { status: 'invalid', message: '请填写权益图标' } as const
  }

  const type = normalizeString(options.type)
  if (!membershipBenefitTypes.includes(type as typeof membershipBenefitTypes[number])) {
    return { status: 'invalid', message: '请选择权益类型' } as const
  }

  const payload: UpdateAdminMembershipBenefitParams = {
    name,
    description,
    icon,
    type: type as UpdateAdminMembershipBenefitParams['type'],
    value: normalizeString(options.value) || undefined,
    grantQuantity: normalizePositiveInteger(options.grantQuantity, 1),
    validityDays: normalizeNonNegativeInteger(options.validityDays, 0) || undefined,
    active: normalizeBoolean(options.active),
    sort: normalizeNonNegativeInteger(options.sort, 0)
  }

  return {
    status: 'ready',
    benefitId,
    payload
  } as const
}

function normalizeNullableString(value: unknown) {
  const normalized = normalizeString(value)
  return normalized || null
}

function normalizeNullableNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function normalizeAdminMembershipEntitlementEventPayload(value: unknown): AdminMembershipEntitlementEventRecord {
  const source = isRecord(value) ? value : {}
  return {
    id: normalizeString(source.id),
    action: normalizeString(source.action),
    quantity: normalizeNullableNumber(source.quantity),
    beforeRemaining: normalizeNullableNumber(source.beforeRemaining),
    afterRemaining: normalizeNullableNumber(source.afterRemaining),
    reason: normalizeString(source.reason),
    operatorId: normalizeNullableString(source.operatorId),
    createdAt: normalizeString(source.createdAt)
  }
}

export function normalizeAdminMembershipEntitlementPayload(value: unknown): AdminMembershipEntitlementRecord {
  const source = isRecord(value) ? value : {}
  return {
    id: normalizeString(source.id),
    accountId: normalizeString(source.accountId),
    benefitId: normalizeString(source.benefitId),
    benefitName: normalizeString(source.benefitName),
    benefitDescription: normalizeString(source.benefitDescription),
    benefitType: normalizeMembershipBenefitType(source.benefitType),
    benefitValue: normalizeString(source.benefitValue) || undefined,
    benefitIcon: normalizeString(source.benefitIcon),
    sourcePackageId: normalizeNullableString(source.sourcePackageId),
    sourcePackageName: normalizeNullableString(source.sourcePackageName),
    sourceType: normalizeString(source.sourceType),
    sourceId: normalizeNullableString(source.sourceId),
    reason: normalizeString(source.reason),
    status: normalizeString(source.status),
    totalQuantity: normalizeNonNegativeInteger(source.totalQuantity, 0),
    remainingQuantity: normalizeNonNegativeInteger(source.remainingQuantity, 0),
    usedQuantity: normalizeNonNegativeInteger(source.usedQuantity, 0),
    validFrom: normalizeString(source.validFrom),
    expiresAt: normalizeNullableString(source.expiresAt),
    issuedAt: normalizeString(source.issuedAt),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt),
    events: Array.isArray(source.events)
      ? source.events.map(normalizeAdminMembershipEntitlementEventPayload).filter((event) => Boolean(event.id))
      : []
  }
}

export function normalizeAdminMembershipUserEntitlementsPayload(value: unknown): AdminMembershipUserEntitlementsPayload {
  const source = isRecord(value) ? value : {}
  const account = isRecord(source.account) ? source.account : {}
  const membership = isRecord(source.membership) ? source.membership : {}

  return {
    account: {
      id: normalizeString(account.id),
      phone: normalizeString(account.phone),
      nickname: normalizeString(account.nickname),
      avatar: normalizeNullableString(account.avatar),
      status: normalizeString(account.status)
    },
    membership: {
      id: normalizeString(membership.id),
      userId: normalizeString(membership.userId),
      packageId: normalizeNullableString(membership.packageId),
      packageName: normalizeNullableString(membership.packageName),
      tagName: normalizeString(membership.tagName),
      status: normalizeString(membership.status),
      startDate: normalizeString(membership.startDate),
      endDate: normalizeString(membership.endDate),
      autoRenew: normalizeBoolean(membership.autoRenew)
    },
    entitlements: Array.isArray(source.entitlements)
      ? source.entitlements.map(normalizeAdminMembershipEntitlementPayload).filter((item) => Boolean(item.id))
      : []
  }
}

export function buildAdminMembershipUserEntitlementSearchPlan(options: { loading: boolean; keyword: unknown }) {
  if (options.loading) {
    return { status: 'busy' } as const
  }

  const keyword = normalizeString(options.keyword)
  if (!keyword) {
    return { status: 'invalid', message: '请输入用户 ID、手机号或昵称' } as const
  }

  return { status: 'ready', keyword } as const
}

export function buildAdminMembershipEntitlementActionPlan(options: {
  activeEntitlementId: string
  entitlementId: unknown
  action: 'consume' | 'freeze' | 'revoke'
  quantity?: unknown
  reason: unknown
}) {
  if (options.activeEntitlementId) {
    return { status: 'busy' } as const
  }

  const entitlementId = normalizeString(options.entitlementId)
  if (!entitlementId) {
    return { status: 'invalid', message: 'missing entitlement id' } as const
  }

  const reason = normalizeString(options.reason)
  if (!reason) {
    return { status: 'invalid', message: '请填写权益操作原因' } as const
  }

  if (options.action === 'consume') {
    const quantity = normalizePositiveInteger(options.quantity, 0)
    if (quantity <= 0) {
      return { status: 'invalid', message: '请输入要消耗的正整数次数' } as const
    }

    const payload: AdminMembershipEntitlementConsumeParams = { quantity, reason }
    return { status: 'ready', entitlementId, action: options.action, payload } as const
  }

  const payload: AdminMembershipEntitlementActionParams = { reason }
  return { status: 'ready', entitlementId, action: options.action, payload } as const
}

export function calculateAdminMembershipOperationStats(input: AdminMembershipOperationStatsInput) {
  const orders = Array.isArray(input.orders) ? input.orders : []
  const refunds = Array.isArray(input.refunds) ? input.refunds : []
  const growthLedgers = Array.isArray(input.growthLedgers) ? input.growthLedgers : []
  const entitlements = Array.isArray(input.entitlements) ? input.entitlements : []

  return {
    orderCount: orders.length,
    paidOrderAmount: orders.reduce(
      (sum, order) => (normalizeString(order.status) === 'paid' ? sum + normalizeNumber(order.amount) : sum),
      0
    ),
    pendingRefundCount: refunds.filter((refund) => normalizeString(refund.status) === 'pending').length,
    approvedRefundAmount: refunds.reduce(
      (sum, refund) =>
        normalizeString(refund.status) === 'approved'
          ? sum + normalizeNumber(refund.refundAmount ?? refund.amount)
          : sum,
      0
    ),
    netGrowthPoints: growthLedgers.reduce((sum, ledger) => sum + normalizeNumber(ledger.points), 0),
    remainingEntitlementQuantity: entitlements.reduce(
      (sum, entitlement) => sum + normalizeNonNegativeInteger(entitlement.remainingQuantity, 0),
      0
    ),
    usedEntitlementQuantity: entitlements.reduce(
      (sum, entitlement) => sum + normalizeNonNegativeInteger(entitlement.usedQuantity, 0),
      0
    )
  }
}

export function buildAdminMembershipRefundReviewPlan(options: {
  activeRefundId: string
  refundId: unknown
  action: unknown
  remark: unknown
}) {
  if (options.activeRefundId) {
    return { status: 'busy' } as const
  }

  const refundId = normalizeString(options.refundId)
  if (!refundId) {
    return { status: 'invalid', message: 'missing refund id' } as const
  }

  const action = normalizeString(options.action)
  if (action !== 'approve' && action !== 'reject') {
    return { status: 'invalid', message: '请选择退款审核结果' } as const
  }

  const remark = normalizeString(options.remark)
  if (!remark) {
    return { status: 'invalid', message: '请填写退款审核备注' } as const
  }

  const payload: ReviewAdminMembershipRefundParams = { action, remark }
  return { status: 'ready', refundId, payload } as const
}

export function buildAdminMembershipGrowthAdjustmentPlan(options: {
  loading: boolean
  accountId: unknown
  points: unknown
  reason: unknown
}) {
  if (options.loading) {
    return { status: 'busy' } as const
  }

  const accountId = normalizeString(options.accountId)
  if (!accountId) {
    return { status: 'invalid', message: '请输入会员账号 ID' } as const
  }

  const points = normalizeNumber(typeof options.points === 'string' ? Number(options.points.trim()) : options.points)
  if (!Number.isInteger(points) || points === 0) {
    return { status: 'invalid', message: '成长值调整不能为 0' } as const
  }

  const reason = normalizeString(options.reason)
  if (!reason) {
    return { status: 'invalid', message: '请填写成长值调整原因' } as const
  }

  const payload: AdjustAdminMembershipGrowthParams = { accountId, points, reason }
  return { status: 'ready', payload } as const
}

/** Filter the account ledger already loaded by the operator. This is not a global server search. */
export function filterMembershipEntitlements(records: AdminMembershipEntitlementRecord[], filters: { status: string; type: string; onlyExpiring: boolean }, now = Date.now()) {
  return records.filter(record => {
    if (filters.status !== 'all' && record.status !== filters.status) return false
    if (filters.type !== 'all' && record.benefitType !== filters.type) return false
    if (!filters.onlyExpiring) return true
    const expires = record.expiresAt ? new Date(record.expiresAt).getTime() : NaN
    return ['active', 'reserved'].includes(record.status) && expires > now && expires <= now + 7 * 86400000
  })
}

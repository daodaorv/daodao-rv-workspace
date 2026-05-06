import type {
  AdminMembershipBenefitRecord,
  AdminMembershipPackageRecord,
  UpdateAdminMembershipBenefitParams,
  UpdateAdminMembershipPackageParams
} from '@/api/types'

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
  type: 'DISCOUNT' | 'SERVICE' | 'PRIVILEGE'
  value: string
  active: boolean
  sort: number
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
  return Number.isInteger(value) && (value as number) > 0 ? (value as number) : fallback
}

function normalizeNonNegativeInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) >= 0 ? (value as number) : fallback
}

function normalizeMembershipBenefitType(value: unknown) {
  const normalized = normalizeString(value)
  return normalized === 'SERVICE' || normalized === 'PRIVILEGE' ? normalized : 'DISCOUNT'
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
  if (type !== 'DISCOUNT' && type !== 'SERVICE' && type !== 'PRIVILEGE') {
    return { status: 'invalid', message: '请选择权益类型' } as const
  }

  const payload: UpdateAdminMembershipBenefitParams = {
    name,
    description,
    icon,
    type,
    value: normalizeString(options.value) || undefined,
    active: normalizeBoolean(options.active),
    sort: normalizeNonNegativeInteger(options.sort, 0)
  }

  return {
    status: 'ready',
    benefitId,
    payload
  } as const
}

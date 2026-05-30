import type { CreateEnterpriseBookingParams } from '@/api/enterprise'

export const ENTERPRISE_BOOKING_SCENARIOS = [
  'enterprise_rental',
  'team_building',
  'event_support',
  'long_term_contract'
] as const

export const ENTERPRISE_SETTLEMENT_METHODS = [
  'offline_bank_transfer',
  'platform_balance',
  'monthly_settlement'
] as const

export function getEnterpriseScenarioLabel(value: string) {
  const labels: Record<string, string> = {
    enterprise_rental: '企业租车',
    team_building: '团建活动',
    event_support: '活动保障',
    long_term_contract: '长期用车'
  }
  return labels[value] ?? value
}

function trimString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function positiveInteger(value: unknown, fallback = 1) {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

function positiveNumber(value: unknown) {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
}

export function buildEnterpriseBookingPayload(input: Partial<CreateEnterpriseBookingParams>): CreateEnterpriseBookingParams {
  const companyName = trimString(input.companyName)
  const contactName = trimString(input.contactName)
  const contactPhone = trimString(input.contactPhone)
  const startTime = trimString(input.startTime)
  const endTime = trimString(input.endTime)

  if (!companyName || !contactName || !contactPhone || !startTime || !endTime) {
    throw new Error('请补齐企业名称、联系人、手机号和用车时间')
  }

  const scenario = ENTERPRISE_BOOKING_SCENARIOS.includes(input.businessScenario as never)
    ? input.businessScenario
    : 'team_building'
  const settlementMethod = ENTERPRISE_SETTLEMENT_METHODS.includes(input.settlementMethod as never)
    ? input.settlementMethod
    : 'offline_bank_transfer'

  return {
    companyName,
    contactName,
    contactPhone,
    businessScenario: scenario,
    vehicleCount: positiveInteger(input.vehicleCount),
    attendeeCount: positiveInteger(input.attendeeCount),
    startTime,
    endTime,
    contractRequired: input.contractRequired !== false,
    invoiceRequired: input.invoiceRequired !== false,
    creditRequired: input.creditRequired === true,
    settlementMethod,
    ...(trimString(input.contactEmail) ? { contactEmail: trimString(input.contactEmail) } : {}),
    ...(trimString(input.pickupCity) ? { pickupCity: trimString(input.pickupCity) } : {}),
    ...(trimString(input.pickupStoreId) ? { pickupStoreId: trimString(input.pickupStoreId) } : {}),
    ...(trimString(input.returnStoreId) ? { returnStoreId: trimString(input.returnStoreId) } : {}),
    ...(trimString(input.itinerary) ? { itinerary: trimString(input.itinerary) } : {}),
    ...(positiveNumber(input.budgetAmount) > 0 ? { budgetAmount: positiveNumber(input.budgetAmount) } : {})
  }
}

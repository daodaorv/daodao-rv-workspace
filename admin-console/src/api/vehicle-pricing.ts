import { request } from './http'

export type PriceRuleKind = 'city_factor' | 'time_factor' | 'city_add' | 'vehicle_add' | 'replacement'

export type PriceRuleTarget =
  | { cityId: string }
  | { vehicleId: string }
  | { cityId: string; brandModelProfileId: string }
  | { storeId: string; brandModelProfileId: string }

export interface VehiclePriceRule {
  id: string
  version: number
  name: string
  kind: PriceRuleKind
  startDate: string | null
  endDate: string | null
  targets: PriceRuleTarget[]
  factorBasisPoints: number | null
  amountCents: number | null
  active: boolean
  reason: string
}

export interface PriceRuleTargetLabels {
  city: Record<string, string>
  store: Record<string, string>
  brandModelProfile: Record<string, string>
  vehicle: Record<string, string>
}

export type VehiclePriceRuleInput = Omit<VehiclePriceRule, 'id' | 'version'>

export interface PriceMarker { id: string; updatedAt: string; startDate: string; endDate: string; name: string; note: string }

export interface PriceCoverage { covered: boolean; totalDays: number; missingDates: string[] }

export interface PriceOverallCoverage {
  covered: boolean
  totalVehicles: number
  totalDays: number
  missingCount: number
  missing: Array<{ vehicleId: string; vehicleCode: string; vehicleName: string; date: string; reason: string }>
}

export interface PricePreviewDay {
  date: string
  branch: 'standard' | 'replacement' | 'frozen'
  basePriceCents: number
  cityFactorBasisPoints?: number
  timeFactorBasisPoints?: number
  cityAdjustmentCents?: number
  vehicleAdjustmentCents: number
  replacementCents?: number
  finalDailyPriceCents: number
}

export interface PricePreview {
  vehicleId: string
  cityId: string
  rentalDays: number
  rentalFeeCents: number
  days: PricePreviewDay[]
}

const base = '/admin/v1/vehicle-price-strategy'

export function fetchVehiclePriceRules(kind: PriceRuleKind, page = 1) {
  return request<{ items: VehiclePriceRule[]; pagination: { total: number }; targetLabels: PriceRuleTargetLabels }>(`${base}/rules?kind=${kind}&page=${page}&pageSize=50`)
}

export function saveVehiclePriceRule(input: VehiclePriceRuleInput, existing?: Pick<VehiclePriceRule, 'id' | 'version'>) {
  return request<VehiclePriceRule>(`${base}/rules${existing ? `/${encodeURIComponent(existing.id)}` : ''}`, {
    method: existing ? 'PUT' : 'POST', body: JSON.stringify(existing ? { version: existing.version, rule: input } : input)
  })
}

export function deleteVehiclePriceRule(id: string) {
  return request<{ deleted: boolean }>(`${base}/rules/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export interface PriceRuleBatchInput {
  create: VehiclePriceRuleInput[]
  update: Array<{ id: string; version: number; rule: VehiclePriceRuleInput }>
  delete: Array<{ id: string; version: number }>
}

export function saveVehiclePriceRuleBatch(input: PriceRuleBatchInput) {
  return request<{ created: VehiclePriceRule[]; updated: VehiclePriceRule[]; deleted: string[] }>(`${base}/rules/batch`, {
    method: 'POST', body: JSON.stringify(input)
  })
}

export function fetchPriceMarkers() {
  return request<{ items: PriceMarker[] }>(`${base}/markers`)
}

export function savePriceMarker(input: Omit<PriceMarker, 'id' | 'updatedAt'>, existing?: Pick<PriceMarker, 'id' | 'updatedAt'>) {
  return request<PriceMarker>(`${base}/markers${existing ? `/${encodeURIComponent(existing.id)}` : ''}`, {
    method: existing ? 'PUT' : 'POST',
    body: JSON.stringify(existing ? { ...input, expectedUpdatedAt: existing.updatedAt } : input)
  })
}

export function deletePriceMarker(id: string) {
  return request<{ deleted: boolean }>(`${base}/markers/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

function quoteQuery(input: { vehicleId: string; startDate: string; endDate: string }) {
  return new URLSearchParams(input).toString()
}

export function fetchPriceCoverage(input: { vehicleId: string; startDate: string; endDate: string }) {
  return request<PriceCoverage>(`${base}/coverage?${quoteQuery(input)}`)
}

export function fetchPricePreview(input: { vehicleId: string; startDate: string; endDate: string }) {
  return request<PricePreview>(`${base}/preview?${quoteQuery(input)}`)
}

export function fetchOverallPriceCoverage() { return request<PriceOverallCoverage>(`${base}/coverage/all`) }

import type { RichContentDocument } from '@/shared/rich-content'
import { request } from './http'
import { buildValueFeeQuery, normalizeValueFeeDraft } from '@/modules/value-fees/value-fee-page-logic'

export interface ValueFeeItem {
  id: string
  code: string
  name: string
  description: string | null
  descriptionContent?: RichContentDocument | null
  businessLine: string
  feeType: string
  quantityUnit: string | null
  maxQuantity: number | null
  excludeFromCommission: boolean | null
  pricingUnit: string
  priceCents: number
  scopeType: string
  scope: Record<string, unknown>
  required: boolean
  defaultSelected: boolean
  maxDays: number | null
  sort: number
  version: number
  status: string
  createdAt: string
  updatedAt: string
}

export interface ValueFeeListQuery { keyword?: string; businessLine?: string; status?: string; pricingUnit?: string; page?: number; pageSize?: number }
export interface ValueFeeListItem extends ValueFeeItem { actions: string[] }
export interface ValueFeeListPayload { items: ValueFeeListItem[]; permissions: string[]; scopeType: 'platform' | 'store'; storeId: string | null; pagination: { current: number; pageSize: number; total: number; pages: number } }

export function fetchValueFees(query: ValueFeeListQuery = {}) {
  return request<ValueFeeListPayload>(`/admin/v1/value-fees${buildValueFeeQuery(query)}`)
}

export function createValueFee(draft: Parameters<typeof normalizeValueFeeDraft>[0]) {
  return request<ValueFeeItem>('/admin/v1/value-fees', { method: 'POST', body: JSON.stringify(normalizeValueFeeDraft(draft)) })
}

export function updateValueFee(id: string, version: number, draft: Parameters<typeof normalizeValueFeeDraft>[0]) {
  return request<ValueFeeItem>(`/admin/v1/value-fees/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ version, ...normalizeValueFeeDraft(draft) }) })
}

export function disableValueFee(id: string, version: number, reason: string) {
  return request<ValueFeeItem>(`/admin/v1/value-fees/${encodeURIComponent(id)}/disable`, { method: 'POST', body: JSON.stringify({ version, reason }) })
}

export function enableValueFee(id: string, version: number, reason = '重新启用增值费用') {
  return request<ValueFeeItem>(`/admin/v1/value-fees/${encodeURIComponent(id)}/enable`, { method: 'POST', body: JSON.stringify({ version, reason }) })
}

export function deleteValueFee(id: string, version: number) {
  return request<{ deleted: boolean }>(`/admin/v1/value-fees/${encodeURIComponent(id)}`, { method: 'DELETE', body: JSON.stringify({ version }) })
}

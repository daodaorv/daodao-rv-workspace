import { request } from './http'
import type { PaginationPayload } from './types/shared'

export interface RentalIncidentCorrection {
  id: string
  resolutionId: string
  amountCents: number
  reason: string
  createdAt: string
  lines: Array<{ id: string; sourceType: string; method: string; amountCents: number; status: string }>
}

function endpoint(id: string) {
  return `/admin/v1/orders/incidents/resolutions/${encodeURIComponent(id)}/corrections`
}

export function listRentalIncidentCorrections(id: string, page: number) {
  return request<{ items: RentalIncidentCorrection[]; pagination: PaginationPayload }>(`${endpoint(id)}?page=${page}&pageSize=10`)
}

export function submitRentalIncidentCorrection(id: string, body: { amountCents: number; reason: string; idempotencyKey: string }) {
  return request<RentalIncidentCorrection>(endpoint(id), { method: 'POST', body: JSON.stringify(body) })
}

function lineEndpoint(id: string, correctionId: string, lineId: string) {
  return `${endpoint(id)}/${encodeURIComponent(correctionId)}/lines/${encodeURIComponent(lineId)}`
}

export function reviewRentalIncidentCorrectionRefund(id: string, correctionId: string, lineId: string, body: { action: 'approve' | 'reject'; remark?: string }) {
  return request<{ lineId: string; status: string }>(`${lineEndpoint(id, correctionId, lineId)}/review`, { method: 'PATCH', body: JSON.stringify(body) })
}

export function refreshRentalIncidentCorrectionRefund(id: string, correctionId: string, lineId: string) {
  return request<{ lineId: string; status: string }>(`${lineEndpoint(id, correctionId, lineId)}/refresh`, { method: 'POST' })
}

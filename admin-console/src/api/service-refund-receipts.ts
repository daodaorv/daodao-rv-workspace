import { request, requestBlob } from './http'

export interface ServiceRefundReceipt {
  id: string
  bankReference: string
  status: 'pending' | 'verified'
  recordedByMe: boolean
  recordedAt: string
  verifiedAt: string | null
  pendingRecoveryCents: number
}
export interface ServiceRefundRow {
  workOrderId: string
  workOrderNo: string
  refundId: string
  refundCents: number
  receipt: ServiceRefundReceipt | null
}
interface ReceiptFields { refundId: string; refundCents: number; bankReference: string }
const base = '/admin/v1/finance/service-refund-receipts'
export const listServiceRefundReceipts = (workOrderNo: string) =>
  request<ServiceRefundRow[]>(`${base}?workOrderNo=${encodeURIComponent(workOrderNo)}`)
export function recordServiceRefundReceipt(workOrderId: string, body: ReceiptFields & { file: File }) {
  const form = new FormData()
  form.append('refundId', body.refundId)
  form.append('refundCents', String(body.refundCents))
  form.append('bankReference', body.bankReference)
  form.append('file', body.file)
  return request<ServiceRefundReceipt>(`${base}/${encodeURIComponent(workOrderId)}`, { method: 'POST', body: form })
}
export const getServiceRefundReceiptBlob = (id: string) => requestBlob(`${base}/${encodeURIComponent(id)}/content`)
export const verifyServiceRefundReceipt = (id: string, body: ReceiptFields & { workOrderId: string }) =>
  request<ServiceRefundReceipt>(`${base}/${encodeURIComponent(id)}/verify`, { method: 'POST', body: JSON.stringify(body) })

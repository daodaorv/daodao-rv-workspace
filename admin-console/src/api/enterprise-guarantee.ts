import type { GuaranteeLedger } from '../../../mobile-admin/utils/enterprise-guarantee'
import { request } from './http'
import { encodeRequiredPathParam } from './params'

type Versioned = { version: number; idempotencyKey: string }
type Authorized = Versioned & { authorizationId: string; confirmedAmount: number }
export type AdminGuaranteeWrite =
  | { action: 'create'; data: { vehicleAmount: number; trafficAmount: number; idempotencyKey: string } }
  | { action: 'pay-wallet'; data: Authorized }
  | { action: 'review'; data: Authorized & { approved: boolean } }
  | { action: 'deduct'; data: Versioned & { subOrderId: string; amount: number; reason: string } }
  | { action: 'settle'; data: Versioned }

export function writeEnterpriseGuarantee(id: string, input: AdminGuaranteeWrite) {
  const encoded = encodeRequiredPathParam(id, 'id')
  const path = input.action === 'create' ? `enterprise-master-orders/${encoded}/guarantees` : `enterprise-guarantees/${encoded}/${input.action}`
  return request<{ manualReview?: boolean; message?: string } | null>(`/admin/v1/${path}`, { method: 'POST', body: JSON.stringify(input.data) })
}
export type { GuaranteeLedger }

export interface GuaranteeManualCase {
  id: string
  ledgerId: string | null
  subOrderId: string
  action: 'deduct' | 'evidence'
  payload: unknown
  createdAt: string
}

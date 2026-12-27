import { request } from './api.js'

export function convertEnterpriseBooking(id) {
  return request(`/ops/v1/enterprise-bookings/${encodeURIComponent(id)}/convert`, { method: 'POST' })
}

export function requoteEnterpriseSubOrder(id, amount, enterpriseConfirmed, isFree = false) {
  return request(`/ops/v1/enterprise-sub-orders/${encodeURIComponent(id)}/requote`, {
    method: 'POST', data: { amount, enterpriseConfirmed, isFree }
  })
}

const proofBase = '/ops/v1/enterprise-transfer-proofs'

export function fetchEnterpriseTransferProofs(data = {}) {
  return request(proofBase, { data })
}

export function reviewEnterpriseTransferProof(id, data) {
  return request(`${proofBase}/${encodeURIComponent(id)}/review`, { method: 'POST', data })
}

export function enterpriseTransferProofContentPath(id, assetId) {
  return `${proofBase}/${encodeURIComponent(id)}/assets/${encodeURIComponent(assetId)}/content`
}

export function submitGuaranteeEvidence(id, data) {
  return request(`/ops/v1/enterprise-sub-orders/${encodeURIComponent(id)}/guarantee-evidence`, {
    method: 'POST', data, showPermissionAndNotFoundMessages: true
  })
}

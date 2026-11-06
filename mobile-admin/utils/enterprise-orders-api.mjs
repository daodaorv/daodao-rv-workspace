import request from './request.js'

export function listEnterpriseMasterOrders(params = {}) {
  return request.get('/api/admin/v1/enterprise-master-orders', params)
}

export function getEnterpriseMasterOrder(id) {
  return request.get(`/api/admin/v1/enterprise-master-orders/${encodeURIComponent(id)}`)
}

export function payEnterpriseGuarantee(id) {
  return request.post(`/api/admin/v1/enterprise-guarantees/${encodeURIComponent(id)}/pay-wallet`, {})
}

export function createEnterpriseInvoice(id) {
  return request.post(`/api/admin/v1/enterprise-master-orders/${encodeURIComponent(id)}/invoice`, {})
}

export function fulfillEnterpriseSubOrder(id) {
  return request.post(`/api/admin/v1/enterprise-sub-orders/${encodeURIComponent(id)}/fulfill`, {})
}

import * as request from './request.js'

export function listEnterpriseMasterOrders(params = {}) {
  return request.get('/api/admin/v1/enterprise-master-orders', params)
}

export function getEnterpriseMasterOrder(id) {
  return request.get(`/api/admin/v1/enterprise-master-orders/${encodeURIComponent(id)}`)
}

export function fulfillEnterpriseSubOrder(id) {
  return request.post(`/api/admin/v1/enterprise-sub-orders/${encodeURIComponent(id)}/fulfill`, {})
}

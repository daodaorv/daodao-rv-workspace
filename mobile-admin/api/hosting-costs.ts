import { request } from '../utils/api.js'

export function fetchOwnerPendingHostingCosts() {
  return request('/ops/v1/hosting/cost-charges/owner-pending')
}

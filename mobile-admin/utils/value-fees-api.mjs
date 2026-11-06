import { get, post, patch } from './request.js'
export const fetchOpsValueFees = (query = {}) => get('/ops/v1/value-fees', query)
export const createOpsValueFee = (payload) => post('/ops/v1/value-fees', payload)
export const updateOpsValueFee = (id, payload) => patch(`/ops/v1/value-fees/${encodeURIComponent(id)}`, payload)
export const disableOpsValueFee = (id, version) => post(`/ops/v1/value-fees/${encodeURIComponent(id)}/disable`, { version })

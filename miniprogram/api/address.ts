/**
 * 地址管理 API
 */

import { get, post, put, del } from '@/utils/request'

export interface AddressPayload extends Record<string, unknown> {
  name: string
  phone: string
  province: string
  city: string
  district: string
  detail: string
  tag?: string
  isDefault?: boolean
}

export const getAddresses = () => {
  return get('/v1/addresses')
}

export const getAddressDetail = (id: string) => {
  return get(`/v1/addresses/${id}`)
}

export const createAddress = (data: AddressPayload) => {
  return post('/v1/addresses', data)
}

export const updateAddress = (id: string, data: Partial<AddressPayload>) => {
  return put(`/v1/addresses/${id}`, data)
}

export const deleteAddress = (id: string) => {
  return del(`/v1/addresses/${id}`)
}

export default {
  getAddresses,
  getAddressDetail,
  createAddress,
  updateAddress,
  deleteAddress
}

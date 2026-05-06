import { API_BASE_URL } from '@/config/api'

export interface ReverseGeocodeAddress {
  address: string
  latitude: number
  longitude: number
}

function readEnvString(key: string) {
  try {
    const value = import.meta.env?.[key]
    return typeof value === 'string' && value.trim() ? value.trim() : ''
  } catch (error) {
    return ''
  }
}

function normalizeUrl(value: string) {
  if (!value) {
    return ''
  }

  if (/^https?:\/\//.test(value)) {
    return value
  }

  return `${API_BASE_URL}${value.startsWith('/') ? value : `/${value}`}`
}

export const TENCENT_MAP_H5_KEY = readEnvString('VITE_TENCENT_MAP_H5_KEY') || 'GQZBZ-VEYLN-CPSFE-SLP3U-Z7JKT-ODFBM'
export const TENCENT_MAP_WEBSERVICE_KEY =
  readEnvString('VITE_TENCENT_MAP_WEBSERVICE_KEY') || TENCENT_MAP_H5_KEY
export const MAP_REVERSE_GEOCODE_PROXY_URL = normalizeUrl(readEnvString('VITE_MAP_REVERSE_GEOCODE_PROXY_URL'))

function requestJson<T>(url: string, data: Record<string, unknown>) {
  return new Promise<T>((resolve, reject) => {
    uni.request({
      url,
      method: 'GET',
      data,
      success: (response) => resolve(response.data as T),
      fail: reject
    })
  })
}

function joinAddressComponent(component: Record<string, unknown> | undefined) {
  if (!component) {
    return ''
  }

  return ['province', 'city', 'district', 'street']
    .map((key) => component[key])
    .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    .join('')
}

function parseReverseGeocodePayload(payload: any, latitude: number, longitude: number): ReverseGeocodeAddress | null {
  const data = payload?.code === 0 ? payload.data : payload
  const result = data?.result ?? data
  const recommended =
    typeof result?.formatted_addresses?.recommend === 'string' ? result.formatted_addresses.recommend.trim() : ''
  const address = typeof result?.address === 'string' ? result.address.trim() : ''
  const componentAddress = joinAddressComponent(result?.address_component)
  const finalAddress = recommended || address || componentAddress

  if (!finalAddress) {
    return null
  }

  return {
    address: finalAddress,
    latitude,
    longitude
  }
}

export async function reverseGeocodeLocation(latitude: number, longitude: number): Promise<ReverseGeocodeAddress | null> {
  const location = `${latitude},${longitude}`
  const url = MAP_REVERSE_GEOCODE_PROXY_URL || 'https://apis.map.qq.com/ws/geocoder/v1/'
  const data = MAP_REVERSE_GEOCODE_PROXY_URL
    ? { latitude, longitude }
    : {
        location,
        key: TENCENT_MAP_WEBSERVICE_KEY,
        get_poi: 0
      }

  const payload = await requestJson(url, data)
  return parseReverseGeocodePayload(payload, latitude, longitude)
}

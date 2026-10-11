import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import { resolveMapRuntimeSettings } from '../../services/system-settings-service.js'
import { buildTencentWebServiceSignature } from '../../services/tencent-map-signature.js'

const reverseGeocodeQuerySchema = z.object({
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180)
})

const geocodeQuerySchema = z.object({
  address: z.string().trim().min(1).max(200),
  city: z.string().trim().max(80).optional()
})

type MapProvider = 'amap' | 'tencent'

type TencentGeocodePayload = {
  status?: number
  message?: string
  result?: unknown
}

type AmapGeocodeLocationItem = {
  location?: string
  formatted_address?: string
  country?: string
  province?: string
  city?: string | string[]
  district?: string
  township?: string
  street?: string
  number?: string
  adcode?: string
  citycode?: string
}

type AmapGeocodePayload = {
  status?: string
  info?: string
  geocodes?: AmapGeocodeLocationItem[]
}

type AmapReverseGeocodePayload = {
  status?: string
  info?: string
  regeocode?: {
    formatted_address?: string
    addressComponent?: {
      country?: string
      province?: string
      city?: string | string[]
      district?: string
      township?: string
      towncode?: string
      adcode?: string
      citycode?: string
      streetNumber?: {
        street?: string
        number?: string
      }
    }
  }
}

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function numberValue(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }

  return null
}

function normalizeProvider(value: unknown): MapProvider {
  return text(value) === 'amap' ? 'amap' : 'tencent'
}

function normalizeAmapCity(value: string | string[] | undefined) {
  if (Array.isArray(value)) {
    return text(value[0])
  }

  return text(value)
}

function buildMissingConfigMessage() {
  return '地图地址解析服务未配置，请先在系统管理-系统配置中完成地图服务配置'
}

function buildTencentSignatureConfigMessage() {
  return '腾讯 WebService 签名校验已开启，但未配置 WebService SK，请先在系统管理-系统配置中补充'
}

function buildUpstreamErrorMessage(provider: MapProvider, mode: 'geocode' | 'reverse-geocode') {
  if (mode === 'reverse-geocode') {
    return provider === 'amap' ? '高德逆地理编码服务异常' : '腾讯地图逆地理编码服务异常'
  }

  return provider === 'amap' ? '高德地址解析服务异常' : '腾讯地图地址解析服务异常'
}

function normalizeTencentSuccess(payload: TencentGeocodePayload | null) {
  return Boolean(payload && payload.status === 0)
}

function normalizeAmapSuccess(payload: AmapGeocodePayload | AmapReverseGeocodePayload | null) {
  return Boolean(payload && payload.status === '1')
}

function normalizeTencentGeocodeResult(payload: TencentGeocodePayload | null) {
  return payload?.result ?? null
}

function normalizeAmapGeocodeResult(payload: AmapGeocodePayload | null) {
  const first = Array.isArray(payload?.geocodes) ? payload?.geocodes[0] : null
  const locationParts = text(first?.location).split(',')
  const lng = numberValue(locationParts[0])
  const lat = numberValue(locationParts[1])

  if (lng === null || lat === null) {
    return null
  }

  return {
    title: text(first?.formatted_address) || text(first?.street) || text(first?.district) || text(first?.province),
    location: {
      lat,
      lng
    },
    ad_info: {
      province: text(first?.province),
      city: normalizeAmapCity(first?.city),
      district: text(first?.district),
      adcode: text(first?.adcode),
      city_code: text(first?.citycode)
    }
  }
}

function normalizeTencentReverseGeocodeResult(payload: TencentGeocodePayload | null) {
  return payload?.result ?? null
}

function normalizeAmapReverseGeocodeResult(payload: AmapReverseGeocodePayload | null) {
  const component = payload?.regeocode?.addressComponent
  const formattedAddress = text(payload?.regeocode?.formatted_address)
  const city = normalizeAmapCity(component?.city)
  const district = text(component?.district)
  const township = text(component?.township)
  const street = text(component?.streetNumber?.street) || township
  const streetNumber = text(component?.streetNumber?.number)
  const recommend = [formattedAddress, district || township].filter(Boolean).join(' ').trim() || formattedAddress

  return {
    address: formattedAddress,
    formatted_addresses: {
      recommend
    },
    address_component: {
      nation: text(component?.country),
      province: text(component?.province),
      city,
      district,
      street,
      street_number: streetNumber,
      adcode: text(component?.adcode),
      city_code: text(component?.citycode)
    }
  }
}

async function fetchJson<T>(url: URL) {
  const response = await fetch(url)
  const payload = (await response.json().catch(() => null)) as T | null
  return { response, payload }
}

export async function registerLocationRoutes(app: FastifyInstance) {
  app.get('/v1/location/reverse-geocode', async (request, reply) => {
    const query = reverseGeocodeQuerySchema.parse(request.query)
    const settings = await resolveMapRuntimeSettings(app.prisma)
    const provider = normalizeProvider(settings.provider)
    const key = text(settings.webServiceKey)

    if (!key) {
      return reply.status(503).send({ code: 503, message: buildMissingConfigMessage(), data: null })
    }

    if (provider === 'tencent') {
      const url = new URL('https://apis.map.qq.com/ws/geocoder/v1/')
      const params: Record<string, string> = { location: `${query.latitude},${query.longitude}`, key, get_poi: '0' }
      if (settings.tencentSignatureEnabled) {
        if (!text(settings.tencentWebServiceSk)) return reply.status(503).send({ code: 503, message: buildTencentSignatureConfigMessage(), data: null })
        params.sig = buildTencentWebServiceSignature('/ws/geocoder/v1/', params, text(settings.tencentWebServiceSk))
      }
      for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value)

      const { response, payload } = await fetchJson<TencentGeocodePayload>(url)
      if (!response.ok || !normalizeTencentSuccess(payload)) {
        return reply.status(502).send({
          code: 502,
          message: payload?.message || buildUpstreamErrorMessage(provider, 'reverse-geocode'),
          data: null
        })
      }

      return success({
        status: payload?.status ?? 0,
        message: payload?.message,
        result: normalizeTencentReverseGeocodeResult(payload)
      })
    }

    const url = new URL('https://restapi.amap.com/v3/geocode/regeo')
    url.searchParams.set('location', `${query.longitude},${query.latitude}`)
    url.searchParams.set('key', key)
    url.searchParams.set('extensions', 'base')
    url.searchParams.set('radius', '0')

    const { response, payload } = await fetchJson<AmapReverseGeocodePayload>(url)
    if (!response.ok || !normalizeAmapSuccess(payload)) {
      return reply.status(502).send({
        code: 502,
        message: payload?.info || buildUpstreamErrorMessage(provider, 'reverse-geocode'),
        data: null
      })
    }

    return success({
      status: 0,
      message: payload?.info,
      result: normalizeAmapReverseGeocodeResult(payload)
    })
  })

  app.get('/v1/location/geocode', async (request, reply) => {
    const query = geocodeQuerySchema.parse(request.query)
    const settings = await resolveMapRuntimeSettings(app.prisma)
    const provider = normalizeProvider(settings.provider)
    const key = text(settings.webServiceKey)

    if (!key) {
      return reply.status(503).send({ code: 503, message: buildMissingConfigMessage(), data: null })
    }

    if (provider === 'tencent') {
      const url = new URL('https://apis.map.qq.com/ws/geocoder/v1/')
      const params: Record<string, string> = { address: query.address, key }
      if (query.city) params.region = query.city
      if (settings.tencentSignatureEnabled) {
        if (!text(settings.tencentWebServiceSk)) return reply.status(503).send({ code: 503, message: buildTencentSignatureConfigMessage(), data: null })
        params.sig = buildTencentWebServiceSignature('/ws/geocoder/v1/', params, text(settings.tencentWebServiceSk))
      }
      for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value)

      const { response, payload } = await fetchJson<TencentGeocodePayload>(url)
      if (!response.ok || !normalizeTencentSuccess(payload)) {
        return reply.status(502).send({
          code: 502,
          message: payload?.message || buildUpstreamErrorMessage(provider, 'geocode'),
          data: null
        })
      }

      return success({
        status: payload?.status ?? 0,
        message: payload?.message,
        result: normalizeTencentGeocodeResult(payload)
      })
    }

    const url = new URL('https://restapi.amap.com/v3/geocode/geo')
    url.searchParams.set('address', query.address)
    url.searchParams.set('key', key)
    if (query.city) {
      url.searchParams.set('city', query.city)
    } else if (text(settings.regionHint)) {
      url.searchParams.set('city', text(settings.regionHint))
    }

    const { response, payload } = await fetchJson<AmapGeocodePayload>(url)
    if (!response.ok || !normalizeAmapSuccess(payload)) {
      return reply.status(502).send({
        code: 502,
        message: payload?.info || buildUpstreamErrorMessage(provider, 'geocode'),
        data: null
      })
    }

    const result = normalizeAmapGeocodeResult(payload)
    if (!result) {
      return reply.status(502).send({
        code: 502,
        message: buildUpstreamErrorMessage(provider, 'geocode'),
        data: null
      })
    }

    return success({
      status: 0,
      message: payload?.info,
      result
    })
  })
}

import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import { classifyMapError, MapUpstreamError, tryTencentMapKeys } from '../../services/map-key-pool.js'

const reverseQuery = z.object({ latitude: z.coerce.number().min(-90).max(90), longitude: z.coerce.number().min(-180).max(180) })
const addressQuery = z.object({ address: z.string().trim().min(1).max(200), city: z.string().trim().max(80).optional() })
type TencentResult = { status?: number; message?: string; result?: unknown }

async function geocodeRequest(key: string, params: Record<string, string>) {
  const url = new URL('https://apis.map.qq.com/ws/geocoder/v1/')
  url.searchParams.set('key', key)
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value)
  let response: Response
  try { response = await fetch(url, { signal: AbortSignal.timeout(10000) }) }
  catch { throw new MapUpstreamError('network') }
  const payload = await response.json().catch(() => null) as TencentResult | null
  if (!response.ok || payload?.status !== 0 || !payload.result) throw new MapUpstreamError(classifyMapError(payload?.status, payload?.message))
  return payload
}

export async function registerLocationRoutes(app: FastifyInstance) {
  app.get('/v1/location/reverse-geocode', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    const query = reverseQuery.parse(request.query)
    try {
      const payload = await tryTencentMapKeys(app.prisma, (key) => geocodeRequest(key, { location: `${query.latitude},${query.longitude}`, get_poi: '0' }))
      return success({ status: 0, message: payload.message, result: payload.result })
    } catch {
      return reply.status(503).send({ code: 503, message: '地图服务暂不可用', data: null })
    }
  })

  app.get('/v1/location/geocode', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    const query = addressQuery.parse(request.query)
    try {
      const payload = await tryTencentMapKeys(app.prisma, (key) => geocodeRequest(key, { address: query.address, ...(query.city ? { region: query.city } : {}) }))
      return success({ status: 0, message: payload.message, result: payload.result })
    } catch {
      return reply.status(503).send({ code: 503, message: '地图服务暂不可用', data: null })
    }
  })
}

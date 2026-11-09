import type { PrismaClient } from '@prisma/client'
import { classifyMapError, MapUpstreamError, tryTencentMapKeys } from './map-key-pool.js'

type Coordinates = { latitude: number; longitude: number }

export async function fetchDrivingRouteDistanceKm(key: string, from: Coordinates, to: Coordinates, fetcher: typeof fetch = fetch) {
  const url = new URL('https://apis.map.qq.com/ws/direction/v1/driving/')
  url.searchParams.set('key', key)
  url.searchParams.set('from', `${from.latitude},${from.longitude}`)
  url.searchParams.set('to', `${to.latitude},${to.longitude}`)
  url.searchParams.set('policy', 'LEAST_TIME')
  let response: Response
  try { response = await fetcher(url, { signal: AbortSignal.timeout(10000) }) }
  catch { throw new MapUpstreamError('network') }
  const payload = await response.json().catch(() => null) as { status?: number; message?: string; result?: { routes?: Array<{ distance?: number }> } } | null
  const meters = Number(payload?.result?.routes?.[0]?.distance)
  if (!response.ok || payload?.status !== 0 || !Number.isFinite(meters) || meters <= 0) {
    throw new MapUpstreamError(classifyMapError(payload?.status, payload?.message))
  }
  return { distanceKm: meters / 1000, provider: 'tencent' as const }
}

export async function resolveDrivingRouteDistanceKm(db: PrismaClient, from: Coordinates, to: Coordinates) {
  for (const point of [from, to]) {
    if (!Number.isFinite(point.latitude) || !Number.isFinite(point.longitude) || Math.abs(point.latitude) > 90 || Math.abs(point.longitude) > 180) throw new Error('门店定位无效')
  }
  return tryTencentMapKeys(db, (key) => fetchDrivingRouteDistanceKm(key, from, to))
}

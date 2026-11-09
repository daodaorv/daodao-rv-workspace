import { describe, expect, it, vi } from 'vitest'
import { fetchDrivingRouteDistanceKm } from '../src/services/driving-route-distance.js'

const from = { latitude: 22.5, longitude: 114 }
const to = { latitude: 23.1, longitude: 113.3 }

describe('驾车路线计费距离', () => {
  it('使用供应商返回的道路米数转换公里，不使用两坐标直线距离', async () => {
    const fetcher = vi.fn(async (_url: Parameters<typeof fetch>[0], _options?: RequestInit) => new Response(JSON.stringify({ status: 0, result: { routes: [{ distance: 123450 }] } })))
    expect(await fetchDrivingRouteDistanceKm('test-key', from, to, fetcher as typeof fetch)).toEqual({ provider: 'tencent', distanceKm: 123.45 })
    const url = new URL(String(fetcher.mock.calls[0]?.[0]))
    expect(url.pathname).toBe('/ws/direction/v1/driving/')
    expect(url.searchParams.get('from')).toBe('22.5,114')
    expect(url.searchParams.get('to')).toBe('23.1,113.3')
  })
  it('无有效路线或地图失败时拒绝报价，不回退直线距离', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ status: 0, result: { routes: [] } })))
    await expect(fetchDrivingRouteDistanceKm('test-key', from, to, fetcher as typeof fetch)).rejects.toThrow('腾讯地图服务异常')
  })
})

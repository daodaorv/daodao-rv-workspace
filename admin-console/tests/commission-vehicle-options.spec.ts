import { afterEach, expect, it, vi } from 'vitest'
import { loadCommissionVehicleOptions } from '../src/modules/cooperation/vehicle-options'
afterEach(() => vi.unstubAllGlobals())
it('遵守车辆接口50条上限并能选择第51辆车', async () => {
  const fetch = vi.fn().mockImplementation(async (url: string) => {
    const query = new URL(url).searchParams
    expect(query.get('pageSize')).toBe('50')
    const page = Number(query.get('page'))
    const vehicles = Array.from({ length: page === 1 ? 50 : 1 }, (_, i) => ({ id: String((page - 1) * 50 + i + 1), name: '测试车辆', licensePlate: '测试' }))
    return new Response(JSON.stringify({ code: 0, data: { vehicles, pagination: { total: 51 } } }))
  })
  vi.stubGlobal('fetch', fetch)
  const items = await loadCommissionVehicleOptions()
  expect(items).toHaveLength(51)
  expect(items[50].id).toBe('51')
  expect(fetch).toHaveBeenCalledTimes(2)
})

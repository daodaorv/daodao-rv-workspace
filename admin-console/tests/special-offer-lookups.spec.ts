import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadSpecialOfferLookups } from '../src/modules/special-offers/special-offer-lookups'

vi.mock('../src/api/vehicles', () => ({ fetchAdminVehicles: vi.fn() }))
vi.mock('../src/api/store', () => ({ fetchAdminStores: vi.fn() }))
import { fetchAdminVehicles } from '../src/api/vehicles'
import { fetchAdminStores } from '../src/api/store'

describe('特惠套餐选项分页', () => {
  beforeEach(() => vi.resetAllMocks())
  it('遵守接口每页50条限制并保留后续页车辆和门店', async () => {
    const vehicles = Array.from({ length: 101 }, (_, i) => ({ id: `v${i}` }))
    const stores = Array.from({ length: 51 }, (_, i) => ({ id: `s${i}` }))
    function response(items: { id: string }[], key: string, query: any) {
      expect(query.pageSize).toBeLessThanOrEqual(50)
      return { [key]: items.slice((query.page - 1) * query.pageSize, query.page * query.pageSize),
        pagination: { current: query.page, pageSize: query.pageSize, total: items.length, pages: Math.ceil(items.length / query.pageSize) } }
    }
    vi.mocked(fetchAdminVehicles).mockImplementation(async query => response(vehicles, 'vehicles', query) as any)
    vi.mocked(fetchAdminStores).mockImplementation(async query => response(stores, 'stores', query) as any)
    const result = await loadSpecialOfferLookups()
    expect(result.vehicles).toEqual(vehicles)
    expect(result.stores).toEqual(stores)
    expect(fetchAdminVehicles).toHaveBeenCalledTimes(3)
    expect(fetchAdminStores).toHaveBeenCalledTimes(2)
  })

  it('空列表只请求首页', async () => {
    const pagination = { current: 1, pageSize: 50, total: 0, pages: 0 }
    vi.mocked(fetchAdminVehicles).mockResolvedValue({ vehicles: [], pagination })
    vi.mocked(fetchAdminStores).mockResolvedValue({ stores: [], pagination })
    expect(await loadSpecialOfferLookups()).toEqual({ vehicles: [], stores: [] })
    expect(fetchAdminVehicles).toHaveBeenCalledTimes(1)
    expect(fetchAdminStores).toHaveBeenCalledTimes(1)
  })

  it('后续页失败时向页面报告错误，不返回不完整选项', async () => {
    vi.mocked(fetchAdminVehicles)
      .mockResolvedValueOnce({ vehicles: [], pagination: { current: 1, pageSize: 50, total: 51, pages: 2 } })
      .mockRejectedValueOnce(new Error('车辆加载失败'))
    vi.mocked(fetchAdminStores).mockResolvedValue({ stores: [], pagination: { current: 1, pageSize: 50, total: 0, pages: 0 } })
    await expect(loadSpecialOfferLookups()).rejects.toThrow('车辆加载失败')
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadOfferOptions } from '../src/modules/special-offers/special-offer-lookups'
import { fetchOfferOptions } from '../src/api/special-offers'

vi.mock('../src/api/special-offers', () => ({ fetchOfferOptions: vi.fn() }))

describe('特惠套餐门店与车辆', () => {
  beforeEach(() => vi.resetAllMocks())
  it('门店独立加载，未入库车辆不影响柏龙门店显示', async () => {
    const items = [{ id: 'a', name: '柏龙房车城店' }]
    vi.mocked(fetchOfferOptions).mockResolvedValueOnce({ items, pagination: { current: 1, pageSize: 50, total: 1, pages: 1 } })
    expect(await loadOfferOptions({ kind: 'stores' })).toEqual(items)
    expect(fetchOfferOptions).toHaveBeenCalledExactlyOnceWith({ kind: 'stores', page: 1, pageSize: 50 })
  })
  it('按取车店逐页拉取可交付车辆，不用车辆所属门店再次过滤', async () => {
    const items = Array.from({ length: 101 }, (_, i) => ({ id: String(i), name: '测试车', storeId: 'b' }))
    vi.mocked(fetchOfferOptions).mockImplementation(async ({ page, pageSize, ...params }) => {
      expect(params).toEqual({ kind: 'vehicles', pickupStoreId: 'a' })
      return { items: items.slice((page - 1) * pageSize, page * pageSize), pagination: { current: page, pageSize, total: items.length, pages: 3 } }
    })
    expect(await loadOfferOptions({ kind: 'vehicles', pickupStoreId: 'a' })).toEqual(items)
    expect(fetchOfferOptions).toHaveBeenCalledTimes(3)
  })
  it('无车与查询失败分开处理', async () => {
    const query = { kind: 'vehicles', pickupStoreId: 'a' } as const
    vi.mocked(fetchOfferOptions)
      .mockResolvedValueOnce({ items: [], pagination: { current: 1, pageSize: 50, total: 0, pages: 0 } })
      .mockResolvedValueOnce({ items: [], pagination: { current: 1, pageSize: 50, total: 51, pages: 2 } })
      .mockRejectedValueOnce(new Error('车辆加载失败'))
    expect(await loadOfferOptions(query)).toEqual([])
    await expect(loadOfferOptions(query)).rejects.toThrow('车辆加载失败')
  })
})

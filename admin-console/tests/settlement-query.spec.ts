import { afterEach, expect, it, vi } from 'vitest'
import { listSalesOrders } from '../src/api/sales-orders'
import { listCommissionSettlementBatches, listCommissionAllocations, listMyCommissionSettlementBatches } from '../src/api/commission'

vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ sales: { read: true } }) }))

afterEach(() => vi.unstubAllGlobals())

it('未选择或清空筛选条件时不向销售及分润接口发送空枚举', async () => {
  const fetch = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ code: 0, data: { items: [], total: 0 } })))
  vi.stubGlobal('fetch', fetch)
  await listSalesOrders({ businessType: undefined, status: undefined, keyword: undefined, page: '1' })
  await listCommissionSettlementBatches({ partyRole: undefined, status: '', page: '1' })
  await listCommissionAllocations({ businessType: '', status: undefined })
  await listMyCommissionSettlementBatches({ status: undefined })
  for (const [url] of fetch.mock.calls) {
    const params = new URL(String(url)).searchParams
    expect([...params.values()].some(value => value === 'undefined' || value === '')).toBe(false)
  }
  expect(new URL(String(fetch.mock.calls[0][0])).searchParams.get('page')).toBe('1')
})

import { afterEach, describe, expect, it, vi } from 'vitest'
import { saveSupplierCostRule } from '../src/api/supplier-settlements'

afterEach(() => { vi.unstubAllGlobals(); localStorage.clear() })
describe('供应商底价编辑契约', () => {
  const input = { resourceType: 'campsite' as const, resourceId: 'camp-1', supplierId: 'partner-1', feeType: 'camp_fee', quotedCents: 10000 }
  it('更新传递读取时的版本，不改变资源和供应商', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: 0, data: { ...input, id: 'rule-1', version: 3, status: 'active' } }), { status: 200 }))
    vi.stubGlobal('fetch', fetch)
    const saved = await saveSupplierCostRule({ ...input, expectedVersion: 2 })
    expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual({ ...input, expectedVersion: 2 })
    expect(saved.version).toBe(3)
  })
  it('版本冲突抛出提示，不自动重试覆盖', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: 409, message: '供应商底价规则已更新，请刷新后重试' }), { status: 409 }))
    vi.stubGlobal('fetch', fetch)
    await expect(saveSupplierCostRule({ ...input, expectedVersion: 1 })).rejects.toThrow('供应商底价规则已更新')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})

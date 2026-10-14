import { describe, expect, it } from 'vitest'

describe('供应商结算 API 导出边界', () => {
  it('不暴露没有页面调用的直接创建和审批封装', async () => {
    const api = await import('@/api/supplier-settlements')

    expect(api).not.toHaveProperty('createSupplierSettlement')
    expect(api).not.toHaveProperty('approveSupplierSettlement')
  })
})

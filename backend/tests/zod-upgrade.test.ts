import { expect, test } from 'vitest'
import { z as v3 } from 'zod/v3'
import { z } from 'zod'
import { profilePatchSchema, profileSchema } from '../src/routes/admin-brand-models.js'
import { supplierProductPatchSchema, supplierProductSchema } from '../src/routes/cooperation-management.js'
import { originalUrlSchema } from '../src/lib/original-url.js'
import { previousRichContentSchema } from '../src/lib/rich-content.js'

test('车型局部更新仅写入提交字段，创建保留默认值', () => {
  const old = v3.object({ seats: v3.coerce.number().int().min(0).default(0) }).partial()
  expect(z.object({ seats: z.number().default(0) }).partial().parse({})).toEqual({ seats: 0 })
  for (const input of [{}, { seats: '3' }, { seats: 0 }]) expect(profilePatchSchema.parse(input)).toStrictEqual(old.parse(input))
  const patch = { images: [], source: { a: 2 }, status: 'disabled' }
  expect(profilePatchSchema.parse(patch)).toStrictEqual(patch)
  expect(profilePatchSchema.safeParse({ seats: -1 }).success).toBe(false)
  const base = { brand: '甲', model: '乙', vehicleType: 'motorhome_a', rentalBasePriceCents: 0 }
  expect(profileSchema.parse(base)).toStrictEqual({ ...base, images: [], seats: 0, beds: 0, dimensions: {}, fuelType: '', transmission: '', features: [], parameters: {}, source: {}, status: 'active' })
})

test('供应商产品局部更新不补成本、资产或状态', () => {
  expect(supplierProductPatchSchema.parse({})).toStrictEqual({})
  const patch = { fixedCostCents: 0, assetIds: [], status: 'inactive', effectiveTo: null }
  expect(supplierProductPatchSchema.parse(patch)).toStrictEqual(patch)
  expect(supplierProductPatchSchema.safeParse({ extra: 1 }).success).toBe(false)
  const base = { code: 'AA', name: '产品', serviceType: '服务', businessType: 'tour', pricingUnit: 'fixed' }
  expect(supplierProductSchema.parse(base)).toStrictEqual({ ...base, adultCostCents: 0, childCostCents: 0, fixedCostCents: 0, settlementMethod: 'offline_bank_transfer', assetIds: [], status: 'active' })
})

test('网址与原校验结果和原文一致，邮箱保持常用输入约束', () => {
  for (const url of [' https://example.org/a ', 'https://例子.测试/a', 'ftp://example.org', '相对路径', '/a', '', 'http://', null, 1]) {
    const old = v3.string().url().safeParse(url)
    const document = previousRichContentSchema.safeParse({ schema: 'daodaorv.rich-content', version: 1, nodes: [], assets: [{ assetId: 'a', url, version: '1', hash: 'x' }] })
    expect(originalUrlSchema.safeParse(url).success).toBe(old.success)
    expect(document.success).toBe(old.success)
    if (document.success) expect(document.data.assets[0].url).toBe(url)
  }
  for (const email of ['a@example.org', 'a+b@example.org', 'a@', 'a b@example.org']) {
    expect(z.string().email().safeParse(email).success).toBe(v3.string().email().safeParse(email).success)
  }
})

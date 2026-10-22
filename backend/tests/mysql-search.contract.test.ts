import { describe, expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { listValueFees } from '../src/services/value-fee-service.js'
import { insensitiveWhere } from '../src/lib/mysql-search.js'

describe('MySQL 搜索大小写契约', () => {
  it('搜索忽略大小写而唯一标识仍区分大小写，且保留其他筛选条件', async () => {
    const suffix = crypto.randomUUID()
    const code = `Search-${suffix}`
    const first = await prisma.valueFee.create({ data: {
      code, name: 'MixedCase 搜索费用', businessLine: 'rental', feeType: 'other',
      pricingUnit: 'per_order', priceCents: 100, scopeType: 'platform', scope: {}, status: 'active'
    } })
    const second = await prisma.valueFee.create({ data: {
      code: code.toLowerCase(), name: '另一个费用', businessLine: 'tour', feeType: 'other',
      pricingUnit: 'per_order', priceCents: 100, scopeType: 'platform', scope: {}, status: 'active'
    } })
    try {
      const byName = await listValueFees(prisma, { keyword: 'mixedcase', page: 1, pageSize: 20 })
      expect(byName.items.map(item => item.id)).toContain(first.id)
      const byCode = await listValueFees(prisma, { keyword: code.toUpperCase(), businessLine: 'rental', page: 1, pageSize: 20 })
      expect(byCode.items.map(item => item.id)).toEqual([first.id])
      expect(byCode.total).toBe(1)
      expect(await prisma.valueFee.findUnique({ where: { code: second.code } })).toMatchObject({ id: second.id })
      expect(await insensitiveWhere(prisma, 'ValueFee', ['code'], code.toUpperCase(), 'equals')).toEqual({ id: { in: expect.arrayContaining([first.id, second.id]) } })
      expect(await insensitiveWhere(prisma, 'ValueFee', ['name'], "' OR 1=1 --")).toEqual({ id: { in: [] } })
      await expect(insensitiveWhere(prisma, 'ValueFee; DROP TABLE Account', ['name'], 'x')).rejects.toThrow('Invalid search identifier')
    } finally {
      await prisma.valueFee.deleteMany({ where: { id: { in: [first.id, second.id] } } })
    }
  })
})

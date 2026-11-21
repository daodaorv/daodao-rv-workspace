import { describe, expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma.js'

describe('租赁费用最终数据库契约', () => {
  it('隔离编排器迁移后按费用类型索引，并移除旧分类字段', async () => {
    const columns = await prisma.$queryRaw<Array<{ Field: string }>>`SHOW COLUMNS FROM ValueFee`
    const fields = columns.map(column => column.Field)
    expect(fields).toEqual(expect.arrayContaining([
      'feeType', 'quantityUnit', 'maxQuantity', 'maxDays', 'excludeFromCommission'
    ]))
    for (const oldField of ['group', 'participatesInCommission', 'commissionExclusionReason']) {
      expect(fields).not.toContain(oldField)
    }
    const indexes = await prisma.$queryRaw<Array<{ Column_name: string; Seq_in_index: bigint | number }>>`
      SHOW INDEX FROM ValueFee WHERE Key_name = 'ValueFee_businessLine_feeType_status_idx'
    `
    expect(indexes.sort((a, b) => Number(a.Seq_in_index) - Number(b.Seq_in_index)).map(item => item.Column_name))
      .toEqual(['businessLine', 'feeType', 'status'])
  })
})

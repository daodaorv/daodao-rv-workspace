import type { Prisma } from '@prisma/client'
import { expect, it, vi } from 'vitest'
import { applyCommissionRefundAdjustment } from '../src/services/commission-settlement-service.js'

it('托管分润按累计可退基数冲减，一分尾差、重复通知与排除费用保持守恒', async () => {
  const allocation = { id: 'a', status: 'settled', amountCents: 1, basisCents: 3, adjustmentCents: 0, planSnapshot: { rentalTerms: { hostingBasis: 'order_distributable' } }, attributionSnapshot: { rentalSource: { sourceType: 'hosting' } } }
  const rows: Array<{ sourceReference: string; amountCents: number; refundBasisCents: number }> = []
  const tx = {
    $queryRaw: vi.fn(),
    commissionAllocation: {
      findMany: async () => [allocation],
      update: async ({ data }: { data: { status: string; adjustmentCents: { increment: number } } }) => {
        expect(data.status).toBe('settled')
        allocation.adjustmentCents += data.adjustmentCents.increment
      }
    },
    commissionAdjustment: {
      findFirst: async ({ where }: { where: { sourceReference: string } }) => rows.find(x => x.sourceReference === where.sourceReference),
      aggregate: async () => ({ _sum: { amountCents: rows.reduce((sum, x) => sum + x.amountCents, 0), refundBasisCents: rows.reduce((sum, x) => sum + x.refundBasisCents, 0) } }),
      create: async ({ data }: { data: typeof rows[number] }) => { rows.push(data) }
    }
  } as unknown as Prisma.TransactionClient
  for (const [reference, base] of [['excluded', 0], ['first', 1], ['first', 1], ['second', 2]] as const) {
    await applyCommissionRefundAdjustment(tx, 'order', reference, 2, 'actor', base)
  }
  expect(rows.map(row => [row.sourceReference, row.amountCents])).toEqual([['first', 0], ['second', 1]])
  expect(allocation.adjustmentCents).toBe(1)
})

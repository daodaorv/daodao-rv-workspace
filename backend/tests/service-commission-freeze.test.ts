import { expect, it, vi } from 'vitest'
import type { Prisma } from '@prisma/client'
import { settleServiceWorkOrderCommission } from '../src/services/commission-settlement-service.js'
import { resolveActiveCommissionPlan } from '../src/services/commission-plan-service.js'

it('匹配方案不能清除收费项显式的不参与分润标记', async () => {
  const tx = {
    commissionPlan: { findMany: vi.fn().mockResolvedValue([{id:'plan',version:1,scopes:[],participants:[],excludedFeeTypes:[]}]) },
    commissionFeeRule: { findMany: vi.fn().mockResolvedValue([{feeType:'cleaning',excludeFromCommission:false}]) }
  } as unknown as Prisma.TransactionClient
  const result = await resolveActiveCommissionPlan(tx, 'service', [
    { id:'excluded',feeType:'cleaning',name:'整备费',amountCents:500,excludeFromCommission:true },
    { id:'default',feeType:'service',name:'服务费',amountCents:1000 }
  ], 'service', 'work')
  expect(result?.feeSnapshot).toEqual([
    { id:'excluded',feeType:'cleaning',name:'整备费',amountCents:500,excludeFromCommission:true },
    { id:'default',feeType:'service',name:'服务费',amountCents:1000,excludeFromCommission:false }
  ])
})

it('发布时无方案的工单不读取后来配置的方案', async () => {
  const findMany = vi.fn()
  const tx = { commissionPlan: { findMany } } as unknown as Prisma.TransactionClient
  const result = await settleServiceWorkOrderCommission(tx, {
    id: 'work', workOrderNo: 'work', platformFeeCents: 1000, sourceId: null, requirementSnapshot: {},
    commissionSnapshot: { version: 1, plan: null, sourcePartners: [] }
  }, new Date())
  expect(result).toEqual({ created: false, reason: 'commission_plan_missing' })
  expect(findMany).not.toHaveBeenCalled()
})

it('验收使用冻结来源比例与排除项目，忽略当前来源关系', async () => {
  const upsert = vi.fn().mockResolvedValue({})
  const tx = { commissionAllocation: { upsert } } as unknown as Prisma.TransactionClient
  await settleServiceWorkOrderCommission(tx, {
    id: 'work', workOrderNo: 'work', platformFeeCents: 1000, sourceId: null, requirementSnapshot: {},
    feeSnapshot: [
      { id: 'service', feeType: 'platform_service_fee', name: '服务费', amountCents: 1000 },
      { id: 'excluded', feeType: 'cleaning', name: '额外清洁费', amountCents: 500, excludeFromCommission: true }
    ],
    commissionSnapshot: { version: 1, plan: { id: 'original', version: 1, participants: [{ partyId: 'platform', role: 'platform', basisPoints: 10000 }], sourceShareOutsideOperation: true, snapshot: {} }, sourcePartners: [{partnerId:'original-source',basisPoints:1000}] }
  }, new Date(), [{partnerId:'replacement-source',basisPoints:9000}])
  const rows = upsert.mock.calls.map(([args]) => args.create)
  expect(rows.map(row => [row.partyId,row.amountCents])).toEqual([['platform',1000],['original-source',100]])
  expect(rows.every(row => row.planId === 'original' && row.basisCents === 1000)).toBe(true)
})

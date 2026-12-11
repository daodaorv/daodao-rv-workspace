import { expect, it } from 'vitest'
import { priceExternalHandoffLines } from '../src/services/handoff-line-settlement.js'

const line = { id: 'check', externalCents: 10000, storeCents: 5000 }

it.each([
  [10000,10000,5000,5000], [8000,8000,5000,3000],
  [3000,3000,3000,0], [0,0,0,0]
])('整单折扣 %i 基点优先支付门店', (rate,payerCents,storeCents,platformCents) => {
  expect(priceExternalHandoffLines([line], rate)).toEqual([{id:line.id,payerCents,storeCents,platformCents}])
})
it('获批折扣替代名单折扣', () => {
  expect(priceExternalHandoffLines([{...line,approvedDiscountBps:5000}],8000)[0].payerCents).toBe(5000)
})
it('同余数时按稳定明细编号分配尾差，顺序变化不改变金额', () => {
  const lines = ['b','a'].map(id=>({id,externalCents:1,storeCents:1}))
  const priced = priceExternalHandoffLines(lines,5000)
  expect(priced.map(row=>row.payerCents)).toEqual([0,1])
  expect(priceExternalHandoffLines(lines.reverse(),5000)).toEqual(priced.reverse())
})

it('跨店混合特批和名单折扣：尾差不跨行挤占门店应结', () => {
  const priced = priceExternalHandoffLines([
    {id:'store-a',externalCents:101,storeCents:90},
    {id:'store-b',externalCents:101,storeCents:30,approvedDiscountBps:5000},
    {id:'waived',externalCents:100,storeCents:100,approvedDiscountBps:0},
  ],8000)
  expect(priced).toEqual([
    {id:'store-a',payerCents:81,storeCents:81,platformCents:0},
    {id:'store-b',payerCents:50,storeCents:30,platformCents:20},
    {id:'waived',payerCents:0,storeCents:0,platformCents:0},
  ])
  expect(priced.reduce((sum,row)=>sum+row.payerCents,0)).toBe(131)
})

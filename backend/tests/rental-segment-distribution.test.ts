import { describe, expect, it } from 'vitest'
import { calculateSegmentedRentalDistribution, type RentalSupplySegment } from '../src/services/rental-segment-distribution.js'

const store = { id: 's', name: '门店', storeType: 'direct', ownerPartnerId: null }
const day = 86400000
const at = (hours: number) => new Date(Date.UTC(2026, 11, 9, 20) + hours * day / 24).toISOString()
function segment(partyId: string, from: number, to: number, basisPoints: number): RentalSupplySegment {
  return { vehicleId: partyId, partyId, startedAt: at(from), endedAt: at(to), role: 'hosting_owner', sourceType: 'hosting', basisPoints }
}
function calculate(segments: RentalSupplySegment[], amountCents = 100000) {
  return calculateSegmentedRentalDistribution({ fees: [{ id: 'rent', feeType: 'rental_fee', name: '租金', amountCents }], pickup: store, dropoff: store, serviceRules: { directBps: 1000 }, promotion: { role: 'user', partyId: 'u', basisPoints: 500 } }, segments)
}
const first = segment('a', 0, 12, 7000)
const second = segment('b', 12, 24, 6000)
describe('按真实履约段结算', () => {
  it('同价等时长两个合同，门店与推广各取一次整单比例', () => {
    const result = calculate([first, second])
    expect(Object.fromEntries(result.allocations.map(row => [row.partyId, row.amountCents]))).toEqual({ platform: 20000, a: 35000, b: 30000, s: 10000, u: 5000 })
  })
  it('改用直营车后只为原车生成供车应付', () => {
    const result = calculate([first, { ...second, sourceType: 'self_operated', partyId: null, role: null, basisPoints: 0 }])
    expect(result.sourceCents).toBe(35000)
    expect(result.platformRemainderCents).toBe(50000)
  })
  it('改用合作车后按该段的点位或保底协议结算', () => {
    const partner = { ...second, sourceType: 'partner', role: 'vehicle_source' as const, basisPoints: 7500 }
    expect(calculate([first, partner]).segments[1].amountCents).toBe(37500)
    expect(calculate([first, { ...partner, role: 'vehicle_source_floor', basisPoints: undefined, dailyCents: 19900 }]).segments[1].amountCents).toBe(19900)
  })
  it('合作商取得该段全部金额且整单余额充足时正常分账', () => {
    const direct = { ...first, sourceType: 'self_operated', role: null, partyId: null, basisPoints: 0 }
    const partner = { ...second, sourceType: 'partner', role: 'vehicle_source' as const, basisPoints: 10000 }
    expect(calculate([direct, partner]).platformRemainderCents).toBe(35000)
  })
  it('按两辆合作车实际半日用时分摊其日底价，门店和推广按整单计提', () => {
    const segments = [first, second].map((s, i) => ({ ...s, sourceType: 'partner', role: 'vehicle_source_floor' as const, costRecordId: 'cost-' + i, basisPoints: undefined, dailyCents: i ? 40000 : 30000 }))
    const result = calculate(segments)
    expect(result.segments.map(row => row.amountCents)).toEqual([15000, 20000])
    expect(result.platformRemainderCents).toBe(50000)
    expect(() => calculate(segments, 30000)).toThrow('超过可分配金额')
  })
  it('多次跨日换回原车时汇总同一车主且分段基数及应付按分守恒', () => {
    const result = calculate([first, second, segment('a', 24, 49, 7000)], 100003)
    expect(result.segments.reduce((n, row) => n + row.basisCents, 0)).toBe(100003)
    expect(result.allocations.reduce((n, row) => n + row.amountCents, 0)).toBe(100003)
    expect(result.allocations.filter(row => row.partyId === 'a')).toHaveLength(1)
    expect(result.allocations.find(row => row.partyId === 'a')?.amountCents).toBe(result.segments[0].amountCents + result.segments[2].amountCents)
  })
  it('履约时间断档时保留待核对状态', () => {
    expect(() => calculate([first, { ...second, startedAt: at(13) }])).toThrow('不连续')
  })
})

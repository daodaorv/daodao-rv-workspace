import { describe, expect, it } from 'vitest'
import { allocateRevenueCents, cooperationParkingDateDetails, quoteCooperationParking, quoteHandoverPair, type CooperationPricingRule } from '../src/services/cooperation-pricing.js'

const rule: CooperationPricingRule = { version: 'test-v2', approved: true, handoverPairCents: 37500, parkingDayCents: 1000, longStayRule: 'calendar_boundary_eight_hours' }
const start = '2026-09-01T18:00:00+08:00'
function parking(hours: number, override = rule) {
  return quoteCooperationParking({ enteredAt: start, exitedAt: new Date(Date.parse(start) + hours * 3600000).toISOString(), rule: override })
}

describe('合作计费规则边界', () => {
  it('逐自然日给出首尾减免明细且与总额一致', () => {
    const quote = quoteCooperationParking({ enteredAt: '2026-09-01T16:00:00+08:00', exitedAt: '2026-09-15T08:00:00+08:00', rule })
    expect(quote.dateDetails).toHaveLength(15)
    expect(quote.dateDetails?.[0]).toEqual({ date: '2026-09-01', occupiedMilliseconds: 8 * 3600000, chargedDays: 0, reason: 'within_eight_hours' })
    expect(quote.dateDetails?.at(-1)).toEqual({ date: '2026-09-15', occupiedMilliseconds: 8 * 3600000, chargedDays: 0, reason: 'within_eight_hours' })
    expect(quote.dateDetails?.reduce((sum, day) => sum + day.chargedDays, 0)).toBe(quote.days)
    expect(quote.amountCents).toBe(13000)
  })
  it('跨日短停仅计一次、零点离场不产生零时长收费行', () => {
    const details = cooperationParkingDateDetails('2026-09-01T20:00:00+08:00', '2026-09-02T08:00:00+08:00')
    expect(details.map(day => day.chargedDays)).toEqual([1, 0])
    expect(details.every(day => day.reason === 'short_stay')).toBe(true)
    expect(cooperationParkingDateDetails('2026-09-01T00:00:00+08:00', '2026-09-02T00:00:00+08:00')).toHaveLength(1)
    expect(() => cooperationParkingDateDetails('1900-01-01T00:00:00Z', '2200-01-01T00:00:00Z')).toThrow('100年')
  })
  it.each([[0, 0], [8, 0], [8 + 1 / 3600, 1000], [16, 1000], [23.999, 1000]])('%s小时应收%s分', (hours, amount) => {
    expect(parking(hours).amountCents).toBe(amount)
  })
  it('未离场不生成最终金额和天数', () => {
    expect(quoteCooperationParking({ enteredAt: start, exitedAt: null, rule })).toMatchObject({ status: 'accruing', days: null, amountCents: null })
  })
  it('未冻结长停口径时拒绝出账', () => {
    expect(() => parking(24, { ...rule, longStayRule: null })).toThrow('首尾日规则尚未批准')
  })
  it('40小时按首日6小时免费、中间一天和末日10小时收费', () => {
    expect(parking(40).amountCents).toBe(2000)
  })
  it('零点离场不多算一个自然日且与服务器时区无关', () => {
    expect(parking(30).days).toBe(1)
  })
  it.each([
    ['2026-09-01T15:00:00+08:00', '2026-09-15T09:00:00+08:00', 15],
    ['2026-09-01T16:00:00+08:00', '2026-09-15T08:00:00+08:00', 13],
    ['2026-09-01T15:59:59+08:00', '2026-09-15T08:00:01+08:00', 15],
    ['2026-09-01T18:00:00+08:00', '2026-09-15T09:00:00+08:00', 14],
    ['2026-09-30T15:00:00+08:00', '2026-10-02T08:00:00+08:00', 2],
    ['2026-09-01T00:00:00+08:00', '2026-09-02T00:00:00+08:00', 1],
    ['2026-09-01T18:00:00+08:00', '2026-09-02T06:00:00+08:00', 1]
  ])('自然日区间%s至%s计%s天', (enteredAt, exitedAt, days) => {
    expect(quoteCooperationParking({ enteredAt, exitedAt, rule }).days).toBe(days)
    expect(quoteCooperationParking({ enteredAt: new Date(enteredAt).toISOString(), exitedAt: new Date(exitedAt).toISOString(), rule }).days).toBe(days)
  })
  it('拒绝时间倒置、无时区、未批准规则和非整数金额', () => {
    expect(() => parking(-1)).toThrow('早于')
    expect(() => quoteCooperationParking({ enteredAt: '2026-09-01 18:00:00', exitedAt: null, rule })).toThrow('时区')
    expect(() => parking(9, { ...rule, approved: false })).toThrow('尚未批准')
    expect(() => parking(9, { ...rule, parkingDayCents: 1.1 })).toThrow('整数分')
  })
  it('一组取还375元，单边完成不生成整组应收', () => {
    expect(quoteHandoverPair({ pickupCompleted: true, returnCompleted: false, rule }).amountCents).toBeNull()
    expect(quoteHandoverPair({ pickupCompleted: true, returnCompleted: true, rule }).amountCents).toBe(37500)
  })
})

describe('多方分润精确到分', () => {
  const parties = [{ partyId: 'a', basisPoints: 3333 }, { partyId: 'b', basisPoints: 3333 }, { partyId: 'c', basisPoints: 3334 }]
  it('尾差守恒且不依赖输入顺序', () => {
    const result = allocateRevenueCents(100, parties)
    expect(result).toEqual(allocateRevenueCents(100, [...parties].reverse()))
    expect(result.reduce((sum, item) => sum + item.amountCents, 0)).toBe(100)
    expect(result.find(item => item.partyId === 'c')?.amountCents).toBe(34)
  })
  it('零元和安全整数上界仍守恒', () => {
    for (const total of [0, 1, 99999, Number.MAX_SAFE_INTEGER]) {
      expect(allocateRevenueCents(total, parties).reduce((sum, p) => sum + p.amountCents, 0)).toBe(total)
    }
  })
  it('不接受重复主体、超额比例或负金额', () => {
    expect(() => allocateRevenueCents(100, [{ partyId: 'a', basisPoints: 5000 }, { partyId: 'a', basisPoints: 5000 }])).toThrow('重复')
    expect(() => allocateRevenueCents(100, [{ partyId: 'a', basisPoints: 9999 }])).toThrow('100%')
    expect(() => allocateRevenueCents(-1, parties)).toThrow('非负')
  })
})

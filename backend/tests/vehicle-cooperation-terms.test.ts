import { describe, expect, it } from 'vitest'
import { vehicleCooperationTermsSchema } from '../src/services/vehicle-cooperation-terms.js'

const period = { startsAt: '2026-12-02', endsAt: '2026-12-31' }

describe('车辆合作方式', () => {
  it('对单独的分润点和底价按各自单位校验', () => {
    expect(vehicleCooperationTermsSchema.parse({ mode: 'points', platformBasisPoints: 4100, ...period }).mode).toBe('points')
    expect(vehicleCooperationTermsSchema.parse({ mode: 'floor', dailyCents: 29800, ...period }).mode).toBe('floor')
  })

  it('拒绝同时提交两种方式、缺少金额或结束日期倒置', () => {
    expect(vehicleCooperationTermsSchema.safeParse({ mode: 'points', platformBasisPoints: 4100, dailyCents: 29800, ...period }).success).toBe(false)
    expect(vehicleCooperationTermsSchema.safeParse({ mode: 'floor', ...period }).success).toBe(false)
    expect(vehicleCooperationTermsSchema.safeParse({ mode: 'floor', dailyCents: 29800, ...period, endsAt: '2026-12-01' }).success).toBe(false)
  })
})

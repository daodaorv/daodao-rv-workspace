import { describe, expect, it } from 'vitest'
import { evaluateRentalSchedule } from '../src/services/rental-inventory.js'

const at = (hour: number) => new Date(Date.UTC(2032, 4, 1, hour))
const route = (start: number, end: number, pickupStoreId: string, returnStoreId: string) => ({
  pickupTime: at(start), returnTime: at(end), pickupStoreId, returnStoreId
})
const candidate = { ...route(10, 14, 'B', 'C'), vehicleId: 'car', now: at(0) }
const previous = { ...route(2, 8, 'A', 'B'), id: 'first', status: 'ready' }
const next = { ...route(16, 18, 'C', 'D'), id: 'last', status: 'paid' }

describe('同车取还门店和整备衔接', () => {
  it('前后订单均衔接且各预留足够整备时间时允许插单', () => {
    expect(evaluateRentalSchedule(candidate, 'A', [next, previous], 120).available).toBe(true)
  })
  it('前车还到异地且无可信调拨记录时拒绝同店再发', () => {
    expect(evaluateRentalSchedule({ ...candidate, pickupStoreId: 'A' }, 'A', [previous], 60).reason).toBe('pickup_location')
  })
  it('先订后段再插入前段仍要保证后段门店可达', () => {
    expect(evaluateRentalSchedule(candidate, 'B', [{ ...next, pickupStoreId: 'B' }], 60)).toMatchObject({ reason: 'next_location', conflictOrderId: 'last' })
  })
  it('取消前段后重新以实际位置判断，不能假定车辆已在目的店', () => {
    expect(evaluateRentalSchedule(candidate, 'A', [], 60).reason).toBe('pickup_location')
  })
  it('首单不受未配置整备时长影响，连续订单缺时长时拒绝', () => {
    expect(evaluateRentalSchedule(candidate, 'B', [], null).available).toBe(true)
    expect(evaluateRentalSchedule(candidate, 'B', [next], null).reason).toBe('turnaround_missing')
  })
  it('续租压缩后续整备时间同样冲突，紧邻边界不能默认为零', () => {
    expect(evaluateRentalSchedule({ ...candidate, returnTime: at(16) }, 'B', [next], 5).reason).toBe('next_turnaround')
    expect(evaluateRentalSchedule(candidate, 'A', [previous], 121).reason).toBe('turnaround')
  })
  it('普通逾期、错还待调拨与重叠订单全部占用', () => {
    for (const status of ['in_use', 'suspended']) {
      expect(evaluateRentalSchedule(candidate, 'A', [{ ...previous, status, returnTime: at(-1) }], 60).available).toBe(false)
    }
    expect(evaluateRentalSchedule(candidate, 'B', [{ ...next, pickupTime: at(13) }], 60).reason).toBe('occupied')
  })
})

import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  normalizeNextStaticParkingApplications,
  normalizeNextStaticParkingPlans,
  buildNextStaticParkingRenewalInput
} from '../../utils/static-parking-next-adapter.ts'

describe('静态停放新后端读取适配', () => {
  test('将新后端套餐映射为小程序套餐字段', () => {
    assert.deepEqual(normalizeNextStaticParkingPlans([{ id: 1, name: '月卡', months: 1, packageFee: 1200 }]), [{
      id: '1', name: '月卡', parkingType: 'static', vehicleType: 'all', months: 1,
      packageFee: 1200, benefits: []
    }])
  })

  test('将本人申请列表映射为带分页信息的小程序响应', () => {
    assert.deepEqual(normalizeNextStaticParkingApplications([{ id: 2, packageId: 1, packageName: '月卡', months: 1, amountSnapshot: 1200, status: 'active' }]), {
      applications: [{
        id: '2', plan: { id: '1', name: '月卡', parkingType: 'static', vehicleType: 'all', months: 1, packageFee: 1200, benefits: [] },
        months: 1, totalFee: 1200, status: 'active', paymentStatus: 'unpaid', licensePlate: null, store: null, vehicle: null, endAt: null
      }],
      pagination: { current: 1, pageSize: 20, total: 1, pages: 1 }
    })
  })

  test('根据当前到期日构造新后端续费报价参数', () => {
    assert.deepEqual(buildNextStaticParkingRenewalInput('2026-01-31', 1, 1200), {
      endDate: '2026-02-28', amountSnapshot: 1200
    })
    assert.equal(buildNextStaticParkingRenewalInput(null, 1, 1200), null)
  })
})

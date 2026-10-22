import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { buildNextHostingStructuredApplicationPayload, normalizeNextHostingApplication, normalizeNextHostingVehicle } from '../../utils/hosting-next-adapter.ts'

describe('托管结构化新后端适配', () => {
  test('归一化结构化托管申请详情', () => {
    assert.deepEqual(normalizeNextHostingApplication({ id: 8, applicationType: 'old_car', ownerName: '车主', ownerPhone: '13800000000', status: 'submitted' }), {
      id: '8', applicationNo: '', source: 'old_car', ownerName: '车主', phone: '13800000000', cityId: '', storeId: '', status: 'submitted', description: '', licenseAssetId: '', photoAssetIds: []
    })
  })

  test('保留结构化媒体引用并构造新后端请求', () => {
    const payload = buildNextHostingStructuredApplicationPayload({ applicationType: 'old_car', ownerName: '车主', phone: '13800000000', cityId: '1', storeId: '2', licenseAssetId: '3', photoAssetIds: ['4', '5'] })
    assert.deepEqual(payload, { applicationType: 'old_car', ownerName: '车主', phone: '13800000000', cityId: 1, storeId: 2, licenseAssetId: 3, photoAssetIdsJson: '[4,5]' })
  })

  test('归一化托管车辆运营状态', () => {
    assert.deepEqual(normalizeNextHostingVehicle({ vehicleId: 9, vehicleName: '房车A', operationStatus: 'available' }), { id: '9', name: '房车A', operationStatus: 'available', bindingStatus: '' })
  })
})

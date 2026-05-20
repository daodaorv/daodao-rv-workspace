import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildHostingWithdrawPayload,
  buildSelfUseApplicationPayload,
  buildOldCarApplicationPayload,
  buildModelBookingPayload,
  buildNewCarApplicationPayload,
  normalizeHostingIncomeDetailPayload,
  normalizeHostingIncomeSummary,
  normalizeHostingModelDetail,
  normalizeHostingModelSummary,
  normalizeHostingVehicleDetail,
  normalizeHostingVehicleSummary,
  validateHostingWithdrawForm,
  validateSelfUseApplicationForm,
  validateOldCarApplicationForm,
  validateHostingPhone
} from '../../utils/hosting.ts'

test('buildNewCarApplicationPayload trims fields and keeps optional backend contract fields', () => {
  assert.deepEqual(
    buildNewCarApplicationPayload({
      modelId: ' hosting-model-1 ',
      name: '  王小明 ',
      phone: ' 13800000000 ',
      city: ' 杭州 ',
      purchaseMethod: 'loan',
      budget: 28.5,
      remark: ' 周末方便沟通 '
    }),
    {
      modelId: 'hosting-model-1',
      name: '王小明',
      phone: '13800000000',
      city: '杭州',
      purchaseMethod: 'loan',
      budget: 28.5,
      remark: '周末方便沟通'
    }
  )
})

test('buildModelBookingPayload keeps optional city and remark', () => {
  assert.deepEqual(
    buildModelBookingPayload({
      modelId: 'hosting-model-2',
      name: '李四',
      phone: '13800000001',
      city: '杭州',
      remark: '周末方便沟通'
    }),
    {
      modelId: 'hosting-model-2',
      name: '李四',
      phone: '13800000001',
      city: '杭州',
      remark: '周末方便沟通'
    }
  )
})

test('buildOldCarApplicationPayload trims fields and keeps only backend MVP anchors', () => {
  assert.deepEqual(
    buildOldCarApplicationPayload({
      licenseImage: ' https://example.com/license.jpg ',
      photos: [' https://example.com/1.jpg ', '', 'https://example.com/2.jpg '],
      ownerName: ' Alice ',
      phone: ' 13800000000 ',
      cityId: ' 330100 ',
      storeId: ' store_hz_001 ',
      ignoredField: 'should not leak'
    }),
    {
      licenseImage: 'https://example.com/license.jpg',
      photos: ['https://example.com/1.jpg', 'https://example.com/2.jpg'],
      ownerName: 'Alice',
      phone: '13800000000',
      cityId: '330100',
      storeId: 'store_hz_001'
    }
  )
})

test('validateOldCarApplicationForm returns the first blocking MVP validation message', () => {
  assert.equal(
    validateOldCarApplicationForm({
      licenseImage: '',
      photos: ['https://example.com/1.jpg', 'https://example.com/2.jpg'],
      ownerName: 'Alice',
      phone: '13800000000',
      cityId: '330100',
      storeId: 'store_hz_001'
    }),
    '\u8bf7\u4e0a\u4f20\u884c\u9a76\u8bc1'
  )

  assert.equal(
    validateOldCarApplicationForm({
      licenseImage: 'https://example.com/license.jpg',
      photos: ['https://example.com/1.jpg'],
      ownerName: 'Alice',
      phone: '13800000000',
      cityId: '330100',
      storeId: 'store_hz_001'
    }),
    '\u8bf7\u81f3\u5c11\u4e0a\u4f202\u5f20\u8f66\u51b5\u7167\u7247'
  )

  assert.equal(
    validateOldCarApplicationForm({
      licenseImage: 'https://example.com/license.jpg',
      photos: ['https://example.com/1.jpg', 'https://example.com/2.jpg'],
      ownerName: 'Alice',
      phone: '123456',
      cityId: '330100',
      storeId: 'store_hz_001'
    }),
    '\u8bf7\u8f93\u5165\u6b63\u786e\u7684\u624b\u673a\u53f7\u7801'
  )

  assert.equal(
    validateOldCarApplicationForm({
      licenseImage: 'https://example.com/license.jpg',
      photos: ['https://example.com/1.jpg', 'https://example.com/2.jpg'],
      ownerName: 'Alice',
      phone: '13800000000',
      cityId: '330100',
      storeId: 'store_hz_001'
    }),
    null
  )
})

test('validateHostingPhone accepts mainland mobile numbers only', () => {
  assert.equal(validateHostingPhone('13800000000'), true)
  assert.equal(validateHostingPhone(' 13800000000 '), true)
  assert.equal(validateHostingPhone('123456'), false)
  assert.equal(validateHostingPhone(''), false)
})

test('normalizeHostingModelSummary falls back to image arrays and safe defaults', () => {
  assert.deepEqual(
    normalizeHostingModelSummary({
      id: 'hosting-model-3',
      name: '大通旅行家',
      brand: '上汽大通',
      images: ['https://assets.daodao.test/model.jpg'],
      price: 32.8,
      seats: 4,
      beds: 2,
      transmission: '自动挡',
      length: 5940,
      features: null
    }),
    {
      id: 'hosting-model-3',
      name: '大通旅行家',
      brand: '上汽大通',
      image: 'https://assets.daodao.test/model.jpg',
      price: 32.8,
      seats: 4,
      beds: 2,
      transmission: '自动挡',
      length: 5940,
      features: []
    }
  )
})

test('hosting image normalizers rewrite placeholder urls to local vehicle fallbacks', () => {
  assert.equal(
    normalizeHostingModelSummary({
      id: 'hosting-model-placeholder',
      images: ['https://example.com/hosting/model-v90-cover.jpg']
    }).image,
    '/static/default-vehicle.png'
  )

  assert.equal(
    normalizeHostingVehicleSummary({
      id: 'hosting-binding-placeholder',
      images: ['https://example.com/vehicle/2-cover.jpg']
    }).thumbnail,
    '/static/default-vehicle.png'
  )

  assert.equal(
    normalizeHostingVehicleDetail({
      id: 'hosting-vehicle-placeholder',
      images: ['https://example.com/vehicle/2-gallery.jpg']
    }).image,
    '/static/default-vehicle.png'
  )
})

test('normalizeHostingModelDetail keeps backend structure and fills missing nested fields', () => {
  assert.deepEqual(
    normalizeHostingModelDetail({
      id: 'hosting-model-4',
      name: '览众自由炮',
      brand: '览众',
      image: 'https://assets.daodao.test/detail.jpg',
      price: 35.6,
      description: '支持托管',
      specs: {
        seats: 4,
        transmission: '自动挡'
      },
      hostingInfo: {
        minMonthlyIncome: 3500
      },
      detailedFeatures: ['生活区']
    }),
    {
      id: 'hosting-model-4',
      name: '览众自由炮',
      brand: '览众',
      image: 'https://assets.daodao.test/detail.jpg',
      images: ['https://assets.daodao.test/detail.jpg'],
      price: 35.6,
      description: '支持托管',
      specs: {
        seats: 4,
        beds: 0,
        transmission: '自动挡',
        length: 0,
        width: 0,
        height: 0,
        weight: 0,
        fuelType: '',
        displacement: ''
      },
      hostingInfo: {
        minMonthlyIncome: 3500,
        profitShare: 0,
        estimatedYearlyIncome: 0,
        subsidyPolicy: '',
        insurance: ''
      },
      detailedFeatures: ['生活区']
    }
  )
})

test('buildSelfUseApplicationPayload maps page form state to the backend self-use contract', () => {
  assert.deepEqual(
    buildSelfUseApplicationPayload({
      vehicleId: ' vehicle-001 ',
      pickupStoreId: ' store_hz_001 ',
      returnStoreId: ' store_sh_002 ',
      pickupDate: '2026-05-01',
      pickupTime: '09:30',
      returnDate: '2026-05-03',
      returnTime: '18:45',
      insurancePlan: 'standard',
      differentLocation: true,
      fees: {
        serviceFee: 300,
        insuranceFee: 450,
        returnFee: 200
      },
      ignoredField: 'should not leak'
    }),
    {
      vehicleId: 'vehicle-001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_sh_002',
      pickupTime: '2026-05-01T09:30:00+08:00',
      returnTime: '2026-05-03T18:45:00+08:00',
      insurancePlan: 'standard',
      differentLocation: true,
      serviceFee: 300,
      insuranceFee: 450,
      crossCityFee: 200,
      totalFee: 950
    }
  )
})

test('validateSelfUseApplicationForm blocks invalid self-use windows and missing different-location return stores', () => {
  assert.equal(
    validateSelfUseApplicationForm({
      vehicleId: 'vehicle-001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupDate: '2026-05-03',
      pickupTime: '10:00',
      returnDate: '2026-05-03',
      returnTime: '10:00',
      insurancePlan: 'basic',
      differentLocation: false,
      fees: {
        serviceFee: 300,
        insuranceFee: 100,
        returnFee: 0
      }
    }),
    '\u8fd8\u8f66\u65f6\u95f4\u5fc5\u987b\u665a\u4e8e\u53d6\u8f66\u65f6\u95f4'
  )

  assert.equal(
    validateSelfUseApplicationForm({
      vehicleId: 'vehicle-001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: '',
      pickupDate: '2026-05-03',
      pickupTime: '10:00',
      returnDate: '2026-05-04',
      returnTime: '10:00',
      insurancePlan: 'basic',
      differentLocation: true,
      fees: {
        serviceFee: 300,
        insuranceFee: 100,
        returnFee: 0
      }
    }),
    '\u8bf7\u9009\u62e9\u8fd8\u8f66\u95e8\u5e97'
  )

  assert.equal(
    validateSelfUseApplicationForm({
      vehicleId: 'vehicle-001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupDate: '2026-05-03',
      pickupTime: '10:00',
      returnDate: '2026-05-04',
      returnTime: '10:00',
      insurancePlan: 'basic',
      differentLocation: false,
      fees: {
        serviceFee: 300,
        insuranceFee: 100,
        returnFee: 0
      }
    }),
    null
  )
})

test('normalizeHostingVehicleSummary returns safe homepage defaults for partial backend data', () => {
  assert.deepEqual(
    normalizeHostingVehicleSummary({
      id: 'binding-001',
      brand: 'Maxus',
      model: 'V90',
      images: ['https://assets.daodao.test/vehicle-summary.jpg'],
      status: 'operating'
    }),
    {
      id: 'binding-001',
      name: 'Maxus V90',
      plateNumber: '',
      thumbnail: 'https://assets.daodao.test/vehicle-summary.jpg',
      status: 'renting',
      statusText: '\u8fd0\u8425\u4e2d',
      todayIncome: 0,
      monthIncome: 0,
      totalIncome: 0,
      location: '',
      defaultStoreId: ''
    }
  )
})

test('normalizeHostingVehicleDetail flattens nested backend fields for the vehicle detail page', () => {
  assert.deepEqual(
    normalizeHostingVehicleDetail({
      id: 'binding-002',
      brand: 'Lance',
      model: 'Freedom',
      plateNumber: '浙A00001',
      images: ['https://assets.daodao.test/vehicle-detail.jpg'],
      status: 'maintenance',
      todayIncome: 128.5,
      monthIncome: 3200,
      totalIncome: 88000,
      location: '杭州西湖门店',
      defaultStoreId: 'store_hz_001',
      insurance: {
        expiryDate: '2026-12-31',
        status: 'valid'
      },
      maintenance: {
        nextDate: '2026-06-01'
      },
      blockedRanges: [{ start: '2026-05-10', end: '2026-05-12' }]
    }),
    {
      id: 'binding-002',
      name: 'Lance Freedom',
      plate: '浙A00001',
      image: 'https://assets.daodao.test/vehicle-detail.jpg',
      status: 'maintenance',
      statusText: '\u7ef4\u62a4\u4e2d',
      todayIncome: 128.5,
      monthIncome: 3200,
      totalIncome: 88000,
      location: '杭州西湖门店',
      insurance: '2026-12-31',
      nextMaintenance: '2026-06-01',
      blockedRanges: [{ start: '2026-05-10', end: '2026-05-12' }],
      defaultStoreId: 'store_hz_001'
    }
  )
})

test('normalizeHostingIncomeSummary maps backend income fields to homepage-safe values', () => {
  assert.deepEqual(
    normalizeHostingIncomeSummary({
      totalIncome: 125800.5,
      todayIncome: 350,
      monthIncome: 8500,
      availableBalance: 5200
    }),
    {
      totalIncome: 125800.5,
      todayPending: 350,
      monthEstimate: 8500,
      availableBalance: 5200,
      frozenBalance: 0
    }
  )
})

test('normalizeHostingIncomeDetailPayload keeps summary, income records, withdraw records, and pagination stable for the income page', () => {
  assert.deepEqual(
    normalizeHostingIncomeDetailPayload({
      summary: {
        totalIncome: 2000,
        todayPending: 1200,
        monthEstimate: 2000,
        availableBalance: 4900,
        frozenBalance: 100
      },
      incomeRecords: [
        {
          id: 'income_001',
          vehicleId: 'vehicle_001',
          vehicleName: 'Maxus V90',
          orderNo: 'DD202604220001',
          orderAmount: 1600,
          amount: 1200,
          period: '2026-04-22 至 2026-04-23',
          settleDate: '2026-04-24',
          status: 'pending',
          statusText: '待结算'
        }
      ],
      withdrawRecords: [
        {
          id: 'withdraw_001',
          withdrawalNo: 'WD202604220001',
          amount: 100,
          status: 'pending',
          statusText: '审核中',
          accountType: 'wechat',
          createdAt: '2026-04-22T10:00:00.000Z'
        }
      ],
      pagination: {
        current: 1,
        pageSize: 20,
        total: 1,
        pages: 1
      }
    }),
    {
      summary: {
        totalIncome: 2000,
        todayPending: 1200,
        monthEstimate: 2000,
        availableBalance: 4900,
        frozenBalance: 100
      },
      incomeRecords: [
        {
          id: 'income_001',
          vehicleId: 'vehicle_001',
          vehicleName: 'Maxus V90',
          orderNo: 'DD202604220001',
          orderAmount: 1600,
          amount: 1200,
          period: '2026-04-22 至 2026-04-23',
          settleDate: '2026-04-24',
          status: 'pending',
          statusText: '待结算'
        }
      ],
      withdrawRecords: [
        {
          id: 'withdraw_001',
          withdrawalNo: 'WD202604220001',
          amount: 100,
          status: 'pending',
          statusText: '审核中',
          accountType: 'wechat',
          createdAt: '2026-04-22T10:00:00.000Z'
        }
      ],
      pagination: {
        current: 1,
        pageSize: 20,
        total: 1,
        pages: 1
      }
    }
  )
})

test('buildHostingWithdrawPayload trims account fields and keeps the hosting page contract flat', () => {
  assert.deepEqual(
    buildHostingWithdrawPayload({
      amount: ' 100 ',
      method: 'wechat',
      account: ' wxid-hosting-001 ',
      accountName: ' 张三 '
    }),
    {
      amount: 100,
      method: 'wechat',
      account: 'wxid-hosting-001',
      accountName: '张三'
    }
  )
})

test('validateHostingWithdrawForm blocks invalid amount, balance, and account fields for hosting income withdrawal', () => {
  assert.equal(
    validateHostingWithdrawForm({
      amount: '',
      availableBalance: 500,
      minAmount: 100,
      account: 'wxid_001',
      accountName: '张三'
    }),
    '\u8bf7\u8f93\u5165\u63d0\u73b0\u91d1\u989d'
  )

  assert.equal(
    validateHostingWithdrawForm({
      amount: 99,
      availableBalance: 500,
      minAmount: 100,
      account: 'wxid_001',
      accountName: '张三'
    }),
    '\u5355\u6b21\u6700\u4f4e\u63d0\u73b0100\u5143'
  )

  assert.equal(
    validateHostingWithdrawForm({
      amount: 600,
      availableBalance: 500,
      minAmount: 100,
      account: 'wxid_001',
      accountName: '张三'
    }),
    '\u63d0\u73b0\u91d1\u989d\u4e0d\u80fd\u8d85\u8fc7\u53ef\u63d0\u73b0\u4f59\u989d'
  )

  assert.equal(
    validateHostingWithdrawForm({
      amount: 100,
      availableBalance: 500,
      minAmount: 100,
      account: '',
      accountName: '张三'
    }),
    '\u8bf7\u8f93\u5165\u6536\u6b3e\u8d26\u53f7'
  )

  assert.equal(
    validateHostingWithdrawForm({
      amount: 100,
      availableBalance: 500,
      minAmount: 100,
      account: 'wxid_001',
      accountName: ''
    }),
    '\u8bf7\u8f93\u5165\u6536\u6b3e\u4eba'
  )

  assert.equal(
    validateHostingWithdrawForm({
      amount: 100,
      availableBalance: 500,
      minAmount: 100,
      account: 'wxid_001',
      accountName: '张三'
    }),
    null
  )
})

import { defineConfig } from 'vitest/config'

// 租赁纯规则禁止加载数据库setup或创建/迁移测试库。
export default defineConfig({
  test: {
    include: ['tests/cooperation-handover-snapshot.test.ts', 'tests/cooperation-pricing.test.ts', 'tests/commission-fee-snapshot.test.ts', 'tests/commission-fee-catalog.test.ts', 'tests/commission-calculation.test.ts', 'tests/rental-commission.test.ts', 'tests/rental-segment-distribution.test.ts', 'tests/rental-share-reward.test.ts', 'tests/hosting-cumulative-refund.test.ts', 'tests/rental-incident-correction-allocation.test.ts', 'tests/driver-license-ocr.test.ts', 'tests/vehicle-rental-pricing.test.ts', 'tests/rental-price-rule-validation.test.ts', 'tests/holiday-calendar.test.ts', 'tests/wechat-key-material.test.ts', 'tests/rental-order-rules.test.ts', 'tests/rental-fee-rules.test.ts', 'tests/rental-value-fee-pricing.test.ts', 'tests/driving-route-distance.test.ts', 'tests/value-fee-scope.test.ts', 'tests/admin-value-fees.contract.test.ts', 'tests/customer-value-fee-service.test.ts', 'tests/value-fee-admin-service.test.ts'],
    environment: 'node'
  }
})

import { describe, expect, it } from 'vitest'
import { createValueFee, updateValueFee, disableValueFee, listUnconfiguredRentalFees } from '../src/services/value-fee-admin-service.js'

describe('费用目录共享管理服务', () => {
  it('exports create/update/disable operations for both admin routes', () => {
    expect(createValueFee).toBeTypeOf('function')
    expect(updateValueFee).toBeTypeOf('function')
    expect(disableValueFee).toBeTypeOf('function')
    expect(listUnconfiguredRentalFees).toBeTypeOf('function')
  })
})

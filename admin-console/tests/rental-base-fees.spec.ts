import { describe, expect, it } from 'vitest'
import { buildAdminStoreCreatePlan, buildAdminStoreUpdatePlan, createAdminStoreProfileForm, normalizeAdminStorePayload, createSystemStoreFeeSummaryDisplay } from '@/modules/stores/store-list-page-logic'
import { buildSystemSettingsSavePlan, normalizeSystemSettingsPayload } from '@/modules/system/system-settings-page-logic'
import { normalizeOrderRecord } from '@/modules/orders/order-list-page-logic'

describe('租赁基础费用配置与快照', () => {
  it('门店以元编辑，创建与修改都只传固定分金额', () => {
    const form = createAdminStoreProfileForm(normalizeAdminStorePayload({ rentalServiceFeeCents: 15000, address: '地址' }))
    expect(form.rentalServiceFeeYuan).toBe(150)
    const update = buildAdminStoreUpdatePlan({ activeStoreId: '', storeId: 'store-a', form })
    expect(update).toMatchObject({ status: 'ready', payload: { rentalServiceFeeCents: 15000 } })
    form.rentalServiceFeeYuan = 0
    expect(buildAdminStoreUpdatePlan({ activeStoreId: '', storeId: 'store-a', form })).toMatchObject({ payload: { rentalServiceFeeCents: 0 } })
    expect(buildAdminStoreCreatePlan({ activeStoreId: '', form: { ...form, cityId: 'city-a', name: '门店', address: '地址', phone: '13800138000', businessHours: '09:00-18:00', latitude: 22, longitude: 114, rentalServiceFeeYuan: 150.35 } })).toMatchObject({ status: 'ready', payload: { rentalServiceFeeCents: 15035 } })
  })
  it('系统费用保存异地单价和两类保证金，不保留旧收费结构', () => {
    const setting = normalizeSystemSettingsPayload({ settings: [{ category: 'store_fee', config: { perKmFeeCents: 300, serviceFeeRules: [{ amount: 150 }], crossStoreReturnRules: { baseFee: 100 } } }] }).store_fee
    const config = { perKmFeeCents: 300, vehicleDepositCents: 1000000, violationDepositCents: 500000 }
    expect(setting.config).toEqual(config)
    const save = buildSystemSettingsSavePlan({ savingCategory: '', category: 'store_fee', config: setting.config, reason: '设置异地还车单价' })
    expect(save).toMatchObject({ status: 'ready', payload: { config } })
    expect(createSystemStoreFeeSummaryDisplay(setting.config).crossStoreReturnText).toBe('3元/公里')
  })
  it('后台订单保留独立收费和内部路线计算依据', () => {
    const order = normalizeOrderRecord({ id: 'order-a', storeServiceFee: 150, crossStoreReturnFee: 360, pricingSnapshot: { baseFees: { crossStoreReturn: { distanceKm: 120, perKmFeeCents: 300, amountCents: 36000, excludeFromCommission: true } } } })
    expect(order).toMatchObject({ storeServiceFee: 150, crossStoreReturnFee: 360, pricingSnapshot: { baseFees: { crossStoreReturn: { distanceKm: 120, perKmFeeCents: 300, amountCents: 36000, excludeFromCommission: true } } } })
  })
})

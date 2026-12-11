import { describe, expect, it } from 'vitest'
import { parseBusinessHours, normalizeStoreTags, visibleStoreProfile } from '@/modules/stores/store-form-fields'
import { createAdminStoreProfileForm, normalizeAdminStorePayload, buildAdminStoreCreatePlan, buildAdminStoreUpdatePlan, buildAdminStoreConfigurationUpdatePlan } from '@/modules/stores/store-list-page-logic'

describe('门店表单字段兼容性', () => {
  it('解析标准和旧格式时间，不把无法解析的历史值替换成默认时间', () => {
    expect(parseBusinessHours('9:00 - 18:30')).toEqual(['09:00', '18:30'])
    expect(parseBusinessHours('09:00-18:00')).toEqual(['09:00', '18:00'])
    expect(parseBusinessHours('预约营业')).toBeNull()
    expect(parseBusinessHours('25:00-26:00')).toBeNull()
  })
  it('清理重复及空标签，保留自定义标签', () => {
    expect(normalizeStoreTags('停车位\n 自定义设施 \n停车位\n')).toEqual(['停车位', '自定义设施'])
  })
  it('编辑空标签门店不会自动填入示例设施和服务', () => {
    const form = createAdminStoreProfileForm(normalizeAdminStorePayload({ id: 'store', facilities: [], services: [] }))
    expect(form.facilitiesText).toBe('')
    expect(form.servicesText).toBe('')
  })
})
import { createApp, h, nextTick, ref } from 'vue'
import StoreTagsField from '@/modules/stores/pages/StoreTagsField.vue'
import StoreBusinessHoursField from '@/modules/stores/pages/StoreBusinessHoursField.vue'

it('标签控件支持添加、去重、取消勾选并重新勾选自定义标签', async () => {
  const host = document.createElement('div')
  document.body.append(host)
  const model = ref('历史标签')
  const app = createApp({ render: () => h(StoreTagsField, {
    modelValue: model.value, presets: '停车位', label: '设施',
    'onUpdate:modelValue': (value: string) => { model.value = value }
  }) })
  app.mount(host)
  try {
    const input = host.querySelector<HTMLInputElement>('input[type="text"]')!
    input.value = ' 自定义设施 '
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    host.querySelector<HTMLButtonElement>('button')!.click()
    await nextTick()
    expect(model.value).toBe('历史标签\n自定义设施')
    const checkbox = Array.from(host.querySelectorAll('label')).find(el => el.textContent?.includes('自定义设施'))!
    checkbox.querySelector('input')!.click()
    await nextTick()
    expect(model.value).toBe('历史标签')
    checkbox.querySelector('input')!.click()
    await nextTick()
    expect(model.value).toBe('历史标签\n自定义设施')
  } finally { app.unmount(); host.remove() }
})

it('时间范围控件回显标准时间并保留旧文本', async () => {
  const host = document.createElement('div')
  document.body.append(host)
  const model = ref('09:00-18:30')
  const app = createApp({ render: () => h(StoreBusinessHoursField, { modelValue: model.value }) })
  app.mount(host)
  try {
    await nextTick()
    expect(Array.from(host.querySelectorAll('input')).map(el => el.value)).toEqual(['09:00', '18:30'])
    model.value = '预约营业'
    await nextTick()
    expect(host.textContent).toContain('原营业时间：预约营业')
    expect(model.value).toBe('预约营业')
  } finally { app.unmount(); host.remove() }
})

it('新增和编辑提交不写入已移除的服务范围字段', () => {
  const form = visibleStoreProfile({ cityId: 'city', name: '门店', address: '地址', phone: '123',
    businessHours: '09:00-18:00', latitude: 30, longitude: 120,
    facilitiesText: '停车位\n自定义设施', servicesText: '', serviceAreaRadiusKm: 35, serviceAreaDescription: '历史范围' })
  for (const plan of [buildAdminStoreCreatePlan({ activeStoreId: '', form }),
    buildAdminStoreUpdatePlan({ activeStoreId: '', storeId: 'store', form })]) {
    expect(plan.status).toBe('ready')
    if (plan.status === 'ready') {
      expect(plan.payload).not.toHaveProperty('serviceArea')
      expect(plan.payload.facilities).toEqual(['停车位', '自定义设施'])
      expect(plan.payload.services).toEqual([])
    }
  }
})

it('新增和编辑运营配置使用相同规范化规则', () => {
  const configuration = { mallViewingCapacity: 2, serviceCapabilities: [{ code: 'pickup', name: '取车', enabled: false }],
    notificationReceivers: [], defaultAssignees: [] }
  const create = buildAdminStoreCreatePlan({ activeStoreId: '',
    form: { cityId: 'city', name: '门店', address: '地址', phone: '123', latitude: 30, longitude: 120, businessHours: '09:00-18:00' }, configuration })
  const edit = buildAdminStoreConfigurationUpdatePlan({ activeStoreId: '', storeId: 'store', form: configuration })
  expect(create.status).toBe('ready')
  expect(edit.status).toBe('ready')
  if (create.status === 'ready' && edit.status === 'ready') {
    expect(create.payload.mallViewingCapacity).toBe(2)
    expect(edit.payload.mallViewingCapacity).toBe(2)
    expect(create.payload.serviceCapabilities).toEqual(edit.payload.serviceCapabilities)
    expect(create.payload).not.toHaveProperty('notificationReceivers')
    expect(edit.payload).not.toHaveProperty('notificationReceivers')
    expect(create.payload).not.toHaveProperty('defaultAssignees')
    expect(edit.payload).not.toHaveProperty('defaultAssignees')
  }
})

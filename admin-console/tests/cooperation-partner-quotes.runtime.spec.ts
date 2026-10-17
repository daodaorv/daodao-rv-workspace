import { createApp, nextTick, type App } from 'vue'
import ElementPlus from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('@/api/http', () => ({ request: api.request }))

const partner = {
  id: 'partner-1', partnerNo: 'CP-1', name: '测试合作方', entityType: 'company',
  entityName: '测试公司', contactName: '联系人', contactPhone: '13800000000',
  storeScopeMode: 'selected_stores', storeIds: ['store-1'], remark: '', status: 'active', version: 1,
  roles: [{ id: 'role-source', role: 'vehicle_source', status: 'active' }, { id: 'role-channel', role: 'distributor', status: 'active' }, { id: 'role-operator', role: 'operator', status: 'active' }], settlementAccounts: [], resourceBindings: [
    { id: 'source-binding', resourceType: 'vehicle', resourceId: 'v1', relationRole: 'vehicle_source', status: 'active', basisPoints: null, effectiveFrom: null, effectiveTo: null },
    { id: 'operator-binding', resourceType: 'vehicle', resourceId: 'v2', relationRole: 'operator', status: 'active', basisPoints: null, effectiveFrom: null, effectiveTo: null },
  ], vehicles: [],
  ownedStores: [{ id: 'store-1', name: '归属门店一', cityName: '杭州', storeType: 'direct', status: 'active', supportsCrossStoreReturn: true }],
  serviceCapabilities: [], serviceQuotes: []
}
const catalog = ['cleaning', 'repair', 'maintenance'].map((serviceCode, index) => ({
  id: `svc-${serviceCode}`, serviceCode, name: ['整备', '维修', '保养'][index],
  category: 'fulfillment', businessLines: [], requiresExecutor: true, customerVisible: false, status: 'active', version: 1
}))
type PageState = {
  selectedRoles: string[]
  resource: { resourceType: string; resourceId: string; relationRole: string; basisPoints: number | null; effectiveFrom: string | null; effectiveTo: string | null }
  resourceRoleOptions: Array<{ value: string; label: string }>
  deleteResource: (id: string) => Promise<void>
  sourceTermsForm: { basisPoints: number | null; effectiveFrom: string | null; effectiveTo: string | null; reason: string }
  capabilityCodes: string[]
  quoteForm: { serviceCode: string; storeScopeMode: string; storeIds: string[]; priceCents: number; pricingUnit: string }
}
let app: App | undefined
let state: PageState
let host: HTMLDivElement
let errors: unknown[]
const flush = async () => { await nextTick(); await Promise.resolve(); await nextTick() }
const button = (label: string) => {
  const found = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(node => node.textContent?.trim() === label)
  expect(found, `应显示按钮：${label}`).toBeTruthy()
  return found!
}
const posts = (suffix: string) => api.request.mock.calls.filter(([path, init]) => path.endsWith(suffix) && init?.method === 'POST')

beforeEach(async () => {
  vi.stubEnv('VITE_COOPERATION_MANAGEMENT_ENABLED', 'true')
  errors = []
  api.request.mockReset().mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method === 'POST' && /\/(service-quotes|service-capabilities\/batch)$/.test(path)) return { items: [{ id: 'saved' }] }
    if (init?.method === 'POST' && /\/(roles|resources)$/.test(path)) return { id: 'saved' }
    if (init?.method === 'DELETE') return { updated: true }
    if (init?.method === 'PATCH' && path.endsWith('/source-terms')) return { id: 'source-binding' }
    if (path.startsWith('/admin/v1/cooperation/partners?')) return { items: [structuredClone(partner)], total: 1 }
    if (path.endsWith('/partner-1/profile')) return structuredClone(partner)
    if (path.startsWith('/admin/v1/service-catalog')) return structuredClone(catalog)
    if (path === '/v1/stores') return [{ id: 'store-1', name: '归属门店一' }]
    if (path.startsWith('/admin/v1/users?')) return { users: [], pagination: { total: 0 } }
    if (path.startsWith('/admin/v1/vehicles?')) return { vehicles: [], pagination: { total: 0 } }
    throw new Error(`未预期的 API：${path}`)
  })
  const { default: Page } = await import('@/modules/cooperation/CooperationPartnersPage.vue')
  host = document.createElement('div')
  document.body.append(host)
  app = createApp(Page)
  app.config.errorHandler = error => errors.push(error)
  const vm = app.use(ElementPlus).mount(host)
  state = (vm.$ as unknown as { setupState: PageState }).setupState
  await vi.waitFor(() => expect(host.textContent).toContain('测试合作方'))
  button('查看详情').click()
  await vi.waitFor(() => expect(document.body.querySelector('.quote-form')).toBeTruthy())
  await flush()
})

afterEach(() => {
  app?.unmount()
  document.body.innerHTML = ''
  vi.unstubAllEnvs()
})

async function dropdownOptions(formClass: string) {
  const select = document.body.querySelector(`${formClass} .el-select`)!
  select.querySelector<HTMLElement>('.el-select__wrapper')!.click()
  await flush()
  const listId = select.querySelector('[aria-controls]')!.getAttribute('aria-controls')!
  const list = document.getElementById(listId)!
  return Array.from(list.querySelectorAll('.el-select-dropdown__item')).map(node => node.textContent?.trim())
}

describe('合作方报价入口（真实 Vue runtime）', () => {
  it('有效合作方显示停用和终止合作操作', () => {
    expect(document.body.textContent).toContain('停用')
    expect(document.body.textContent).toContain('终止合作')
    expect(document.body.textContent).not.toContain('审核通过/恢复')
  })
  it('来源分成按钮打开仅含分成参数的弹窗，严格提交PATCH', async () => {
    button('维护来源分成').click(); await flush()
    const form = document.body.querySelector('.source-terms-form')!
    expect(form).toBeTruthy()
    expect(form.querySelector('input[name="resourceId"]')).toBeNull()
    expect(form.querySelector('input[name="partnerId"]')).toBeNull()
    state.sourceTermsForm = { basisPoints: 1250, effectiveFrom: '2030-01-01T00:00:00Z', effectiveTo: '2031-01-01T00:00:00Z', reason: '双方确认新的来源分成' }
    await flush()
    button('保存来源分成').click()
    await vi.waitFor(() => expect(api.request.mock.calls.some(([path, init]) => path.endsWith('/source-terms') && init?.method === 'PATCH')).toBe(true))
    const [path, init] = api.request.mock.calls.find(([path, init]) => path.endsWith('/source-terms') && init?.method === 'PATCH')!
    expect(path).toBe('/admin/v1/cooperation/partners/partner-1/resources/source-binding/source-terms')
    expect(JSON.parse(init.body)).toEqual({ basisPoints: 1250, effectiveFrom: '2030-01-01T00:00:00Z', effectiveTo: '2031-01-01T00:00:00Z', reason: '双方确认新的来源分成' })
    expect(posts('/resources')).toHaveLength(0)
    expect(errors).toEqual([])
  })

  it('来源分成失败保留弹窗与输入，允许重试空比例和空有效期', async () => {
    // 保持原有读取桩，只有本端点模拟失败。
    const original = api.request.getMockImplementation()!
    api.request.mockImplementation(async (path: string, init?: RequestInit) => {
      if (init?.method === 'PATCH') throw new Error('来源已变更，请核对车辆库')
      return original(path, init)
    })
    button('维护来源分成').click(); await flush()
    state.sourceTermsForm = { basisPoints: null, effectiveFrom: null, effectiveTo: null, reason: '恢复约定默认参数' }
    await flush(); button('保存来源分成').click()
    await vi.waitFor(() => expect(document.body.querySelector('.source-terms-form')?.textContent).toContain('来源已变更，请核对车辆库'))
    expect(state.sourceTermsForm).toEqual({ basisPoints: null, effectiveFrom: null, effectiveTo: null, reason: '恢复约定默认参数' })
    const patch = api.request.mock.calls.find(([, init]) => init?.method === 'PATCH')!
    expect(JSON.parse(patch[1].body)).toEqual({ basisPoints: null, effectiveFrom: null, effectiveTo: null, reason: '恢复约定默认参数' })
    expect(document.body.querySelector<HTMLTextAreaElement>('.source-terms-form textarea')?.value).toBe('恢复约定默认参数')
  })

  it.each([
    { basisPoints: 1.5, effectiveFrom: null, effectiveTo: null, reason: '双方约定' },
    { basisPoints: 10001, effectiveFrom: null, effectiveTo: null, reason: '双方约定' },
    { basisPoints: 100, effectiveFrom: null, effectiveTo: null, reason: '短' },
    { basisPoints: 100, effectiveFrom: null, effectiveTo: null, reason: '长'.repeat(201) },
    { basisPoints: 100, effectiveFrom: '2031-01-01T00:00:00Z', effectiveTo: '2030-01-01T00:00:00Z', reason: '双方约定' },
  ])('来源分成参数非法时阻止请求：%j', async form => {
    button('维护来源分成').click(); await flush()
    state.sourceTermsForm = form
    // 在控件渲染归一化前验证残留非法状态，避免数字控件的上下限钳制掩盖提交校验。
    button('保存来源分成').click(); await flush()
    expect(api.request.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false)
    expect(document.body.querySelector('.source-terms-form .el-alert--error')).toBeTruthy()
  })

  it('实际清空比例输入后以null提交，不丢失严格body字段', async () => {
    button('维护来源分成').click(); await flush()
    state.sourceTermsForm = { basisPoints: 1500, effectiveFrom: null, effectiveTo: null, reason: '取消单独约定比例' }
    await flush()
    const input = document.body.querySelector<HTMLInputElement>('.source-terms-form .el-input-number input')!
    input.value = ''
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await flush(); button('保存来源分成').click(); await flush()
    const patch = api.request.mock.calls.find(([, init]) => init?.method === 'PATCH')
    expect(patch).toBeTruthy()
    expect(JSON.parse(patch![1].body)).toEqual({ basisPoints: null, effectiveFrom: null, effectiveTo: null, reason: '取消单独约定比例' })
  })

  it('独立代理商身份可勾选并提交agency，分销商维持独立渠道身份', async () => {
    const agency = [...document.body.querySelectorAll('label.el-checkbox')].find(node => node.textContent?.trim() === '代理商')
    expect(agency).toBeTruthy()
    agency!.querySelector<HTMLInputElement>('input')!.click()
    await flush()
    expect(state.selectedRoles).toContain('agency')
    expect(state.selectedRoles).toContain('distributor')
    button('保存身份').click()
    await vi.waitFor(() => expect(posts('/roles')).toHaveLength(1))
    expect(JSON.parse(posts('/roles')[0][1].body)).toEqual({ role: 'agency' })
    expect(api.request.mock.calls.some(([path, init]) => path.endsWith('/roles/distributor') && init?.method === 'DELETE')).toBe(false)
  })

  it('通用车辆资源关联排除来源和经营身份，仅保留渠道关系', () => {
    expect(state.resourceRoleOptions.map(item => item.value)).not.toContain('vehicle_source')
    expect(state.resourceRoleOptions.map(item => item.value)).not.toContain('operator')
    expect(state.resourceRoleOptions.map(item => item.value)).toContain('distributor')
    expect(document.body.textContent).toContain('统一从车辆库修改来源')
  })

  it('来源和经营关系都没有通用解除入口', () => {
    const sourceRow = [...document.body.querySelectorAll('tr')].find(node => node.textContent?.includes('v1') && node.textContent?.includes('vehicle_source'))!
    const operatorRow = [...document.body.querySelectorAll('tr')].find(node => node.textContent?.includes('v2') && node.textContent?.includes('operator'))!
    expect(sourceRow).toBeTruthy()
    expect(sourceRow.textContent).not.toContain('解除')
    expect(operatorRow.textContent).not.toContain('解除')
  })

  it('残留状态不能通过通用入口新增或解除车辆来源关系', async () => {
    state.resource = { resourceType: 'vehicle', resourceId: 'v1', relationRole: 'vehicle_source', basisPoints: null, effectiveFrom: null, effectiveTo: null }
    await flush()
    button('保存关联').click(); await flush()
    expect(posts('/resources')).toHaveLength(0)
    await state.deleteResource('source-binding')
    expect(api.request.mock.calls.some(([path, init]) => path.endsWith('/resources/source-binding') && init?.method === 'DELETE')).toBe(false)
    expect(document.body.querySelector('.el-alert--error')?.textContent).toContain('统一从车辆库修改来源')
  })

  it('报价下拉排除整备，保留维修和保养', async () => {
    expect(await dropdownOptions('.quote-form')).toEqual(['维修（repair）', '保养（maintenance）'])
    expect(errors).toEqual([])
  })

  it('保留整备能力选项并可保存能力，归属门店继续显示', async () => {
    expect(await dropdownOptions('.capability-form')).toContain('整备（cleaning）')
    state.capabilityCodes = ['cleaning']
    await flush()
    button('保存能力').click()
    await vi.waitFor(() => expect(posts('/service-capabilities/batch')).toHaveLength(1))
    expect(JSON.parse(posts('/service-capabilities/batch')[0][1].body)).toEqual({ items: [{ serviceCode: 'cleaning', storeScopeMode: 'selected_stores' }] })
    expect(document.body.textContent).toContain('归属门店一')
    expect(errors).toEqual([])
  })

  it('即使残留表单被写入 cleaning，保存也拒绝并解释固定套餐任务', async () => {
    // 模拟旧状态或非下拉赋值，覆盖仅过滤选项无法防住的路径。
    state.quoteForm = { serviceCode: 'cleaning', storeScopeMode: 'all_stores', storeIds: [], priceCents: 10000, pricingUnit: 'fixed' }
    await flush()
    button('保存报价草稿').click()
    await flush()
    expect(posts('/service-quotes')).toHaveLength(0)
    expect(document.body.querySelector('.el-alert--error')?.textContent).toContain('整备使用固定套餐任务')
    expect(errors).toEqual([])
  })

  it('报价区域说明整备使用固定套餐任务', () => {
    const quoteItem = document.body.querySelector('.quote-form')!.closest('.el-form-item')!
    expect(quoteItem.textContent).toContain('整备使用固定套餐任务')
  })

  it.each(['repair', 'maintenance'])('%s 仍按原门店和金额保存报价', async serviceCode => {
    state.quoteForm = { serviceCode, storeScopeMode: 'selected_stores', storeIds: ['store-1'], priceCents: 12300, pricingUnit: 'per_service' }
    await flush()
    button('保存报价草稿').click()
    await vi.waitFor(() => expect(posts('/service-quotes')).toHaveLength(1))
    expect(JSON.parse(posts('/service-quotes')[0][1].body)).toEqual({ serviceCode, storeScopeMode: 'selected_stores', storeIds: ['store-1'], priceCents: 12300, pricingUnit: 'per_service' })
    expect(api.request.mock.calls.find(([path, init]) => path.endsWith('/service-quotes') && init?.method === 'POST')?.[0]).toBe('/admin/v1/cooperation/partners/partner-1/service-quotes')
    expect(errors).toEqual([])
  })
})

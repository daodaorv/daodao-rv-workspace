import { createApp, h, nextTick, reactive, type App } from 'vue'
import ElementPlus from 'element-plus'
import { afterEach, describe, expect, it } from 'vitest'
import VehicleSourceFields from '../src/modules/vehicles/components/VehicleSourceFields.vue'

let app: App | undefined
const flush = async () => { await nextTick(); await Promise.resolve(); await nextTick() }
afterEach(() => { app?.unmount(); document.body.innerHTML = '' })
const owners = [
  { id: 'agency-1', type: 'agency', label: '双资格代理商' },
  { id: 'channel-1', type: 'distributor', label: '仅分销渠道' },
  { id: 'partner-1', type: 'partner', label: '合作商来源' },
  { id: 'hosting-1', type: 'hosting', label: '托管来源' },
]
async function mount(sourceType = 'agency', sourceOwnerId = '') {
  const form = reactive<{ sourceType?: string; sourceOwnerId?: string }>({ sourceType, sourceOwnerId })
  const host = document.createElement('div'); document.body.append(host)
  app = createApp({ setup: () => () => h(VehicleSourceFields, { form, owners }) })
  app.use(ElementPlus).mount(host); await flush()
  return { form, host }
}
async function options(testId: string) {
  const field = document.querySelector(`[data-testid="${testId}"]`)!
  field.querySelector<HTMLElement>('.el-select__wrapper')!.click(); await flush()
  const id = field.querySelector('[aria-controls]')!.getAttribute('aria-controls')!
  return [...document.getElementById(id)!.querySelectorAll<HTMLElement>('.el-select-dropdown__item')]
}
describe('车辆唯一来源表单（真实Vue）', () => {
  it('新增表单来源尚未初始化时按平台来源展示，不出现来源主体候选', async () => {
    const { form, host } = await mount()
    form.sourceType = undefined
    form.sourceOwnerId = undefined
    await flush()
    expect(host.querySelector('[data-testid="vehicle-source-owner"]')).toBeNull()
    expect(host.textContent).toContain('平台统一录车')
  })
  it('代理商来源只展示agency候选，说明双资格，不混用分销渠道', async () => {
    const { host } = await mount()
    const choices = await options('vehicle-source-owner')
    expect(choices.map(node => node.textContent?.trim())).toEqual(['双资格代理商'])
    expect(host.textContent).toContain('代理商和车辆来源方两种有效资格')
    expect(host.textContent).toContain('平台统一录车')
  })
  it.each([['partner', '合作商来源'], ['hosting', '托管来源']])('%s只展示对应来源主体并提示来源资格', async (type, label) => {
    const { host } = await mount(type)
    expect((await options('vehicle-source-owner')).map(node => node.textContent?.trim())).toEqual([label])
    expect(host.textContent).toContain(type === 'hosting' ? '托管车主账号须有效' : '车辆来源方有效资格')
  })
  it('切换来源清空旧主体，平台来源隐藏主体，保留唯一来源字段', async () => {
    const { form, host } = await mount('agency', 'agency-1')
    const choices = await options('vehicle-source-type')
    choices.find(node => node.textContent?.trim() === '自有车辆')!.click(); await flush()
    expect(form).toEqual({
      sourceType: 'self_operated', sourceOwnerId: '', cooperationTerms: null, termsValid: true,
    })
    expect(host.querySelector('[data-testid="vehicle-source-owner"]')).toBeNull()
  })
  it('编辑已保存来源不清空主体，选择候选仅更新sourceOwnerId', async () => {
    const { form } = await mount('agency', 'agency-1')
    expect(form.sourceOwnerId).toBe('agency-1')
    const choices = await options('vehicle-source-owner')
    choices[0]!.click(); await flush()
    expect(form).toEqual({ sourceType: 'agency', sourceOwnerId: 'agency-1' })
  })
})

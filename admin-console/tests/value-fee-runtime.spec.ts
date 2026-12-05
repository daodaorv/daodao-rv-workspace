import { createApp, nextTick, type App } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus, { ElMessage, ElMessageBox } from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Page from '@/modules/value-fees/pages/ValueFeeCenterPage.vue'
import type { ValueFeeItem } from '@/api/value-fees'

const api = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('@/api/http', () => ({ request: api.request }))
let app: App | undefined
let host: HTMLDivElement
let records: ValueFeeItem[]
let permittedActions: string[]
let storeId: string | null
let failure = ''
const flush = async () => { await nextTick(); await Promise.resolve(); await nextTick() }
const button = (label: string, scope: ParentNode = document.body) => {
  const found = Array.from(scope.querySelectorAll<HTMLButtonElement>('button')).find(item => item.textContent?.trim() === label)
  expect(found, `按钮 ${label} 应可操作`).toBeTruthy()
  return found!
}
const deletes = () => api.request.mock.calls.filter(([, init]) => init?.method === 'DELETE')
async function mount(allowed = true) {
  const pinia = createPinia()
  permittedActions = allowed ? ['value-fees.update', 'value-fees.disable', 'value-fees.delete'] : []
  host = document.createElement('div'); document.body.append(host)
  app = createApp(Page); app.use(pinia).use(ElementPlus).mount(host)
  await vi.waitFor(() => expect(host.textContent).toContain('测试日费'))
}
async function confirmDelete() {
  button('删除', host).click()
  await vi.waitFor(() => expect(document.querySelector('.el-message-box')).toBeTruthy())
  button('确认删除', document.querySelector('.el-message-box')!).click()
  await flush()
}
beforeEach(() => {
  storeId = null
  failure = ''
  records = [{ id: 'fee-1', code: 'custom-fee', name: '测试日费', businessLine: 'rental', feeType: 'protection_service', quantityUnit: null, maxQuantity: null, excludeFromCommission: true,  pricingUnit: 'per_day', priceCents: 5000, maxDays: 5, description: null, scopeType: 'platform', scope: {}, required: false, defaultSelected: false, sort: 0, version: 2, status: 'active', createdAt: '', updatedAt: '' }]
  api.request.mockReset().mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method === 'DELETE') { if (failure) throw new Error(failure); records = []; return { deleted: true } }
    if (init?.method === 'PATCH') { Object.assign(records[0], JSON.parse(String(init.body))); return records[0] }
    if (!init?.method && path.startsWith('/admin/v1/value-fees?')) return { items: structuredClone(records).map(record => ({ ...record, actions: permittedActions })), permissions: ['value-fees.create'], scopeType: storeId ? 'store' : 'platform', storeId, pagination: { total: records.length } }
    throw new Error(`未声明请求 ${path}`)
  })
})
afterEach(async () => { app?.unmount(); app = undefined; ElMessageBox.close(); ElMessage.closeAll(); document.body.innerHTML = ''; await flush() })

describe('增值费用运行时交互', () => {
  it('回显旧说明为文字，保存排版、已上传媒体顺序与纯文字摘要', async () => {
    records[0].description = '旧说明 <示例>'
    await mount()
    button('编辑', host).click()
    await flush()
    const drawer = document.querySelector('.el-drawer')!
    const editor = drawer.querySelector<HTMLElement>('[contenteditable="true"]')!
    expect(editor.textContent).toBe('旧说明 <示例>')
    editor.innerHTML = '<h2>保障项目</h2><p>费用 &amp; 项目<img data-asset-id="image-1" src="https://media.example/image.jpg">说明</p><p><video controls data-asset-id="video-1" src="https://media.example/video.mp4"></video></p>'
    editor.dispatchEvent(new Event('input', { bubbles: true }))
    await flush()
    button('保存', drawer).click()
    await vi.waitFor(() => expect(api.request.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(true))
    const [, init] = api.request.mock.calls.find(([, options]) => options?.method === 'PATCH')!
    const payload = JSON.parse(String(init.body))
    expect(payload.description).toBe('保障项目 费用 & 项目 说明')
    expect(payload.descriptionContent.nodes.map((node: { type: string }) => node.type)).toEqual(['heading', 'paragraph', 'image', 'paragraph', 'video'])
    expect(payload.descriptionContent.assets.map((asset: { assetId: string }) => asset.assetId)).toEqual(['image-1', 'video-1'])
    await vi.waitFor(() => expect(host.textContent).toContain(payload.description))
    button('编辑', host).click()
    await flush()
    expect(editor.querySelector('h2')?.textContent).toBe('保障项目')
    expect(editor.querySelectorAll('img,video')).toHaveLength(2)
  })
  it('重开时保留媒体 URL、替代文字和纯文字中的特殊字符', async () => {
    const url = 'https://media.example/photo.png?label="标题"&n=1'
    const alt = '“说明” "内容" <费用>'
    records[0].descriptionContent = {
      schema: 'daodaorv.rich-content', version: 1,
      nodes: [{ type: 'text', text: '<价格 & 内容>' }, { type: 'image', assetId: 'photo', alt }],
      assets: [{ assetId: 'photo', url, version: '', hash: '' }]
    }
    await mount()
    button('编辑', host).click()
    await flush()
    const editor = document.querySelector('[contenteditable="true"]')!
    expect(editor.textContent).toBe('<价格 & 内容>')
    const image = editor.querySelector('img')!
    expect(image.getAttribute('src')).toBe(url)
    expect(image.getAttribute('alt')).toBe(alt)
  })
  it('为门店新增费用固定本店范围，公共费用只读', async () => {
    storeId = 'store-test'
    await mount(false)
    expect(host.textContent).not.toContain('编辑')
    button('新增费用', host).click(); await flush()
    const drawer = document.querySelector('.el-drawer')!
    const store = drawer.querySelector<HTMLInputElement>('input[placeholder="多个门店 ID 用逗号分隔"]')!
    expect(store.value).toBe('store-test')
    expect(store.readOnly).toBe(true)
  })
  it('shows unit-based prices, Chinese fee types and an editable cap with preview', async () => {
    await mount()
    expect(host.textContent).toContain('50元/日，5日封顶（最高250元）')
    button('编辑', host).click(); await flush()
    const drawer = document.querySelector('.el-drawer')!
    expect(drawer.textContent).toContain('计价单位')
    expect(drawer.textContent).toContain('保障服务')
    expect(drawer.textContent).toContain('收费封顶天数')
    const cap = drawer.querySelector<HTMLInputElement>('input[aria-label="收费封顶天数"]')!
    expect(cap).toBeTruthy()
    cap.value = '3'; cap.dispatchEvent(new Event('input', { bubbles: true })); cap.dispatchEvent(new Event('change', { bubbles: true })); await flush()
    expect(drawer.textContent).toContain('50元/日，3日封顶（最高150元）')
    button('保存', drawer).click()
    await vi.waitFor(() => expect(api.request.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(true))
    const call = api.request.mock.calls.find(([, init]) => init?.method === 'PATCH')!
    expect(JSON.parse(String(call[1].body))).toMatchObject({ maxDays: 3, feeType: 'protection_service', version: 2 })
  })
  it('does not delete when confirmation is cancelled', async () => {
    await mount(); button('删除', host).click()
    await vi.waitFor(() => expect(document.querySelector('.el-message-box')).toBeTruthy())
    button('取消', document.querySelector('.el-message-box')!).click(); await flush()
    expect(deletes()).toHaveLength(0)
    expect(host.textContent).toContain('测试日费')
  })
  it('deletes the selected version only after confirmation and reloads', async () => {
    await mount(); await confirmDelete()
    await vi.waitFor(() => expect(host.textContent).not.toContain('测试日费'))
    expect(deletes()[0][0]).toBe('/admin/v1/value-fees/fee-1')
    expect(JSON.parse(String(deletes()[0][1].body))).toEqual({ version: 2 })
  })
  it('hides delete without its permission', async () => {
    await mount(false)
    expect(Array.from(host.querySelectorAll('button')).some(item => item.textContent?.trim() === '删除')).toBe(false)
  })
  it('clears a daily cap when switching to a non-daily unit', async () => {
    await mount(); button('编辑', host).click(); await flush()
    const drawer = document.querySelector('.el-drawer')!
    const unitField = Array.from(drawer.querySelectorAll('.el-form-item')).find(item => item.textContent?.includes('计价单位'))!
    unitField.querySelector<HTMLElement>('.el-select__wrapper')!.click(); await flush()
    const option = Array.from(document.querySelectorAll<HTMLElement>('.el-select-dropdown__item')).find(item => item.textContent?.trim() === '元/单')!
    option.click(); await flush()
    expect(drawer.textContent).not.toContain('收费封顶天数')
    button('保存', drawer).click()
    await vi.waitFor(() => expect(api.request.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(true))
    const call = api.request.mock.calls.find(([, init]) => init?.method === 'PATCH')!
    expect(JSON.parse(String(call[1].body))).toMatchObject({ pricingUnit: 'per_order', maxDays: null })
  })
  it('marks an unknown existing type for confirmation without silently changing its code', async () => {
    records[0].feeType = 'custom_old_type'
    await mount(); button('编辑', host).click(); await flush()
    const drawer = document.querySelector('.el-drawer')!
    expect(drawer.textContent).toContain('待确认类型（custom_old_type）')
    button('保存', drawer).click()
    await vi.waitFor(() => expect(api.request.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(true))
    const call = api.request.mock.calls.find(([, init]) => init?.method === 'PATCH')!
    expect(JSON.parse(String(call[1].body)).feeType).toBe('custom_old_type')
  })
  it('keeps a rejected record and presents the reference explanation', async () => {
    failure = '该费用正在业务中使用，不能删除'
    await mount(); await confirmDelete()
    await vi.waitFor(() => expect(document.body.textContent).toContain(failure))
    expect(host.querySelector('.el-table__body')?.textContent).toContain('测试日费')
  })
})

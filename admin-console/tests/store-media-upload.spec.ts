import { createApp, nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildStoreImageUploadPlan } from '@/modules/stores/store-list-page-logic'

const api = vi.hoisted(() => ({ upload: vi.fn(), detail: vi.fn(), list: vi.fn(), options: vi.fn(), cities: vi.fn() }))
vi.mock('@/api/store', () => ({
  uploadAdminStoreImage: api.upload, fetchAdminStoreDetail: api.detail, fetchAdminStores: api.list,
  fetchAdminStoreConfigurationOptions: api.options, fetchCities: api.cities,
  createAdminCity: vi.fn(), createAdminStore: vi.fn(), deleteAdminCity: vi.fn(), geocodeAddress: vi.fn(),
  updateAdminCity: vi.fn(), updateAdminStoreConfiguration: vi.fn(), updateAdminStoreProfile: vi.fn(), updateAdminStoreStatus: vi.fn()
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/modules/stores/pages/StoreBusinessHoursField.vue', () => ({ default: { render: () => null } }))
vi.mock('@/modules/stores/pages/StoreTagsField.vue', () => ({ default: { render: () => null } }))
vi.mock('element-plus', async () => {
  const { h } = await import('vue')
  const pass = { render(this: any) { return h('div', this.$slots.default?.()) } }
  return Object.fromEntries([
    ...['ElAlert', 'ElButton', 'ElCheckbox', 'ElDatePicker', 'ElDescriptions', 'ElDescriptionsItem', 'ElDrawer',
      'ElForm', 'ElFormItem', 'ElInput', 'ElInputNumber', 'ElOption', 'ElPagination', 'ElSelect', 'ElTable', 'ElTableColumn', 'ElTag']
      .map(name => [name, name === 'ElTable' ? { render: () => null } : pass]),
    ['ElMessage', { success: vi.fn(), warning: vi.fn(), error: vi.fn() }], ['ElMessageBox', {}]
  ])
})
import StoreListPage from '@/modules/stores/pages/StoreListPage.vue'

describe('门店图片上传', () => {
  it('新建、忙碌、非图片和超限文件不会发起上传', () => {
    const image = new File(['image'], 'photo.jpg', { type: 'image/jpeg' })
    const input = { storeId: 'store-1', uploading: false, file: image }
    expect(buildStoreImageUploadPlan({ ...input, storeId: '' }).status).toBe('invalid')
    expect(buildStoreImageUploadPlan({ ...input, uploading: true }).status).toBe('busy')
    expect(buildStoreImageUploadPlan({ ...input, file: new File(['video'], 'a.mp4', { type: 'video/mp4' }) }).status).toBe('invalid')
    expect(buildStoreImageUploadPlan({ ...input, file: { type: 'image/png', size: 20 * 1024 * 1024 + 1 } }).status).toBe('invalid')
    expect(buildStoreImageUploadPlan(input).status).toBe('ready')
  })

  let cleanup: (() => void) | undefined
  beforeEach(() => {
    vi.clearAllMocks()
    api.cities.mockResolvedValue([])
    api.options.mockResolvedValue({})
    api.list.mockResolvedValue({ stores: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } })
    api.detail.mockImplementation(async (id: string) => ({ id, name: id, images: [] }))
  })
  afterEach(() => cleanup?.())
  async function mountPage() {
    const host = document.createElement('div')
    document.body.append(host)
    const app = createApp(StoreListPage)
    app.directive('loading', {})
    const vm = app.mount(host)
    cleanup = () => { app.unmount(); host.remove() }
    await nextTick()
    return { host, state: (vm.$ as any).setupState }
  }
  function selectFile(input: HTMLInputElement) {
    const file = new File(['image'], 'photo.png', { type: 'image/png' })
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    input.dispatchEvent(new Event('change', { bubbles: true }))
    return file
  }
  it('按用途上传并回显，刷新列表且保留尚未保存的表单', async () => {
    const { host, state } = await mountPage()
    await state.loadDetail({ id: 'store-1' })
    state.editForm.phone = '未保存电话'
    state.storeImagePurpose = 'location'
    api.upload.mockResolvedValue({ assetId: 'asset-1', url: 'https://oss.test/photo.png', store: { id: 'store-1', images: ['https://oss.test/photo.png'] } })
    await nextTick()
    const file = selectFile(host.querySelector('input[type="file"]')!)
    await vi.waitFor(() => expect(host.querySelector('img')?.getAttribute('src')).toBe('https://oss.test/photo.png'))
    expect(api.upload).toHaveBeenCalledWith('store-1', file, 'location')
    expect(state.editForm.phone).toBe('未保存电话')
    expect(api.list.mock.calls.length).toBeGreaterThan(1)
  })
  it('失败保留原图并允许重试；跨门店完成不覆盖当前门店', async () => {
    const { host, state } = await mountPage()
    await state.loadDetail({ id: 'store-1' })
    api.upload.mockRejectedValueOnce(new Error('对象存储暂不可用'))
    await nextTick()
    selectFile(host.querySelector('input[type="file"]')!)
    await vi.waitFor(() => expect(state.storeImageError).toBe('对象存储暂不可用'))
    expect(state.storeImageUploading).toBe(false)
    let finish!: (value: unknown) => void
    api.upload.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    selectFile(host.querySelector('input[type="file"]')!)
    await state.loadDetail({ id: 'store-2' })
    finish({ store: { id: 'store-1', images: ['https://oss.test/wrong.png'] } })
    await vi.waitFor(() => expect(state.storeImageUploading).toBe(false))
    expect(state.selectedStoreDetail.id).toBe('store-2')
    expect(state.selectedStoreDetail.images).toEqual([])
  })
})

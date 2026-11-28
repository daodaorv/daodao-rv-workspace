import { createApp, h, nextTick, reactive } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ElementPlus from 'element-plus'
import VehicleCreateDrawer from '@/modules/vehicles/components/VehicleCreateDrawer.vue'
import type { AdminVehicleCreateForm } from '@/modules/vehicles/admin-vehicles-page-logic'

const mediaApi = vi.hoisted(() => ({ createSession: vi.fn(), upload: vi.fn() }))
vi.mock('@/api/vehicles', () => ({
  createVehicleMediaUploadSession: mediaApi.createSession,
  uploadVehicleDraftMedia: mediaApi.upload
}))

const flush = async () => {
  await nextTick()
  await Promise.resolve()
  await nextTick()
}

function mountDrawer() {
  const form: AdminVehicleCreateForm = {
    name: '测试车辆', brand: '测试品牌', model: '测试型号', vehicleType: 'motorhome_c',
    seats: 4, beds: 2, transmission: '自动', fuelType: '柴油',
    description: '<p>当前详情</p>', images: [], features: [], parametersText: '', dimensions: {},
    brandModelProfileId: 'profile-a', storeId: 'store-a', licensePlate: '沪A12345', reason: '测试入库'
  }
  const state = reactive({ visible: true, form, activeId: '' })
  const submittedSessions: string[][] = []
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    setup: () => () => h(VehicleCreateDrawer, {
      ...state, featureDraft: '', profiles: [], profilesLoading: false, uploading: false,
      vehicleTypes: [], featureOptions: [], sourceOptions: [], businessFormOptions: [],
      storeSelection: [], storeOptions: [], cascaderProps: {},
      onSubmitCreate: (ids: string[]) => { submittedSessions.push(ids) }
    })
  })
  app.use(ElementPlus)
  app.mount(host)
  return { app, state, submittedSessions }
}

function saveButton() {
  return Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(button => button.textContent?.trim() === '保存')!
}

async function uploadDetailImage() {
  const input = document.body.querySelector<HTMLInputElement>('.rich-editor input[type="file"][accept="image/*"]')!
  Object.defineProperty(input, 'files', { configurable: true, value: [new File(['image'], 'detail.png', { type: 'image/png' })] })
  input.dispatchEvent(new Event('change', { bubbles: true }))
  await flush()
}

beforeEach(() => {
  // The media assertions do not depend on CSS animation timing.
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callback(performance.now())
    return 0
  })
  mediaApi.createSession.mockReset().mockResolvedValue({ sessionId: 'session-image', expiresAt: '2026-10-11T00:00:00Z', status: 'draft' })
  mediaApi.upload.mockReset().mockResolvedValue({ sessionId: 'session-image', assetId: 'asset-detail', url: 'https://media.test/detail.png' })
})

afterEach(() => {
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('vehicle create rich media draft', () => {
  it('preserves uploaded detail sessions when the selected brand model is cleared', async () => {
    const mounted = mountDrawer()
    try {
      await flush()
      await uploadDetailImage()
      expect(mounted.state.form.description).toContain('data-asset-id="asset-detail"')
      mounted.state.form.brandModelProfileId = undefined
      await flush()
      saveButton().click()
      expect(mounted.submittedSessions).toEqual([['session-image']])
      expect(mounted.state.form.description).toContain('data-asset-id="asset-detail"')
    } finally { mounted.app.unmount() }
  })

  it('invalidates upload sessions when a different brand profile replaces the detail', async () => {
    const mounted = mountDrawer()
    try {
      await flush()
      await uploadDetailImage()
      mounted.state.form.brandModelProfileId = 'profile-b'
      mounted.state.form.description = '<p>新的品牌详情</p>'
      await flush()
      saveButton().click()
      expect(mounted.submittedSessions).toEqual([[]])
      expect(mounted.state.form.description).toBe('<p>新的品牌详情</p>')
    } finally { mounted.app.unmount() }
  })

  it('locks the actual vehicle detail editor while the vehicle save request is pending', async () => {
    const mounted = mountDrawer()
    try {
      await flush()
      mounted.state.activeId = 'vehicle-create'
      await flush()
      const editor = document.body.querySelector<HTMLElement>('.rich-editor__content')!
      expect(editor.getAttribute('contenteditable')).toBe('false')
      await uploadDetailImage()
      expect(mounted.state.form.description).toBe('<p>当前详情</p>')
      mounted.state.activeId = ''
      await flush()
      expect(editor.getAttribute('contenteditable')).toBe('true')
      await uploadDetailImage()
      expect(mounted.state.form.description).toContain('data-asset-id="asset-detail"')
    } finally { mounted.app.unmount() }
  })
})

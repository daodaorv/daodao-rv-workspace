import { createApp, nextTick, type App } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus, { ElMessage, ElMessageBox } from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import BrandModelLibraryPage from '@/modules/vehicles/pages/BrandModelLibraryPage.vue'

const api = vi.hoisted(() => ({ request: vi.fn(), upload: vi.fn() }))
vi.mock('@/api/http', () => ({ request: api.request }))
vi.mock('@/api/vehicles', () => ({
  uploadAdminBrandModelAsset: api.upload,
  uploadAdminVehicleAsset: api.upload,
  createVehicleMediaUploadSession: vi.fn(async () => ({sessionId: 'test-session'})),
  uploadVehicleDraftMedia: api.upload
}))

type Profile = {
  id: string; brand: string; model: string; vehicleType: string; rentalBasePriceCents: number; images: string[];
  seats: number; beds: number; dimensions: Record<string, number>; fuelType: string;
  transmission: string; features: string[]; parameters: Record<string, unknown>;
  richContent: null; status: string;
}
const firstImage = 'https://media.test/panorama.png'
const secondImage = 'https://media.test/front.png'
const thirdImage = 'https://media.test/rear.png'
function profile(id = 'model-1', images = [firstImage, secondImage, thirdImage]): Profile {
  return {
    id, brand: '测试品牌', model: id, vehicleType: 'motorhome_c', rentalBasePriceCents: 68000, images,
    seats: 4, beds: 2, dimensions: {}, fuelType: '柴油', transmission: '自动',
    features: [], parameters: {}, richContent: null, status: 'active'
  }
}

let records: Profile[]
let deleteFailure: string
let app: App | undefined
let host: HTMLDivElement
const flush = async () => { await nextTick(); await Promise.resolve(); await nextTick() }
const button = (label: string, scope: ParentNode = document.body) => {
  const found = Array.from(scope.querySelectorAll<HTMLButtonElement>('button')).find(item => item.textContent?.trim() === label)
  expect(found, `按钮 ${label} 应可操作`).toBeTruthy()
  return found!
}
const requestCalls = (method: string) => api.request.mock.calls.filter(([, init]) => init?.method === method)
const cards = () => Array.from(host.querySelectorAll<HTMLElement>('.images > div'))

async function mountPage() {
  host = document.createElement('div')
  document.body.append(host)
  app = createApp(BrandModelLibraryPage)
  app.use(createPinia()).use(ElementPlus).mount(host)
  await vi.waitFor(() => expect(host.textContent).toContain(records[0]?.model ?? '品牌库'))
  await flush()
}

async function openEditor() {
  button('编辑', host).click()
  await flush()
  expect(host.querySelector('.brand-model-editor-page')).toBeTruthy()
}

async function confirmDeletion() {
  await vi.waitFor(() => expect(document.body.querySelector('.el-message-box')).toBeTruthy())
  const dialog = document.body.querySelector('.el-message-box')!
  expect(dialog.textContent).toContain('测试品牌')
  button('确认删除', dialog).click()
  await flush()
}

beforeEach(() => {
  records = [profile()]
  deleteFailure = ''
  api.request.mockReset().mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === '/admin/v1/media-library/folders?selectable=true') return [{ id: 'folder-model', name: 'model-1' }]
    if (path.startsWith('/admin/v1/media-library/assets?')) {
      const query = new URLSearchParams(path.split('?')[1]); const kind = query.get('mediaType')
      expect(query.get('folderId')).toBe('folder-model'); expect(query.get('selectable')).toBe('true')
      return { items: [{ id: 'library-asset', url: 'https://media.test/shared', filename: '共享素材', mimeType: kind + (kind === 'video' ? '/mp4' : '/png') }], pagination: { total: 1 } }
    }
    if (init?.method === 'PATCH') {
      const body = JSON.parse(String(init.body))
      const record = records.find(item => path.endsWith(`/${encodeURIComponent(item.id)}`))!
      Object.assign(record, body)
      return structuredClone(record)
    }
    if (init?.method === 'DELETE') {
      if (deleteFailure) throw new Error(deleteFailure)
      records = records.filter(item => !path.endsWith(`/${encodeURIComponent(item.id)}`))
      return { deleted: true }
    }
    if (!init?.method && path.startsWith('/admin/v1/brand-models?')) {
      const current = Number(new URLSearchParams(path.split('?')[1]).get('page'))
      return { items: structuredClone(records.slice((current - 1) * 20, current * 20)), pagination: { total: records.length } }
    }
    throw new Error(`测试遇到未声明的请求 ${init?.method ?? 'GET'} ${path}`)
  })
  api.upload.mockReset().mockResolvedValue({ url: 'https://media.test/uploaded.png', assetId: 'asset-uploaded', purpose: 'gallery' })
})

afterEach(async () => {
  app?.unmount()
  app = undefined
  ElMessageBox.close()
  ElMessage.closeAll()
  document.body.innerHTML = ''
  await flush()
})

describe('品牌库图片与删除运行时流程', () => {
  it('shows the first image as the list thumbnail and Chinese placeholders for missing or failed images', async () => {
    records.push(profile('model-empty', []))
    await mountPage()
    const image = host.querySelector<HTMLImageElement>('.el-table__body img')
    expect(image?.getAttribute('src')).toBe(firstImage)
    expect(host.textContent).toContain('暂无图片')
    image!.dispatchEvent(new Event('error'))
    await flush()
    expect(host.textContent).toContain('图片加载失败')
  })

  it('previews the complete gallery from a list thumbnail and the selected editor image', async () => {
    await mountPage()
    const thumbnail = host.querySelector<HTMLButtonElement>('.el-table__body button[aria-label*="预览"]')
    expect(thumbnail).toBeTruthy()
    thumbnail!.click()
    await flush()
    expect(document.body.querySelector('.el-image-viewer__img')?.getAttribute('src')).toBe(firstImage)
    document.body.querySelector<HTMLElement>('.el-image-viewer__next')!.click()
    await flush()
    expect(document.body.querySelector('.el-image-viewer__img')?.getAttribute('src')).toBe(secondImage)
    document.body.querySelector<HTMLElement>('.el-image-viewer__next')!.click()
    await flush()
    expect(document.body.querySelector('.el-image-viewer__img')?.getAttribute('src')).toBe(thirdImage)
    document.body.querySelector<HTMLElement>('.el-image-viewer__close')!.click()
    await flush()
    await openEditor()
    cards()[1].querySelector<HTMLButtonElement>('button[aria-label*="预览"]')!.click()
    await flush()
    const active = Array.from(document.body.querySelectorAll<HTMLImageElement>('.el-image-viewer__img')).find(image => image.style.display !== 'none')
    expect(active?.getAttribute('src')).toBe(secondImage)
  })

  it('moves the chosen image to the first position and persists that order through save, reload and reopening', async () => {
    await mountPage()
    await openEditor()
    button('设为主图', cards()[1]).click()
    await flush()
    expect(cards()[0].querySelector('img')?.getAttribute('src')).toBe(secondImage)
    expect(host.querySelectorAll('.images .el-tag')).toHaveLength(1)
    expect(cards()[0].querySelector('.el-tag')?.textContent).toBe('主图')
    expect(host.textContent).not.toContain('左前角')
    button('保存', host).click()
    await vi.waitFor(() => expect(host.querySelector('.brand-model-editor-page')).toBeNull())
    expect(JSON.parse(String(requestCalls('PATCH')[0]?.[1]?.body)).images).toEqual([secondImage, firstImage, thirdImage])
    expect(JSON.parse(String(requestCalls('PATCH')[0]?.[1]?.body)).rentalBasePriceCents).toBe(68000)
    await vi.waitFor(() => expect(host.querySelector('.el-table__body img')?.getAttribute('src')).toBe(secondImage))
    await openEditor()
    expect(cards().map(card => card.querySelector('img')?.getAttribute('src'))).toEqual([secondImage, firstImage, thirdImage])
  })

  it('locks image changes during upload and appends the uploaded image without replacing the selected main image', async () => {
    let finishUpload!: (value: unknown) => void
    api.upload.mockImplementationOnce(() => new Promise(resolve => { finishUpload = resolve }))
    await mountPage()
    await openEditor()
    button('设为主图', cards()[1]).click()
    await flush()
    const input = host.querySelector<HTMLInputElement>('.upload-main input')!
    Object.defineProperty(input, 'files', { configurable: true, value: [new File(['image'], 'new.png', { type: 'image/png' })] })
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await flush()
    expect(button('设为主图', cards()[1]).disabled).toBe(true)
    expect(button('移除', cards()[0]).disabled).toBe(true)
    expect(button('保存', host).disabled).toBe(true)
    finishUpload({ url: 'https://media.test/uploaded.png', assetId: 'asset-uploaded', purpose: 'gallery' })
    await vi.waitFor(() => expect(cards()).toHaveLength(4))
    expect(cards()[0].querySelector('img')?.getAttribute('src')).toBe(secondImage)
    button('保存', host).click()
    await vi.waitFor(() => expect(requestCalls('PATCH')).toHaveLength(1))
    expect(JSON.parse(String(requestCalls('PATCH')[0][1].body)).images).toEqual([secondImage, firstImage, thirdImage, 'https://media.test/uploaded.png'])
  })

  it('locks reordering and removal until an in-flight save finishes', async () => {
    let finishSave!: (value: unknown) => void
    const originalRequest = api.request.getMockImplementation()!
    api.request.mockImplementation((path: string, init?: RequestInit) => init?.method === 'PATCH'
      ? new Promise(resolve => { finishSave = resolve }) : originalRequest(path, init))
    await mountPage()
    await openEditor()
    button('保存', host).click()
    await flush()
    expect(button('设为主图', cards()[1]).disabled).toBe(true)
    expect(button('移除', cards()[0]).disabled).toBe(true)
    finishSave(profile())
    await flush()
  })

  it('sends no DELETE request when confirmation is cancelled', async () => {
    await mountPage()
    button('删除', host).click()
    await vi.waitFor(() => expect(document.body.querySelector('.el-message-box')).toBeTruthy())
    button('取消', document.body.querySelector('.el-message-box')!).click()
    await flush()
    expect(requestCalls('DELETE')).toHaveLength(0)
    expect(host.textContent).toContain('model-1')
    expect(button('删除', host).disabled).toBe(false)
  })

  it('removes an unreferenced record after confirmation and reloads the list', async () => {
    records.push(profile('model-2'))
    await mountPage()
    button('删除', host).click()
    await confirmDeletion()
    await vi.waitFor(() => expect(host.textContent).not.toContain('model-1'))
    expect(requestCalls('DELETE')[0][0]).toBe('/admin/v1/brand-models/model-1')
    expect(host.textContent).toContain('model-2')
  })

  it('preserves the record and displays the backend conflict explanation when deletion is rejected', async () => {
    deleteFailure = '该品牌型号已关联车辆或商城业务，不能删除'
    await mountPage()
    button('删除', host).click()
    await confirmDeletion()
    await vi.waitFor(() => expect(host.textContent).toContain(deleteFailure))
    expect(host.querySelector('.el-table__body')?.textContent).toContain('model-1')
    expect(button('删除', host).disabled).toBe(false)
  })

  it('returns to the previous valid page after deleting the last row on page two', async () => {
    records = Array.from({ length: 21 }, (_, index) => profile(`model-${index + 1}`))
    await mountPage()
    const secondPage = Array.from(host.querySelectorAll<HTMLElement>('.el-pager li')).find(item => item.textContent?.trim() === '2')!
    secondPage.click()
    await vi.waitFor(() => expect(host.querySelector('.el-table__body')?.textContent).toContain('model-21'))
    button('删除', host).click()
    await confirmDeletion()
    await vi.waitFor(() => expect(host.querySelector('.el-table__body')?.textContent).toContain('model-1'))
    expect(host.querySelector('.el-pager .is-active')?.textContent?.trim()).toBe('1')
    expect(host.textContent).not.toContain('model-21')
  })
})

it('从当前车型目录复用相册图片和正文视频，保存时保留素材 ID 与原地址', async () => {
  await mountPage(); await openEditor()
  for (const label of ['从素材库选择', '视频']) {
    button(label, host).click()
    const dialogForKind = () => Array.from(document.querySelectorAll<HTMLElement>('.el-dialog')).find(el => el.getAttribute('aria-label') === (label === '视频' ? '选择视频' : '选择图片') || el.querySelector('.el-dialog__title')?.textContent === (label === '视频' ? '选择视频' : '选择图片'))
    await vi.waitFor(() => expect(dialogForKind()?.querySelector('.picker-item')).toBeTruthy())
    const dialog = dialogForKind()!
    button('共享素材', dialog).click(); await flush(); button('确认选择', dialog).click(); await flush()
    if (label === '从素材库选择') await vi.waitFor(() => expect(cards().length).toBe(4))
    else await vi.waitFor(() => expect(host.querySelector('.rich-editor__content video')?.getAttribute('data-asset-id')).toBe('library-asset'))
  }
  button('保存', host).click()
  await vi.waitFor(() => expect(requestCalls('PATCH')).toHaveLength(1))
  const body = JSON.parse(requestCalls('PATCH')[0][1].body)
  expect(body.images.at(-1)).toBe('https://media.test/shared')
  expect(body.richContent.assets).toEqual(expect.arrayContaining([expect.objectContaining({ assetId: 'library-asset', url: 'https://media.test/shared' })]))
  expect(api.upload).not.toHaveBeenCalled()
})

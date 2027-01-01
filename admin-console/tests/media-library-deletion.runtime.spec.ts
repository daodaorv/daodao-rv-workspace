import { createPinia } from 'pinia'
import { useAuthStore } from '@/stores/auth'
import type { UserProfile } from '@/api/types/auth'
import { createApp, nextTick, type App } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import ElementPlus from 'element-plus'
import { afterEach, expect, it, vi } from 'vitest'
import MediaLibraryPage from '@/modules/media/MediaLibraryPage.vue'

const { request } = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('@/api/http', () => ({ request }))
let app: App | undefined
const findButton = (label: string) =>
  [...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === label)!
afterEach(() => {
  app?.unmount()
  document.body.innerHTML = ''
  vi.resetAllMocks()
})

it('删除目录先列全引用，解除引用后重新预检并携带目录快照确认删除', async () => {
  let blocked = true,
    removed = false
  const asset = {
    id: 'asset',
    filename: '外观.png',
    mimeType: 'image/png',
    url: '/images/asset',
    folderId: 'car'
  }
  request.mockImplementation(async (url, init) => {
    if (url.endsWith('/folders')) return removed ? [] : [{ id: 'car', name: '家庭版' }]
    if (url.includes('/assets?'))
      return { items: removed ? [] : [asset], pagination: { total: removed ? 0 : 1 } }
    if (url.endsWith('/pending')) return []
    if (url.includes('/deletions/')) {
      const execute = url.endsWith('/execute')
      if (execute) {
        expect(JSON.parse(init.body)).toEqual({ folderId: 'car', previewToken: 'second' })
        expect(blocked).toBe(false)
        removed = true
      }
      const references = blocked
        ? [{ location: '车型 → 家庭版 → 轮播图第 1 张' }, { location: '帮助文章 → 出行 → 正文第 3 段' }]
        : []
      return {
        items: [{ ...asset, references, status: blocked ? 'blocked' : execute ? 'deleted' : 'ready' }],
        blocked,
        previewToken: blocked ? 'first' : 'second',
        folderDeleted: removed
      }
    }
    throw new Error(`未预期的请求 ${url}`)
  })
  await mountPage(['content.page_decoration.manage'])
  expect(findButton('测试连接')).toBeUndefined()
  await vi.waitFor(() => expect(findButton('家庭版')).toBeTruthy())
  findButton('家庭版').click()
  await nextTick()
  findButton('删除目录').click()
  await vi.waitFor(() => expect(document.body.textContent).toContain('正文第 3 段'))
  expect(document.body.textContent).toContain('轮播图第 1 张')
  expect(findButton('确认删除').disabled).toBe(true)
  blocked = false
  findButton('重新检查引用').click()
  await vi.waitFor(() => expect(findButton('确认删除').disabled).toBe(false))
  findButton('确认删除').click()
  await vi.waitFor(() => expect(findButton('家庭版')).toBeUndefined())
  expect(removed).toBe(true)
})

async function mountPage(permissions: string[] | null) {
  const host = document.createElement('div')
  document.body.append(host)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { template: '<div />' } }]
  })
  await router.push('/')
  app = createApp(MediaLibraryPage)
  const pinia = createPinia()
  const auth = useAuthStore(pinia)
  auth.token = 'media-token'
  auth.profile = permissions ? { id: 'staff', permissions, roles: [] } as unknown as UserProfile : null
  app.use(pinia).use(ElementPlus).use(router).mount(host)
  return auth
}

it('仅总部工作区精确授权可测试，撤权后即使旧按钮还在也不能请求', async () => {
  let scope = 'store'
  request.mockImplementation(async (url) => {
    if (url === '/v1/auth/workspace') return { scope, currentStoreId: scope === 'store' ? 'store' : null }
    if (url.includes('/assets?')) return { items: [], pagination: { total: 0 } }
    return []
  })
  const auth = await mountPage(null)
  expect(findButton('测试连接')).toBeUndefined()
  const manage = 'system.settings.manage'
  for (const permissions of [[], ['*'], [manage]]) {
    auth.profile = { id: 'staff', permissions, roles: [{ code: 'pc_admin' }] } as UserProfile
    await nextTick()
    await nextTick()
    expect(findButton('测试连接')).toBeUndefined()
  }
  scope = 'headquarters'
  auth.profile = { ...auth.profile!, roles: [] }
  await vi.waitFor(() => expect(findButton('测试连接')).toBeTruthy())
  const button = findButton('测试连接')
  request.mockClear()
  for (const [statusCode, expected] of [
    [403, '没有系统设置管理权限'], [409, '存储配置不可用，请检查系统设置'],
    [502, '连接失败，请稍后重试'], [503, '连接失败，请稍后重试'], [0, '连接失败，请稍后重试'],
    [200, '连接失败，请稍后重试'], [200, '连接成功']
  ] as const) {
    if (statusCode >= 200 && statusCode < 300) {
      request.mockResolvedValueOnce({ ok: expected === '连接成功', bucket: 'secret-bucket', endpoint: 'secret-endpoint' })
    } else request.mockRejectedValueOnce(Object.assign(new Error('secret-error'), { statusCode }))
    button.click()
    await nextTick()
    await nextTick()
    expect(request).toHaveBeenCalledExactlyOnceWith('/admin/v1/media-library/oss/test-connection', { method: 'POST' })
    expect(document.body.textContent).toContain(expected)
    expect(document.body.textContent).not.toContain('secret-')
    request.mockClear()
  }
  auth.profile!.permissions = []
  button.click()
  expect(request).not.toHaveBeenCalled()
  await nextTick()
  expect(findButton('测试连接')).toBeUndefined()
})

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
  const host = document.createElement('div')
  document.body.append(host)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { template: '<div />' } }]
  })
  await router.push('/')
  app = createApp(MediaLibraryPage)
  app.use(ElementPlus).use(router).mount(host)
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

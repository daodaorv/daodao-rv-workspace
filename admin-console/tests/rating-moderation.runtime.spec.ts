import { createApp, nextTick, type App } from 'vue'
import ElementPlus from 'element-plus'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { request } from '@/api/http'
import RatingModerationPage from '@/modules/ratings/pages/RatingModerationPage.vue'

vi.mock('@/api/http', () => ({ request: vi.fn() }))
const api = vi.mocked(request)
let app: App | undefined
let host: HTMLDivElement
const date = '2026-12-21T04:00:00.000Z'

const buttons = (label: string, root: ParentNode = document.body) =>
  Array.from(root.querySelectorAll('button')).find((button) => button.textContent?.trim() === label)!
const textArea = () => document.querySelector<HTMLTextAreaElement>('textarea')!
const flush = async () => { await nextTick(); await Promise.resolve(); await nextTick() }
function enter(text: string) {
  textArea().value = text
  textArea().dispatchEvent(new Event('input', { bubbles: true }))
}
function submit() {
  textArea().closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
}
async function mount(items: object[]) {
  api.mockResolvedValueOnce({ items, total: items.length })
  app = createApp(RatingModerationPage)
  app.use(ElementPlus).mount(host)
  await flush()
}
function row(id: string, status = 'PUBLISHED', replyContent: string | null = null) {
  return { id, type: 'VEHICLE', targetName: id, rating: 5, content: '顾客评价', status, replyContent, replyCreatedAt: replyContent ? date : null }
}

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
})
afterEach(() => {
  app?.unmount()
  document.body.innerHTML = ''
  api.mockReset()
})

it('渲染四种中文状态、已有回复和回复时间', async () => {
  await mount([row('车辆一', 'PENDING'), row('车辆二', 'PUBLISHED', '感谢反馈'), row('车辆三', 'HIDDEN'), row('车辆四', 'REJECTED')])
  for (const status of ['待审核', '已发布', '已隐藏', '已驳回']) {
    expect(host.querySelector('tbody')?.textContent).toContain(status)
  }
  expect(host.querySelector('tbody')?.textContent).toContain('感谢反馈')
  expect(host.querySelector('time')?.getAttribute('datetime')).toBe(date)
  expect(host.querySelector('time')?.textContent).toContain('2026-12-21')
  expect(host.querySelector('tbody')?.textContent).toContain('暂无回复')
  expect(host.querySelector('.el-pagination__total')?.textContent).toContain('共 4 条')
})

it('验证裁剪后字数、拒绝连点、保留失败草稿，创建和编辑成功时更新当前行', async () => {
  await mount([row('车辆/一')])
  buttons('回复', host).click()
  await flush()
  expect(textArea().labels?.[0].textContent).toContain('回复内容')
  enter(' \n ')
  await flush()
  submit()
  await flush()
  expect(document.body.textContent).toContain('请输入 1 至 500 字的回复')
  expect(textArea().getAttribute('aria-describedby')).toBe('rating-reply-error')
  expect(document.querySelector('#rating-reply-error')?.getAttribute('role')).toBe('alert')
  enter('字'.repeat(501))
  await flush()
  submit()
  expect(api).toHaveBeenCalledTimes(1)

  const boundary = '字'.repeat(500)
  let reject!: (cause: unknown) => void
  api.mockImplementationOnce(() => new Promise((_, rejectCall) => { reject = rejectCall }))
  enter(` ${boundary} `)
  await flush()
  submit()
  submit()
  await flush()
  expect(buttons('保存回复').disabled).toBe(true)
  expect(api).toHaveBeenCalledTimes(2)
  expect(api).toHaveBeenLastCalledWith('/admin/v1/ratings/%E8%BD%A6%E8%BE%86%2F%E4%B8%80/reply', {
    method: 'PATCH', body: JSON.stringify({ replyContent: boundary })
  })
  reject(new Error('网络错误'))
  await flush()
  expect(textArea().value).toBe(` ${boundary} `)
  expect(document.body.textContent).toContain('回复保存失败，请重试')
  api.mockResolvedValueOnce({ replyContent: boundary, replyCreatedAt: date })
  submit()
  await flush()
  expect(host.querySelector('tbody')?.textContent).toContain(boundary)
  expect(host.querySelector('time')?.getAttribute('datetime')).toBe(date)

  buttons('编辑回复', host).click()
  await flush()
  expect(textArea().value).toBe(boundary)
  enter(' 更新 ')
  await flush()
  api.mockResolvedValueOnce({ replyContent: '更新', replyCreatedAt: '2026-12-21T05:00:00.000Z' })
  submit()
  await flush()
  expect(host.querySelector('tbody')?.textContent).toContain('更新')
  expect(host.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-21T05:00:00.000Z')
})

it('回复响应缺少时间时复用列表读取', async () => {
  await mount([row('车辆一')])
  buttons('回复', host).click()
  await flush()
  enter('补全结果')
  await flush()
  api.mockResolvedValueOnce({ replyContent: '补全结果' })
  api.mockResolvedValueOnce({ items: [row('车辆一', 'PUBLISHED', '补全结果')], total: 1 })
  submit()
  await flush()
  expect(api).toHaveBeenCalledTimes(3)
  expect(host.querySelector('tbody')?.textContent).toContain('补全结果')
  expect(host.querySelector('time')?.getAttribute('datetime')).toBe(date)
})

it('回复已保存但刷新失败时保留服务器确认的正文和时间，重开使用新值', async () => {
  await mount([row('车辆一', 'PUBLISHED', '旧回复')])
  let finishQuery!: (value: unknown) => void
  api.mockImplementationOnce(() => new Promise((resolve) => { finishQuery = resolve }))
  buttons('查询', host).click()
  buttons('编辑回复', host).click()
  await flush()
  enter('新回复')
  await flush()
  const newDate = '2026-12-21T05:00:00.000Z'
  api.mockResolvedValueOnce({ replyContent: '新回复', replyCreatedAt: newDate })
  api.mockRejectedValueOnce(new Error('刷新失败'))
  submit()
  await flush()
  finishQuery({ items: [row('车辆一', 'PUBLISHED', '旧回复')], total: 1 })
  await flush()
  expect(host.querySelector('tbody')?.textContent).toContain('新回复')
  expect(host.querySelector('time')?.getAttribute('datetime')).toBe(newDate)
  expect(document.body.textContent).toContain('回复已保存，评价列表刷新失败')
  buttons('编辑回复', host).click()
  await flush()
  expect(textArea().value).toBe('新回复')
})

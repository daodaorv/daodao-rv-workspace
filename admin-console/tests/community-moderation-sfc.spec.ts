import { createApp, nextTick, type Component } from 'vue'
import { afterEach, expect, it, vi } from 'vitest'
import Posts from '@/modules/community/pages/CommunityPostsPage.vue'
import Reports from '@/modules/community/pages/CommunityReportsPage.vue'

const api = vi.hoisted(() => ({
  fetchAdminCommunityPosts: vi.fn(), fetchAdminCommunityPostDetail: vi.fn(),
  fetchAdminCommunityComments: vi.fn(), fetchAdminCommunityReports: vi.fn(),
  handleAdminCommunityReport: vi.fn(), reviewAdminCommunityComment: vi.fn(),
  reviewAdminCommunityPost: vi.fn(), setAdminCommunityFeatured: vi.fn(),
  previewCommunityImages: vi.fn(async () => [])
}))
const auth = vi.hoisted(() => ({ token: 'staff', hasPermission: vi.fn(() => true) }))
vi.mock('@/api/community', () => api)
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))

const unmount: Array<() => void> = []
afterEach(() => {
  unmount.splice(0).forEach(close => close())
  vi.clearAllMocks()
  auth.hasPermission.mockReturnValue(true)
})

// Run the compiled SFC setup and lifecycle with the real list normalizers, without rendering Element Plus.
function mount(page: Component) {
  const app = createApp({ ...page, render: () => null })
  const vm = app.mount(document.createElement('div'))
  unmount.push(() => app.unmount())
  return (vm.$ as unknown as { setupState: Record<string, any> }).setupState
}
const comment = { id: 'c', status: 'PUBLISHED', checkStatus: 'PASSED', checkVersion: 1 }
const post = { id: 'p', status: 'PUBLISHED', checkStatus: 'PASSED', mediaStatus: 'ready', images: [], isFeatured: false }
const pagination = { current: 1, pageSize: 20, total: 1, pages: 1 }
const report = { id: 'r', targetId: 'c', targetType: 'comment', status: 'pending', target: { comment } }
const flush = async () => { await new Promise(resolve => setTimeout(resolve, 0)); await nextTick() }

it.each([
  ['posts', 'fetchAdminCommunityPosts', 'statusFilter', 'handleFilterChange', 'PUBLISHED'],
  ['comments', 'fetchAdminCommunityComments', 'commentStatus', 'handleCommentFilterChange', 'HIDDEN'],
  ['reports', 'fetchAdminCommunityReports', 'reportStatus', 'handleReportFilterChange', 'handled']
] as const)('%s 筛选切换后迟到列表不能覆盖新结果', async (key, request, filter, change, status) => {
  let finish!: (value: unknown) => void
  api.fetchAdminCommunityComments.mockResolvedValue({ comments: [], pagination })
  api.fetchAdminCommunityReports.mockResolvedValue({ reports: [], pagination })
  api[request].mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    .mockResolvedValue({ [key]: [{ id: 'new', status }], pagination })
  const state = mount(key === 'posts' ? Posts : Reports)
  state[filter] = status
  state[change]()
  await flush()
  finish({ [key]: [{ id: 'old' }], pagination: { ...pagination, total: 99 } })
  await flush()
  expect(api[request]).toHaveBeenLastCalledWith(expect.objectContaining({ status }))
  expect(state[key].map((item: { id: string }) => item.id)).toEqual(['new'])
  expect(state[key === 'posts' ? 'pagination' : key === 'comments' ? 'commentPagination' : 'reportPagination'].total).toBe(1)
})

it('精选响应省略评论时仍保留详情，列表不带入详情评论', async () => {
  api.fetchAdminCommunityPosts.mockResolvedValue({ posts: [post], pagination })
  api.fetchAdminCommunityPostDetail.mockResolvedValue({ ...post, comments: [comment] })
  api.setAdminCommunityFeatured.mockResolvedValue({ post: { ...post, isFeatured: true } })
  const state = mount(Posts)
  await flush()
  await state.loadDetail(state.posts[0])
  await state.toggleFeatured(true)
  expect(state.selectedPost.isFeatured).toBe(true)
  expect(state.posts[0].isFeatured).toBe(true)
  api.setAdminCommunityFeatured.mockResolvedValue({ post: { ...post, id: 'other', isFeatured: false } })
  await state.toggleFeatured(false)
  expect(state.selectedPost.isFeatured).toBe(true)
  expect(state.posts[0].isFeatured).toBe(true)
  expect(state.selectedPost.comments).toMatchObject([comment])
  expect(state.posts[0].comments ?? []).toEqual([])
  expect(state.canHideComment(state.selectedPost.comments[0])).toBe(true)
  for (const checkVersion of [undefined, 0, 1.5, '1']) {
    expect(state.canHideComment({ ...comment, checkVersion })).toBe(false)
  }
  auth.hasPermission.mockReturnValue(false)
  expect(state.canHideComment(comment)).toBe(false)
})

it('评论治理和举报隐藏均拒绝缺失版本、错误目标与越权', async () => {
  api.fetchAdminCommunityComments.mockResolvedValue({ comments: [comment], pagination })
  api.fetchAdminCommunityReports.mockResolvedValue({ reports: [report], pagination })
  api.handleAdminCommunityReport.mockResolvedValue({})
  const state = mount(Reports)
  await flush()
  expect(state.canHideComment(state.comments[0])).toBe(true)
  for (const patch of [{ checkVersion: undefined }, { checkVersion: 0 }, { checkStatus: 'REVIEW' }, { status: 'HIDDEN' }]) {
    expect(state.canHideComment({ ...comment, ...patch })).toBe(false)
    state.reports = [{ ...report, target: { comment: { ...comment, ...patch } } }]
    await state.handleReport('r', 'hide_comment')
  }
  state.reports = [{ ...report, targetId: 'other' }]
  await state.handleReport('r', 'hide_comment')
  auth.hasPermission.mockReturnValue(false)
  state.reports = [report]
  await state.handleReport('r', 'hide_comment')
  expect(api.handleAdminCommunityReport).not.toHaveBeenCalled()
  auth.hasPermission.mockReturnValue(true)
  await state.handleReport('r', 'hide_comment')
  expect(api.handleAdminCommunityReport).toHaveBeenCalledTimes(1)
})

it('真实列表归一化按编号关联版本，不借用其他目标的通过态', async () => {
  const other = { ...comment, id: 'other', checkVersion: 0 }
  api.fetchAdminCommunityComments.mockResolvedValue({ comments: [other, comment], pagination })
  api.fetchAdminCommunityReports.mockResolvedValue({ reports: [
    { ...report, id: 'wrong', targetId: 'other' },
    { ...report, id: 'space', targetId: ' c' },
    { ...report, id: 'empty', target: {} },
    { ...report, id: 'zero', targetId: 'other', target: { comment: other } },
    report
  ], pagination })
  const state = mount(Reports)
  await flush()
  expect(state.comments.map(state.canHideComment)).toEqual([false, true])
  expect(state.reports.map(state.canHideReportedComment)).toEqual([false, false, false, false, true])
})

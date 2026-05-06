import { beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.fn<typeof fetch>()

vi.stubGlobal('fetch', fetchMock)

function createSuccessPayload<T>(data: T) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      code: 0,
      message: 'success',
      data
    })
  } as Response
}

describe('help api', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem(
      'daodao-admin-auth',
      JSON.stringify({
        token: 'token-help'
      })
    )
  })

  it('requests help categories, articles, detail and updates', async () => {
    const {
      fetchAdminHelpArticleDetail,
      fetchAdminHelpArticles,
      fetchAdminHelpCategories,
      updateAdminHelpArticle,
      updateAdminHelpCategory
    } = await import('@/api/help')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ categories: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ articles: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'help/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'help/1', title: '新标题' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'cat/1', name: '协议' }))

    await fetchAdminHelpCategories({
      keyword: ' 协议 ',
      status: ' active '
    })
    await fetchAdminHelpArticles({
      categoryId: ' cat/1 ',
      status: ' published ',
      keyword: ' 退款 ',
      page: '2' as any,
      pageSize: '20' as any
    })
    await fetchAdminHelpArticleDetail(' help/1 ')
    await updateAdminHelpArticle(' help/1 ', {
      categoryId: ' cat/1 ',
      title: ' 新标题 ',
      summary: ' 新摘要 ',
      content: ' 新正文 ',
      isHot: false,
      status: 'published',
      sort: 0
    })
    await updateAdminHelpCategory(' cat/1 ', {
      name: ' 协议 ',
      icon: ' shield ',
      active: false,
      sort: 0
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/help/categories?keyword=%E5%8D%8F%E8%AE%AE&status=active'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/help/articles?categoryId=cat%2F1&status=published&keyword=%E9%80%80%E6%AC%BE&page=2&pageSize=20'
    )
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/help/articles/help%2F1')
    expect(fetchMock.mock.calls[3]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/help/articles/help%2F1')
    expect(fetchMock.mock.calls[3]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[3]?.[1]?.body).toBe(
      JSON.stringify({
        categoryId: 'cat/1',
        title: '新标题',
        summary: '新摘要',
        content: '新正文',
        isHot: false,
        status: 'published',
        sort: 0
      })
    )
    expect(fetchMock.mock.calls[4]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/help/categories/cat%2F1')
    expect(fetchMock.mock.calls[4]?.[1]?.body).toBe(
      JSON.stringify({
        name: '协议',
        icon: 'shield',
        sort: 0,
        active: false
      })
    )

    const headers = new Headers(fetchMock.mock.calls[4]?.[1]?.headers)
    expect(headers.get('authorization')).toBe('Bearer token-help')
  })

  it('omits empty help list filters before request', async () => {
    const { fetchAdminHelpArticles, fetchAdminHelpCategories } = await import('@/api/help')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ categories: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ articles: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))

    await fetchAdminHelpCategories({
      keyword: '   ',
      status: 'all'
    })
    await fetchAdminHelpArticles({
      categoryId: 'all',
      status: 'all',
      keyword: '',
      page: 0,
      pageSize: 'bad' as any
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/help/categories')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/help/articles')
  })

  it('rejects malformed help params before request', async () => {
    const {
      fetchAdminHelpArticleDetail,
      updateAdminHelpArticle,
      updateAdminHelpCategory
    } = await import('@/api/help')

    expect(() => fetchAdminHelpArticleDetail('   ')).toThrow('articleId is required')
    expect(() => updateAdminHelpArticle('   ', { title: '标题' })).toThrow('articleId is required')
    expect(() => updateAdminHelpArticle('help_001', {})).toThrow('help article update payload is required')
    expect(() => updateAdminHelpArticle('help_001', { status: 'deleted' as any })).toThrow(
      'status must be published or hidden'
    )
    expect(() => updateAdminHelpCategory('   ', { name: '分类' })).toThrow('categoryId is required')
    expect(() => updateAdminHelpCategory('category_001', {})).toThrow('help category update payload is required')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

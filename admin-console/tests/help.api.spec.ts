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
const richText = (text: string) => ({ schema: 'daodaorv.rich-content' as const, version: 1 as const, nodes: [{ type: 'paragraph' as const, html: `<p>${text.trim()}</p>` }], assets: [] })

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
      richContent: richText('新正文'),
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
        richContent: richText('新正文'),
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

  it('requests help article create/delete, agreement versions and feedback tickets', async () => {
    const {
      createAdminAgreementVersion,
      createAdminHelpArticle,
      deleteAdminHelpArticle,
      fetchAdminAgreementVersions,
      fetchAdminFeedbackTickets,
      updateAdminAgreementVersion,
      fetchAdminFeedbackTicketDetail,
      updateAdminFeedbackTicket
    } = await import('@/api/help')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'help/2' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'help/2', deleted: true }))
      .mockResolvedValueOnce(createSuccessPayload({ agreements: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'agreement/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'agreement/1', status: 'published' }))
      .mockResolvedValueOnce(createSuccessPayload({ tickets: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'ticket/1', records: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'ticket/1', status: 'waiting_user' }))

    await createAdminHelpArticle({
      id: ' help_002 ',
      categoryId: ' cat/1 ',
      title: ' 新文章 ',
      summary: ' 摘要 ',
      richContent: richText('正文'),
      isHot: true,
      status: 'hidden',
      sort: '3' as any
    })
    await deleteAdminHelpArticle(' help/2 ')
    await fetchAdminAgreementVersions({ type: ' user_terms ', status: ' published ', keyword: ' 协议 ', page: '2' as any, pageSize: '10' as any })
    await createAdminAgreementVersion({
      type: ' user_terms ',
      version: ' v2026.05 ',
      title: ' 用户协议 ',
      summary: ' 摘要 ',
      content: ' 协议正文 ',
      status: 'published',
      effectiveAt: '2026-05-10T00:00:00.000Z'
    })
    await updateAdminAgreementVersion(' agreement/1 ', {
      title: ' 新用户协议 ',
      summary: '',
      content: ' 新正文 ',
      status: 'archived',
      effectiveAt: null
    })
    await fetchAdminFeedbackTickets({ status: ' pending ', priority: ' high ', category: ' help_article ', keyword: ' 退款 ', page: '3' as any, pageSize: '20' as any })
    await fetchAdminFeedbackTicketDetail(' ticket/1 ')
    await updateAdminFeedbackTicket(' ticket/1 ', {
      status: 'waiting_user',
      priority: 'urgent',
      assigneeId: ' admin/1 ',
      handleRemark: ' 已处理 ',
      tags: [' 押金 ', ' 取还车 '],
      linkedOrderId: ' order/1 ',
      linkedVehicleId: ' vehicle/1 ',
      linkedAftersaleId: ' aftersale/1 ',
      quickReplyId: ' deposit_explained '
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/help/articles')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual(
      {
        id: 'help_002',
        categoryId: 'cat/1',
        title: '新文章',
        summary: '摘要',
        richContent: richText('正文'),
        isHot: true,
        status: 'hidden',
        sort: 3
      }
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/help/articles/help%2F2')
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('DELETE')
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/help/agreements?type=user_terms&status=published&keyword=%E5%8D%8F%E8%AE%AE&page=2&pageSize=10'
    )
    expect(fetchMock.mock.calls[3]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/help/agreements')
    expect(fetchMock.mock.calls[3]?.[1]?.method).toBe('POST')
    expect(JSON.parse(String(fetchMock.mock.calls[3]?.[1]?.body))).toEqual(
      {
        type: 'user_terms',
        version: 'v2026.05',
        title: '用户协议',
        summary: '摘要',
        content: '协议正文',
        status: 'published',
        effectiveAt: '2026-05-10T00:00:00.000Z'
      }
    )
    expect(fetchMock.mock.calls[4]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/help/agreements/agreement%2F1')
    expect(fetchMock.mock.calls[4]?.[1]?.method).toBe('PATCH')
    expect(JSON.parse(String(fetchMock.mock.calls[4]?.[1]?.body))).toEqual({ title: '新用户协议', content: '新正文', status: 'archived', effectiveAt: null })
    expect(fetchMock.mock.calls[5]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/help/feedback?status=pending&priority=high&category=help_article&keyword=%E9%80%80%E6%AC%BE&page=3&pageSize=20'
    )
    expect(fetchMock.mock.calls[6]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/help/feedback/ticket%2F1')
    expect(fetchMock.mock.calls[6]?.[1]?.method).toBe('GET')
    expect(fetchMock.mock.calls[7]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/help/feedback/ticket%2F1')
    expect(fetchMock.mock.calls[7]?.[1]?.method).toBe('PATCH')
    expect(JSON.parse(String(fetchMock.mock.calls[7]?.[1]?.body))).toEqual(
      {
        status: 'waiting_user',
        priority: 'urgent',
        assigneeId: 'admin/1',
        handleRemark: '已处理',
        tags: ['押金', '取还车'],
        linkedOrderId: 'order/1',
        linkedVehicleId: 'vehicle/1',
        linkedAftersaleId: 'aftersale/1',
        quickReplyId: 'deposit_explained'
      }
    )
  })

  it('rejects malformed agreement and feedback params before request', async () => {
    const {
      createAdminAgreementVersion,
      createAdminHelpArticle,
      deleteAdminHelpArticle,
      updateAdminAgreementVersion,
      fetchAdminFeedbackTicketDetail,
      updateAdminFeedbackTicket
    } = await import('@/api/help')

    expect(() => createAdminHelpArticle({ categoryId: '', title: '标题', summary: '摘要', richContent: richText('正文') })).toThrow('categoryId is required')
    expect(() => deleteAdminHelpArticle('   ')).toThrow('articleId is required')
    expect(() => createAdminAgreementVersion({ type: ' ', version: 'v1', title: '标题', content: '正文' })).toThrow('type is required')
    expect(() => updateAdminAgreementVersion('agreement_001', {})).toThrow('agreement version update payload is required')
    expect(() => updateAdminAgreementVersion('   ', { title: '标题' })).toThrow('agreementId is required')
    expect(() => fetchAdminFeedbackTicketDetail('   ')).toThrow('ticketId is required')
    expect(() => updateAdminFeedbackTicket('ticket_001', {})).toThrow('feedback ticket update payload is required')
    expect(() => updateAdminFeedbackTicket('   ', { status: 'resolved' })).toThrow('ticketId is required')
    expect(() => updateAdminFeedbackTicket('ticket_001', { status: 'resolved', tags: '押金' as any })).toThrow('tags must be an array')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.fn<typeof fetch>()
vi.stubGlobal('fetch', fetchMock)
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ code: 0, message: 'success', data }) }) as Response

describe('unified reception api', () => {
  beforeEach(() => { fetchMock.mockReset(); localStorage.clear(); localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: 'reception-token' })) })

  it('maps list, detail, reply, inquiry and close to the admin conversation contract', async () => {
    const api = await import('@/api/conversations')
    fetchMock
      .mockResolvedValueOnce(ok({ conversations: [], pagination: { current: 1, pageSize: 50, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(ok({ id: 'conversation/1' }))
      .mockResolvedValueOnce(ok({ id: 'message/1' }))
      .mockResolvedValueOnce(ok({ id: 'inquiry/1' }))
      .mockResolvedValueOnce(ok({ id: 'conversation/1', status: 'closed' }))

    await api.fetchAdminConversations({ status: 'open', channel: ' manual ', keyword: ' 国庆 ', page: 1, pageSize: 50 })
    await api.fetchAdminConversationDetail(' conversation/1 ')
    await api.replyAdminConversation('conversation/1', ' 已收到 ', 'test-request-01')
    await api.updateAdminConversationInquiry('conversation/1', { status: 'confirmed', summary: '五天行程', details: { city: '杭州' } })
    await api.closeAdminConversation('conversation/1', ' 演示完成 ')

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/conversations?status=open&channel=manual&keyword=%E5%9B%BD%E5%BA%86&page=1&pageSize=50')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/conversations/conversation%2F1')
    expect(fetchMock.mock.calls[2]?.[1]).toMatchObject({ method: 'POST', body: JSON.stringify({ content: '已收到', requestId:'test-request-01' }) })
    expect(fetchMock.mock.calls[3]?.[1]).toMatchObject({ method: 'PATCH' })
    expect(fetchMock.mock.calls[4]?.[1]).toMatchObject({ method: 'POST', body: JSON.stringify({ reason: '演示完成' }) })
  })

  it('rejects empty identifiers and reply content before network access', async () => {
    const api = await import('@/api/conversations')
    expect(() => api.fetchAdminConversationDetail(' ')).toThrow('conversationId is required')
    expect(() => api.replyAdminConversation('conversation-1', ' ')).toThrow('reply content is required')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

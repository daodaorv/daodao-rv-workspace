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

describe('community api', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem(
      'daodao-admin-auth',
      JSON.stringify({
        token: 'token-community'
      })
    )
  })

  it('requests community post filters, details and review updates', async () => {
    const {
      fetchAdminCommunityPostDetail,
      fetchAdminCommunityPosts,
      reviewAdminCommunityPost
    } = await import('@/api/community')

    fetchMock
      .mockResolvedValueOnce(
        createSuccessPayload({
          posts: [],
          pagination: {
            current: 1,
            pageSize: 20,
            total: 0,
            pages: 0
          }
        })
      )
      .mockResolvedValueOnce(createSuccessPayload({ id: 'post/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ post: { id: 'post/1', status: 'PUBLISHED' }, action: 'approve' }))

    await fetchAdminCommunityPosts({
      status: ' PENDING ',
      type: ' GUIDE ',
      keyword: ' 攻略 ',
      page: '2' as any,
      pageSize: '20' as any
    })
    await fetchAdminCommunityPostDetail(' post/1 ')
    await reviewAdminCommunityPost({
      postId: ' post/1 ',
      action: 'approve',
      remark: ' Approved ',
      isFeatured: true
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/community/posts?status=PENDING&type=GUIDE&keyword=%E6%94%BB%E7%95%A5&page=2&pageSize=20'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/community/posts/post%2F1')
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/community/posts/post%2F1/review'
    )
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(
      JSON.stringify({
        action: 'approve',
        remark: 'Approved',
        isFeatured: true
      })
    )

    const headers = new Headers(fetchMock.mock.calls[2]?.[1]?.headers)
    expect(headers.get('authorization')).toBe('Bearer token-community')
  })

  it('normalizes empty community post list query params before request', async () => {
    const { fetchAdminCommunityPosts } = await import('@/api/community')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        posts: [],
        pagination: {
          current: 1,
          pageSize: 20,
          total: 0,
          pages: 0
        }
      })
    )

    await fetchAdminCommunityPosts({
      status: '   ',
      type: '   ',
      keyword: '   ',
      page: 0,
      pageSize: 'abc' as any
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/community/posts')
  })

  it('rejects malformed community post path params and review actions before request', async () => {
    const {
      fetchAdminCommunityPostDetail,
      reviewAdminCommunityPost
    } = await import('@/api/community')

    await expect(Promise.resolve().then(() => fetchAdminCommunityPostDetail('  '))).rejects.toThrow('postId is required')
    await expect(
      Promise.resolve().then(() =>
        reviewAdminCommunityPost({
          postId: ''
        } as any)
      )
    ).rejects.toThrow('action is required')
    await expect(
      Promise.resolve().then(() =>
        reviewAdminCommunityPost({
          postId: 'post_001',
          action: 'delete'
        } as any)
      )
    ).rejects.toThrow('action must be approve or reject')

    expect(fetchMock).not.toHaveBeenCalled()
  })
})

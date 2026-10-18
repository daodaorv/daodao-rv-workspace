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
      'http://127.0.0.1:3201/api/admin/v1/community/posts?status=PENDING&type=GUIDE&keyword=%E6%94%BB%E7%95%A5&page=2&pageSize=20'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/community/posts/post%2F1')
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/community/posts/post%2F1/review'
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

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/community/posts')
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

  it('requests community topics and recommendation operations with sanitized payloads', async () => {
    const {
      createAdminCommunityRecommendation,
      createAdminCommunityTopic,
      deleteAdminCommunityRecommendation,
      fetchAdminCommunityRecommendations,
      fetchAdminCommunityTopics,
      updateAdminCommunityRecommendation,
      updateAdminCommunityTopic
    } = await import('@/api/community')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ topics: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'topic/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'topic/1', active: false }))
      .mockResolvedValueOnce(createSuccessPayload({ recommendations: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'rec/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'rec/1', active: false }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'rec/1', deleted: true }))

    await fetchAdminCommunityTopics({ status: ' active ', keyword: ' 自驾 ' })
    await createAdminCommunityTopic({ name: ' 自驾 ', description: ' 热门路线 ', sort: '2' as any, active: false })
    await updateAdminCommunityTopic(' topic/1 ', { description: ' 更新 ', sort: '0' as any, active: true })
    await fetchAdminCommunityRecommendations({
      status: ' inactive ',
      slot: ' home_top ',
      keyword: ' 攻略 ',
      page: '2' as any,
      pageSize: '10' as any
    })
    await createAdminCommunityRecommendation({
      slot: ' home_top ',
      postId: ' post/1 ',
      title: ' 精选 ',
      reason: ' 内容优质 ',
      sort: '1' as any,
      active: true,
      startsAt: '2026-05-10T00:00:00.000Z',
      endsAt: null
    })
    await updateAdminCommunityRecommendation(' rec/1 ', {
      slot: ' home_bottom ',
      title: ' 更新精选 ',
      reason: '',
      sort: '0' as any,
      active: false,
      startsAt: null,
      endsAt: '2026-05-11T00:00:00.000Z'
    })
    await deleteAdminCommunityRecommendation(' rec/1 ')

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/community/topics?status=active&keyword=%E8%87%AA%E9%A9%BE'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/community/topics')
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ name: '自驾', description: '热门路线', sort: 2, active: false }))
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/community/topics/topic%2F1')
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(JSON.stringify({ description: '更新', sort: 0, active: true }))
    expect(fetchMock.mock.calls[3]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/community/recommendations?status=inactive&slot=home_top&keyword=%E6%94%BB%E7%95%A5&page=2&pageSize=10'
    )
    expect(fetchMock.mock.calls[4]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/community/recommendations')
    expect(fetchMock.mock.calls[4]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[4]?.[1]?.body).toBe(
      JSON.stringify({
        slot: 'home_top',
        postId: 'post/1',
        title: '精选',
        reason: '内容优质',
        sort: 1,
        active: true,
        startsAt: '2026-05-10T00:00:00.000Z',
        endsAt: null
      })
    )
    expect(fetchMock.mock.calls[5]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/community/recommendations/rec%2F1')
    expect(fetchMock.mock.calls[5]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[5]?.[1]?.body).toBe(
      JSON.stringify({
        slot: 'home_bottom',
        title: '更新精选',
        sort: 0,
        active: false,
        startsAt: null,
        endsAt: '2026-05-11T00:00:00.000Z'
      })
    )
    expect(fetchMock.mock.calls[6]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/community/recommendations/rec%2F1')
    expect(fetchMock.mock.calls[6]?.[1]?.method).toBe('DELETE')
  })

  it('rejects malformed community topic and recommendation params before request', async () => {
    const {
      createAdminCommunityRecommendation,
      createAdminCommunityTopic,
      deleteAdminCommunityRecommendation,
      updateAdminCommunityRecommendation,
      updateAdminCommunityTopic
    } = await import('@/api/community')

    expect(() => createAdminCommunityTopic({ name: '   ' })).toThrow('name is required')
    expect(() => updateAdminCommunityTopic('  ', { name: '自驾' })).toThrow('topicId is required')
    expect(() => updateAdminCommunityTopic('topic_001', {})).toThrow('community topic update payload is required')
    expect(() => createAdminCommunityRecommendation({ slot: 'home', postId: '   ' })).toThrow('postId is required')
    expect(() => updateAdminCommunityRecommendation('  ', { active: true })).toThrow('recommendationId is required')
    expect(() => updateAdminCommunityRecommendation('rec_001', {})).toThrow('community recommendation update payload is required')
    expect(() => deleteAdminCommunityRecommendation('  ')).toThrow('recommendationId is required')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

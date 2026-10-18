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

describe('community reports api', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem(
      'daodao-admin-auth',
      JSON.stringify({
        token: 'token-community-report'
      })
    )
  })

  it('requests community comments, comment review, reports and report handling', async () => {
    const {
      fetchAdminCommunityComments,
      fetchAdminCommunityReports,
      handleAdminCommunityReport,
      reviewAdminCommunityComment
    } = await import('@/api/community')

    fetchMock
      .mockResolvedValueOnce(
        createSuccessPayload({
          comments: [],
          pagination: {
            current: 1,
            pageSize: 20,
            total: 0,
            pages: 0
          }
        })
      )
      .mockResolvedValueOnce(createSuccessPayload({ comment: { id: 'comment/1', status: 'HIDDEN' }, action: 'hide' }))
      .mockResolvedValueOnce(
        createSuccessPayload({
          reports: [],
          pagination: {
            current: 1,
            pageSize: 20,
            total: 0,
            pages: 0
          }
        })
      )
      .mockResolvedValueOnce(createSuccessPayload({ report: { id: 'report/1', status: 'handled' }, action: 'hide_comment' }))

    await fetchAdminCommunityComments({
      status: ' PUBLISHED ',
      type: ' GUIDE ',
      keyword: ' 评论 ',
      page: '2' as any,
      pageSize: '20' as any
    })
    await reviewAdminCommunityComment({
      commentId: ' comment/1 ',
      action: 'hide',
      reason: ' Sensitive '
    })
    await fetchAdminCommunityReports({
      status: ' pending ',
      targetType: ' comment ',
      reason: ' spam ',
      keyword: ' 评论 ',
      page: '3' as any,
      pageSize: '10' as any
    })
    await handleAdminCommunityReport({
      reportId: ' report/1 ',
      action: 'hide_comment',
      remark: ' Confirmed '
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/community/comments?status=PUBLISHED&type=GUIDE&keyword=%E8%AF%84%E8%AE%BA&page=2&pageSize=20'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/community/comments/comment%2F1/review'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        action: 'hide',
        reason: 'Sensitive'
      })
    )
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/community/reports?status=pending&targetType=comment&reason=spam&keyword=%E8%AF%84%E8%AE%BA&page=3&pageSize=10'
    )
    expect(fetchMock.mock.calls[3]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/community/reports/report%2F1/handle'
    )
    expect(fetchMock.mock.calls[3]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[3]?.[1]?.body).toBe(
      JSON.stringify({
        action: 'hide_comment',
        remark: 'Confirmed'
      })
    )

    const headers = new Headers(fetchMock.mock.calls[3]?.[1]?.headers)
    expect(headers.get('authorization')).toBe('Bearer token-community-report')
  })

  it('normalizes empty comment and report query params before request', async () => {
    const { fetchAdminCommunityComments, fetchAdminCommunityReports } = await import('@/api/community')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ comments: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ reports: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))

    await fetchAdminCommunityComments({
      status: '   ',
      type: '   ',
      keyword: '   ',
      page: 0,
      pageSize: 'abc' as any
    })
    await fetchAdminCommunityReports({
      status: '   ',
      targetType: '   ',
      reason: '   ',
      keyword: '   ',
      page: 0,
      pageSize: 'abc' as any
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/community/comments')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/community/reports')
  })

  it('rejects malformed path params and moderation actions before request', async () => {
    const {
      handleAdminCommunityReport,
      reviewAdminCommunityComment
    } = await import('@/api/community')

    await expect(
      Promise.resolve().then(() =>
        reviewAdminCommunityComment({
          commentId: '  ',
          action: 'hide'
        } as any)
      )
    ).rejects.toThrow('commentId is required')
    await expect(
      Promise.resolve().then(() =>
        reviewAdminCommunityComment({
          commentId: 'comment_001',
          action: 'delete'
        } as any)
      )
    ).rejects.toThrow('action must be hide or restore')
    await expect(
      Promise.resolve().then(() =>
        handleAdminCommunityReport({
          reportId: '',
          action: 'resolve'
        } as any)
      )
    ).rejects.toThrow('reportId is required')
    await expect(
      Promise.resolve().then(() =>
        handleAdminCommunityReport({
          reportId: 'report_001',
          action: 'delete'
        } as any)
      )
    ).rejects.toThrow('action must be resolve, reject, hide_comment, or take_down_post')

    expect(fetchMock).not.toHaveBeenCalled()
  })
})

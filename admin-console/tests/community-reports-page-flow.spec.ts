import { describe, expect, it } from 'vitest'
import {
  buildCommunityCommentReviewPlan,
  buildCommunityReportHandlePlan,
  evaluateCommunityReportsLoad,
  normalizeCommunityCommentModerationListPayload,
  normalizeCommunityModerationFilter,
  normalizeCommunityReportListPayload
} from '@/modules/community/community-reports-page-logic'

const fallbackPagination = {
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
}

describe('community reports page flow', () => {
  it('guards duplicate loads and normalizes filters', () => {
    expect(evaluateCommunityReportsLoad({ loading: true })).toEqual({ status: 'busy' })
    expect(evaluateCommunityReportsLoad({ loading: false })).toEqual({ status: 'ready' })
    expect(normalizeCommunityModerationFilter(' pending ')).toBe('pending')
    expect(normalizeCommunityModerationFilter('   ')).toBeUndefined()
    expect(normalizeCommunityModerationFilter(null)).toBeUndefined()
  })

  it('normalizes moderated community comments', () => {
    expect(
      normalizeCommunityCommentModerationListPayload(
        {
          comments: [
            {
              id: ' comment_001 ',
              postId: ' post_001 ',
              authorId: ' user_001 ',
              author: {
                id: ' user_001 ',
                nickname: ' 评论者 ',
                phone: ' 13800000000 '
              },
              post: {
                id: ' post_001 ',
                title: ' 帖子标题 ',
                type: ' GUIDE ',
                status: ' PUBLISHED '
              },
              content: ' 评论内容 ',
              status: ' HIDDEN ',
              checkStatus: 'PASSED',
              likeCount: 2,
              parentId: null,
              reviewedAt: ' 2026-05-05T00:00:00.000Z ',
              reviewReason: ' 敏感 ',
              createdAt: ' 2026-05-04T00:00:00.000Z '
            },
            { id: '   ' }
          ],
          pagination: {
            current: 2,
            pageSize: 10,
            total: 11,
            pages: 2
          }
        },
        fallbackPagination
      )
    ).toEqual({
      comments: [
        {
          id: 'comment_001',
          postId: 'post_001',
          authorId: 'user_001',
          author: {
            id: 'user_001',
            nickname: '评论者',
            avatar: '',
            phone: '13800000000'
          },
          post: {
            id: 'post_001',
            title: '帖子标题',
            type: 'GUIDE',
            status: 'PUBLISHED'
          },
          content: '评论内容',
          status: 'HIDDEN',
          checkStatus: 'PASSED',
          likeCount: 2,
          parentId: null,
          reviewedAt: '2026-05-05T00:00:00.000Z',
          reviewReason: '敏感',
          createdAt: '2026-05-04T00:00:00.000Z'
        }
      ],
      pagination: {
        current: 2,
        pageSize: 10,
        total: 11,
        pages: 2
      }
    })
  })

  it('normalizes community report list payloads', () => {
    expect(
      normalizeCommunityReportListPayload(
        {
          reports: [
            {
              id: ' report_001 ',
              targetType: ' comment ',
              targetId: ' comment_001 ',
              reason: ' spam ',
              description: ' 广告 ',
              status: ' pending ',
              reporter: {
                id: ' user_001 ',
                nickname: ' 举报人 ',
                phone: ' 13800000000 '
              },
              target: {
                comment: {
                  id: ' comment_001 ',
                  content: ' 被举报评论 ',
                  status: ' PUBLISHED '
                },
                post: {
                  id: ' post_001 ',
                  title: ' 关联帖子 ',
                  status: ' PUBLISHED '
                }
              },
              handledAt: '',
              handledRemark: '   ',
              createdAt: ' 2026-05-05T00:00:00.000Z '
            },
            { id: '' }
          ],
          pagination: {}
        },
        fallbackPagination
      )
    ).toEqual({
      reports: [
        {
          id: 'report_001',
          reporterId: '',
          targetType: 'comment',
          targetId: 'comment_001',
          reason: 'spam',
          description: '广告',
          status: 'pending',
          handledAction: '',
          reporter: {
            id: 'user_001',
            nickname: '举报人',
            avatar: '',
            phone: '13800000000'
          },
          handler: null,
          target: {
            comment: {
              id: 'comment_001',
              content: '被举报评论',
              status: 'PUBLISHED'
            },
            post: {
              id: 'post_001',
              title: '关联帖子',
              type: '',
              status: 'PUBLISHED'
            }
          },
          handledAt: null,
          handledRemark: '',
          createdAt: '2026-05-05T00:00:00.000Z'
        }
      ],
      pagination: {
        current: 1,
        pageSize: 20,
        total: 1,
        pages: 0
      }
    })
  })

  it('builds guarded comment review plans', () => {
    expect(
      buildCommunityCommentReviewPlan({
        activeCommentId: 'comment_001',
        commentId: 'comment_001',
        action: 'hide'
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildCommunityCommentReviewPlan({
        activeCommentId: '',
        commentId: '',
        action: 'hide'
      })
    ).toEqual({ status: 'invalid', message: 'missing comment id' })
    expect(
      buildCommunityCommentReviewPlan({
        activeCommentId: '',
        commentId: 'comment_001',
        action: 'delete'
      })
    ).toEqual({ status: 'invalid', message: 'invalid comment review action' })
    expect(
      buildCommunityCommentReviewPlan({
        activeCommentId: '',
        commentId: ' comment_001 ',
        action: ' hide ',
        reason: ' Sensitive '
      })
    ).toEqual({
      status: 'ready',
      commentId: 'comment_001',
      payload: {
        commentId: 'comment_001',
        action: 'hide',
        reason: 'Sensitive'
      }
    })
  })

  it('builds guarded report handle plans', () => {
    expect(
      buildCommunityReportHandlePlan({
        activeReportId: 'report_001',
        reportId: 'report_001',
        action: 'resolve'
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildCommunityReportHandlePlan({
        activeReportId: '',
        reportId: '',
        action: 'resolve'
      })
    ).toEqual({ status: 'invalid', message: 'missing report id' })
    expect(
      buildCommunityReportHandlePlan({
        activeReportId: '',
        reportId: 'report_001',
        action: 'delete'
      })
    ).toEqual({ status: 'invalid', message: 'invalid report handle action' })
    expect(
      buildCommunityReportHandlePlan({
        activeReportId: '',
        reportId: ' report_001 ',
        action: ' hide_comment ',
        remark: ' Confirmed '
      })
    ).toEqual({
      status: 'ready',
      reportId: 'report_001',
      payload: {
        reportId: 'report_001',
        action: 'hide_comment',
        remark: 'Confirmed'
      }
    })
  })
})

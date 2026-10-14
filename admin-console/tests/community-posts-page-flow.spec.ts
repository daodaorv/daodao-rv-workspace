import { describe, expect, it } from 'vitest'
import {
  buildCommunityPostReviewPlan,
  evaluateCommunityPostsLoad,
  normalizeCommunityCommentPayload,
  normalizeCommunityPostFilter,
  normalizeCommunityPostListPayload,
  normalizeCommunityPostPayload
} from '@/modules/community/community-posts-page-logic'

const fallbackPagination = {
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
}

describe('community posts page flow', () => {
  it('guards duplicate loads and normalizes filters', () => {
    expect(evaluateCommunityPostsLoad({ loading: true })).toEqual({ status: 'busy' })
    expect(evaluateCommunityPostsLoad({ loading: false })).toEqual({ status: 'ready' })
    expect(normalizeCommunityPostFilter(' PENDING ')).toBe('PENDING')
    expect(normalizeCommunityPostFilter('   ')).toBeUndefined()
    expect(normalizeCommunityPostFilter(null)).toBeUndefined()
  })

  it('normalizes community post list and detail payloads', () => {
    expect(
      normalizeCommunityPostListPayload(
        {
          posts: [
            {
              id: ' post_001 ',
              authorId: ' user_001 ',
              author: {
                id: ' user_001 ',
                nickname: ' 作者 ',
                phone: ' 13800000000 '
              },
              type: ' GUIDE ',
              status: ' PENDING ',
              title: ' 攻略帖 ',
              richContent: { schema: 'daodaorv.rich-content', version: 1, nodes: [{ type: 'paragraph', html: '<p>内容</p>' }], assets: [] },
              images: [' img ', 1],
              tags: [' tag ', ''],
              location: ' 杭州 ',
              viewCount: 3,
              likeCount: 2,
              commentCount: 1,
              favoriteCount: 0,
              isFeatured: true,
              comments: [
                {
                  id: ' comment_001 ',
                  postId: ' post_001 ',
                  authorId: ' user_001 ',
                  author: { id: ' user_001 ', nickname: ' 作者 ' },
                  content: ' 评论 ',
                  likeCount: 1,
                  createdAt: ' 2026-05-05T00:00:00.000Z '
                }
              ],
              createdAt: ' 2026-05-05T00:00:00.000Z '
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
      posts: [
        {
          id: 'post_001',
          authorId: 'user_001',
          author: {
            id: 'user_001',
            nickname: '作者',
            avatar: '',
            phone: '13800000000'
          },
          type: 'GUIDE',
          status: 'PENDING',
          title: '攻略帖',
          richContent: { schema: 'daodaorv.rich-content', version: 1, nodes: [{ type: 'paragraph', html: '<p>内容</p>' }], assets: [] },
          displayContent: '内容',
          images: ['img'],
          tags: ['tag'],
          location: '杭州',
          relatedProduct: null,
          viewCount: 3,
          likeCount: 2,
          commentCount: 1,
          favoriteCount: 0,
          isFeatured: true,
          comments: [
            {
              id: 'comment_001',
              postId: 'post_001',
              authorId: 'user_001',
              author: {
                id: 'user_001',
                nickname: '作者',
                avatar: '',
                phone: ''
              },
              content: '评论',
              likeCount: 1,
              parentId: null,
              createdAt: '2026-05-05T00:00:00.000Z'
            }
          ],
          createdAt: '2026-05-05T00:00:00.000Z',
          updatedAt: ''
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

  it('defaults malformed lists and comments to safe values', () => {
    expect(
      normalizeCommunityPostListPayload(
        {
          posts: null,
          pagination: {}
        },
        fallbackPagination
      )
    ).toEqual({
      posts: [],
      pagination: fallbackPagination
    })

    expect(
      normalizeCommunityCommentPayload({
        id: 123,
        author: null,
        content: ' comment ',
        likeCount: Number.NaN
      })
    ).toMatchObject({
      id: '',
      author: {
        id: '',
        nickname: '',
        avatar: '',
        phone: ''
      },
      content: 'comment',
      likeCount: 0
    })

    expect(normalizeCommunityPostPayload({ id: 123, title: ' post ', comments: 'bad' })).toMatchObject({
      id: '',
      title: 'post',
      comments: []
    })
  })

  it('builds guarded community review plans', () => {
    expect(
      buildCommunityPostReviewPlan({
        activePostId: 'post_001',
        postId: 'post_001',
        action: 'approve'
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildCommunityPostReviewPlan({
        activePostId: '',
        postId: '',
        action: 'approve'
      })
    ).toEqual({ status: 'invalid', message: 'missing post id' })
    expect(
      buildCommunityPostReviewPlan({
        activePostId: '',
        postId: 'post_001',
        action: 'delete'
      })
    ).toEqual({ status: 'invalid', message: 'invalid review action' })
    expect(
      buildCommunityPostReviewPlan({
        activePostId: '',
        postId: ' post_001 ',
        action: ' approve ',
        remark: ' Approved ',
        isFeatured: true
      })
    ).toEqual({
      status: 'ready',
      postId: 'post_001',
      payload: {
        postId: 'post_001',
        action: 'approve',
        remark: 'Approved',
        isFeatured: true
      }
    })
  })
})

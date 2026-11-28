import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerToken = ''
let customerAccountId = ''

const TEST_POST_ID = 'post_admin_report_contract'
const TEST_COMMENT_ID = 'comment_admin_report_contract'

async function login(phone: string, password = 'Passw0rd!') {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: {
      phone,
      password
    }
  })

  expect(response.statusCode).toBe(200)
  const payload = response.json()
  expect(payload.code).toBe(0)
  return payload.data.token as string
}

async function cleanupCommunityReportFixture() {
  try {
    await prisma.$executeRawUnsafe("DELETE FROM `CommunityReport` WHERE `targetId` = ? OR `targetId` = ?", TEST_COMMENT_ID, TEST_POST_ID)
  } catch {
    // The table is introduced by this node; red tests should still reach missing endpoint failures.
  }

  await prisma.communityComment.deleteMany({
    where: {
      OR: [
        { id: TEST_COMMENT_ID },
        { postId: TEST_POST_ID }
      ]
    }
  })
  await prisma.communityPostFavorite.deleteMany({ where: { postId: TEST_POST_ID } })
  await prisma.communityPostLike.deleteMany({ where: { postId: TEST_POST_ID } })
  await prisma.communityPost.deleteMany({ where: { id: TEST_POST_ID } })
}

async function resetCommunityReportFixture() {
  await cleanupCommunityReportFixture()

  await prisma.communityPost.create({
    data: {
      id: TEST_POST_ID,
      authorId: customerAccountId,
      type: 'GUIDE',
      status: 'PUBLISHED',
      title: 'admin community report contract post',
      richContent: 'admin community report contract content',
      images: ['https://example.com/community/admin-report.jpg'],
      tags: ['report', 'contract'],
      location: '杭州',
      relatedProduct: {
        id: 'vehicle_001',
        type: 'rental',
        name: '依维柯欧胜 C 型房车'
      },
      viewCount: 3,
      likeCount: 1,
      commentCount: 1,
      favoriteCount: 0,
      isFeatured: false
    }
  })

  await prisma.communityComment.create({
    data: {
      id: TEST_COMMENT_ID,
      postId: TEST_POST_ID,
      authorId: customerAccountId,
      content: 'admin community report contract comment'
    }
  })
}

async function createCommentReport() {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/community/reports',
    headers: {
      authorization: `Bearer ${customerToken}`
    },
    payload: {
      targetType: 'comment',
      targetId: TEST_COMMENT_ID,
      reason: 'spam',
      description: '重复广告内容'
    }
  })

  expect(response.statusCode).toBe(200)
  expect(response.json()).toMatchObject({
    code: 0,
    data: {
      targetType: 'comment',
      targetId: TEST_COMMENT_ID,
      status: 'pending'
    }
  })

  return response.json().data.id as string
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()

  const customer = await prisma.account.findUnique({
    where: { phone: '13800000000' }
  })
  if (!customer) {
    throw new Error('required seeded customer account missing')
  }
  customerAccountId = customer.id

  adminToken = await login('13900000000')
  customerToken = await login('13800000000')
})

beforeEach(async () => {
  await resetCommunityReportFixture()
})

afterEach(async () => {
  await cleanupCommunityReportFixture()
})

afterAll(async () => {
  await cleanupCommunityReportFixture()
  await app.close()
})

describe('admin community comment report moderation contract', () => {
  it('rejects non-pc-admin access to comment and report moderation', async () => {
    const commentsResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/community/comments',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })
    expect(commentsResponse.statusCode).toBe(403)
    expect(commentsResponse.json()).toMatchObject({
      code: 403,
      message: 'pc admin permission required'
    })

    const reportsResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/community/reports',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })
    expect(reportsResponse.statusCode).toBe(403)
    expect(reportsResponse.json()).toMatchObject({
      code: 403,
      message: 'pc admin permission required'
    })
  })

  it('hides and restores comments while keeping public comment lists clean', async () => {
    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/community/comments?status=PUBLISHED&type=GUIDE&keyword=contract&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        comments: expect.arrayContaining([
          expect.objectContaining({
            id: TEST_COMMENT_ID,
            status: 'PUBLISHED',
            content: 'admin community report contract comment',
            post: expect.objectContaining({
              id: TEST_POST_ID,
              title: 'admin community report contract post'
            }),
            author: expect.objectContaining({
              id: customerAccountId,
              phone: '13800000000'
            })
          })
        ]),
        pagination: {
          current: 1,
          pageSize: 20,
          total: expect.any(Number),
          pages: expect.any(Number)
        }
      }
    })

    const hideResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/community/comments/${TEST_COMMENT_ID}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'hide',
        reason: '敏感评论'
      }
    })

    expect(hideResponse.statusCode).toBe(200)
    expect(hideResponse.json()).toMatchObject({
      code: 0,
      data: {
        action: 'hide',
        comment: {
          id: TEST_COMMENT_ID,
          status: 'HIDDEN'
        }
      }
    })

    const hiddenPublicComments = await app.inject({
      method: 'GET',
      url: `/api/v1/community/posts/${TEST_POST_ID}/comments`
    })
    expect(hiddenPublicComments.statusCode).toBe(200)
    expect(hiddenPublicComments.json().data.list).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: TEST_COMMENT_ID })])
    )

    const restoreResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/community/comments/${TEST_COMMENT_ID}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'restore',
        reason: '复核通过'
      }
    })

    expect(restoreResponse.statusCode).toBe(200)
    expect(restoreResponse.json()).toMatchObject({
      code: 0,
      data: {
        action: 'restore',
        comment: {
          id: TEST_COMMENT_ID,
          status: 'PUBLISHED'
        }
      }
    })

    const restoredPublicComments = await app.inject({
      method: 'GET',
      url: `/api/v1/community/posts/${TEST_POST_ID}/comments`
    })
    expect(restoredPublicComments.statusCode).toBe(200)
    expect(restoredPublicComments.json().data.list).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: TEST_COMMENT_ID })])
    )
  })

  it('deduplicates pending user reports for the same community target', async () => {
    await createCommentReport()
    const duplicateResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/community/reports',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        targetType: 'comment',
        targetId: TEST_COMMENT_ID,
        reason: 'spam',
        description: '重复提交'
      }
    })

    expect(duplicateResponse.statusCode).toBe(200)
    expect(duplicateResponse.json()).toMatchObject({
      code: 0,
      data: {
        targetType: 'comment',
        targetId: TEST_COMMENT_ID,
        status: 'pending',
        duplicate: true
      }
    })

    const listResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/community/reports?status=pending&targetType=comment&keyword=${TEST_COMMENT_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    const reports = listResponse.json().data.reports.filter((report: { targetId: string }) => report.targetId === TEST_COMMENT_ID)
    expect(reports).toHaveLength(1)
  })

  it('handles comment reports and can hide the target comment', async () => {
    const reportId = await createCommentReport()

    const handle = () => app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/community/reports/${reportId}/handle`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'hide_comment',
        remark: '确认违规'
      }
    })
    const attempts = await Promise.all([handle(), handle()])
    expect(attempts.map(response => response.statusCode).sort()).toEqual([200, 409])
    const handleResponse = attempts.find(response => response.statusCode === 200)!

    expect(handleResponse.statusCode).toBe(200)
    expect(handleResponse.json()).toMatchObject({
      code: 0,
      data: {
        action: 'hide_comment',
        report: {
          id: reportId,
          status: 'handled',
          handledRemark: '确认违规'
        },
        target: {
          comment: {
            id: TEST_COMMENT_ID,
            status: 'HIDDEN'
          }
        }
      }
    })

    const publicComments = await app.inject({
      method: 'GET',
      url: `/api/v1/community/posts/${TEST_POST_ID}/comments`
    })
    expect(publicComments.statusCode).toBe(200)
    expect(publicComments.json().data.list).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: TEST_COMMENT_ID })])
    )
  })

  it('handles post reports and can take down the target post', async () => {
    const reportResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/community/reports',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        targetType: 'post',
        targetId: TEST_POST_ID,
        reason: 'abuse',
        description: '违规帖子'
      }
    })

    expect(reportResponse.statusCode).toBe(200)
    const reportId = reportResponse.json().data.id as string

    const handleResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/community/reports/${reportId}/handle`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'take_down_post',
        remark: '下架违规帖子'
      }
    })

    expect(handleResponse.statusCode).toBe(200)
    expect(handleResponse.json()).toMatchObject({
      code: 0,
      data: {
        action: 'take_down_post',
        report: {
          id: reportId,
          status: 'handled'
        },
        target: {
          post: {
            id: TEST_POST_ID,
            status: 'REJECTED'
          }
        }
      }
    })

    const publicPost = await app.inject({
      method: 'GET',
      url: `/api/v1/community/posts/${TEST_POST_ID}`
    })
    expect(publicPost.statusCode).toBe(404)
  })
})


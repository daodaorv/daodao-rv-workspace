import { setupCommunityIdentity } from './fixtures/community-identity.js'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let cleanupIdentity:()=>Promise<void>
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
  const comments = await prisma.communityComment.findMany({ where: { postId: TEST_POST_ID }, select: { id: true } })
  await prisma.communityReport.deleteMany({
    where: { targetId: { in: [TEST_POST_ID, TEST_COMMENT_ID, ...comments.map(row => row.id)] } }
  })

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
      status: 'PUBLISHED',checkVersion:1,checkStatus:'PASSED',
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
      id: TEST_COMMENT_ID,status:'PUBLISHED',checkVersion:1,checkStatus:'PASSED',
      postId: TEST_POST_ID,
      authorId: customerAccountId,
      content: 'admin community report contract comment'
    }
  })
}

async function createCommentReport(targetId = TEST_COMMENT_ID) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/community/reports',
    headers: {
      authorization: `Bearer ${customerToken}`
    },
    payload: {
      targetType: 'comment',
      targetId,
      reason: 'spam',
      description: '重复广告内容'
    }
  })

  expect(response.statusCode).toBe(200)
  expect(response.json()).toMatchObject({
    code: 0,
    data: {
      targetType: 'comment',
      targetId,
      status: 'pending'
    }
  })

  return response.json().data.id as string
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  cleanupIdentity=await setupCommunityIdentity()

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
  await cleanupIdentity?.()
  await app.close()
})

describe('admin community comment report moderation contract', () => {
  it.each([false, true])('serializes report hiding with reactions and replies (child=%s)', async child => {
    const base = `/api/v1/community/posts/${TEST_POST_ID}/comments`
    const headers = { authorization: `Bearer ${customerToken}` }
    const reply = () => app.inject({ method: 'POST', url: base, headers, payload: { content: '并发回复', replyToId: TEST_COMMENT_ID } })
    const childId = (await reply()).json().data.id as string
    await prisma.communityComment.update({where:{id:childId},data:{status:'PUBLISHED',checkStatus:'PASSED'}})
    const target = child ? childId : TEST_COMMENT_ID
    const reportId = await createCommentReport(target)
    const handle = () => app.inject({ method: 'PATCH', url: `/api/admin/v1/community/reports/${reportId}/handle`,
      headers: { authorization: `Bearer ${adminToken}` }, payload: { action: 'hide_comment', remark: '确认违规' } })
    const react = (id: string, action: string) => app.inject({ method: 'POST', url: `${base}/${id}/${action}`, headers })
    const ids = [TEST_COMMENT_ID, childId]
    for (const id of ids) expect((await react(id, 'like')).statusCode).toBe(200)
    let hiding!: Promise<number>
    let competing!: Promise<number[]>
    await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM CommunityPost WHERE id = ${TEST_POST_ID} FOR UPDATE`
      hiding = handle().then(response => response.statusCode)
      // Wait for the handler to claim the report before committing a concurrent reply.
      for (let attempt = 0; ; attempt++) {
        const rows = await prisma.$queryRaw<{ id: string }[]>`SELECT id FROM CommunityReport WHERE id = ${reportId} FOR SHARE SKIP LOCKED`
        if (!rows.length) break
        if (attempt >= 100) throw new Error('举报认领超时')
        await new Promise(resolve => setTimeout(resolve, 10))
      }
      await tx.$queryRaw`SELECT id FROM CommunityComment WHERE id = ${TEST_COMMENT_ID} FOR UPDATE`
      if (child) await tx.$queryRaw`SELECT id FROM CommunityComment WHERE id = ${childId} FOR UPDATE`
      await tx.communityComment.create({ data: { id: 'report_concurrent_reply',status:'PUBLISHED',checkVersion:1,checkStatus:'PASSED', postId: TEST_POST_ID,
        parentId: TEST_COMMENT_ID, authorId: customerAccountId, content: '先提交的回复' } })
      await tx.communityPost.update({ where: { id: TEST_POST_ID }, data: { commentCount: { increment: 1 } } })
      competing = Promise.all([handle(), reply(), ...ids.flatMap(id => ['unlike', 'like'].map(action => react(id, action)))]
        .map(async request => (await request).statusCode))
    })
    const [hidden, [duplicate, posted, ...reactions]] = await Promise.all([hiding, competing])
    expect(hidden).toBe(200)
    expect(duplicate).toBe(409)
    expect(posted).toBe(child ? 200 : 400)
    expect(reactions).toEqual(child ? [200, 200, 404, 404] : [404, 404, 404, 404])
    const list = (await app.inject({ method: 'GET', url: base, headers })).json().data.list
    expect(list).toHaveLength(child ? 1 : 0)
    if (child) expect(list[0].replies.map((r: { id: string }) => r.id)).not.toContain(childId)
    for (const id of ids) {
      const row = await prisma.communityComment.findUniqueOrThrow({ where: { id } })
      expect(row.likeCount).toBe(await prisma.communityCommentLike.count({ where: { commentId: id } }))
    }
    expect(await prisma.adminAuditLog.count({ where: { targetId: reportId, action: 'community.reports.hide_comment' } })).toBe(1)
    const post = await prisma.communityPost.findUniqueOrThrow({ where: { id: TEST_POST_ID } })
    expect(post.commentCount).toBe(child?2:0)
  })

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
      message: '请使用员工账号'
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
      message: '请使用员工账号'
    })
  })

  it('hides and refuses to restore comments while keeping public comment lists clean', async () => {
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

    expect(restoreResponse.statusCode).toBe(400)
    const restoredPublicComments = await app.inject({
      method: 'GET',
      url: `/api/v1/community/posts/${TEST_POST_ID}/comments`
    })
    expect(restoredPublicComments.statusCode).toBe(200)
    expect(restoredPublicComments.json().data.list).toEqual(
      expect.not.arrayContaining([expect.objectContaining({ id: TEST_COMMENT_ID })])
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

  it('评论版本为零时两个隐藏入口均关闭，仍可正常处理举报', async () => {
    const reportId = await createCommentReport()
    const headers = { authorization: `Bearer ${adminToken}` }
    const url = `/api/admin/v1/community/reports/${reportId}/handle`
    await prisma.communityComment.update({ where: { id: TEST_COMMENT_ID }, data: { checkVersion: 0 } })
    const response = await app.inject({ method: 'GET', url: '/api/admin/v1/community/reports?keyword=' + TEST_COMMENT_ID, headers })
    expect(response.json().data.reports.find((row: {id:string}) => row.id === reportId).target.comment).toMatchObject({id:TEST_COMMENT_ID,checkVersion:0,checkStatus:'PASSED'})
    expect((await app.inject({method:'PATCH',url,headers,payload:{action:'hide_comment'}})).statusCode).toBe(409)
    expect((await app.inject({method:'PATCH',url:'/api/admin/v1/community/comments/'+TEST_COMMENT_ID+'/review',headers,payload:{action:'hide'}})).statusCode).toBe(409)
    expect((await app.inject({method:'PATCH',url,headers,payload:{action:'resolve'}})).statusCode).toBe(200)
    expect((await prisma.communityComment.findUniqueOrThrow({where:{id:TEST_COMMENT_ID}})).status).toBe('PUBLISHED')
  })

  it('精选响应不伪造空评论，详情仍含有效检测版本', async () => {
    const headers = { authorization: `Bearer ${adminToken}` }
    const url = '/api/admin/v1/community/posts/' + TEST_POST_ID
    const response = await app.inject({method:'PATCH',url:url+'/featured',headers,payload:{isFeatured:true}})
    expect(response.statusCode).toBe(200)
    expect(response.json().data.post).not.toHaveProperty('comments')
    const detail = await app.inject({method:'GET',url,headers})
    expect(detail.json().data.comments).toContainEqual(expect.objectContaining({id:TEST_COMMENT_ID,checkVersion:1,checkStatus:'PASSED'}))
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
    const wrongTarget = await app.inject({
      method: 'PATCH', url: `/api/admin/v1/community/reports/${reportId}/handle`,
      headers: { authorization: `Bearer ${adminToken}` }, payload: { action: 'hide_comment' }
    })
    expect(wrongTarget.statusCode).toBe(409)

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


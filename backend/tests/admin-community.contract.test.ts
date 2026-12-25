import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerToken = ''
let customerAccountId = ''

const TEST_POST_ID = 'post_admin_review_contract'
const TEST_COMMENT_ID = 'comment_admin_review_contract'
const richText = (text: string) => ({ schema: 'daodaorv.rich-content' as const, version: 1 as const, nodes: [{ type: 'paragraph' as const, html: `<p>${text}</p>` }], assets: [] })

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
  return response.json().data.token as string
}

async function cleanupCommunityModerationFixture() {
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

async function resetCommunityModerationFixture() {
  await cleanupCommunityModerationFixture()

  await prisma.communityPost.create({
    data: {
      id: TEST_POST_ID,
      authorId: customerAccountId,
      type: 'GUIDE',
      status: 'PENDING',
      title: 'admin community review contract post',
      richContent: richText('admin community review contract content'),
      images: ['https://example.com/community/admin-review.jpg'],
      tags: ['review', 'contract'],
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
      content: 'admin community review contract comment'
    }
  })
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
  await resetCommunityModerationFixture()
})

afterEach(async () => {
  await cleanupCommunityModerationFixture()
})

afterAll(async () => {
  await cleanupCommunityModerationFixture()
  await app.close()
})

describe('admin community moderation contract', () => {
  it('rejects non-pc-admin access to community moderation', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/community/posts',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(response.statusCode).toBe(403)
    expect(response.json()).toMatchObject({
      code: 403,
      message: '请使用员工账号'
    })
  })

  it('lists pending posts and returns detail with comments', async () => {
    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/community/posts?status=PENDING&type=GUIDE&keyword=contract&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        posts: expect.arrayContaining([
          expect.objectContaining({
            id: TEST_POST_ID,
            type: 'GUIDE',
            status: 'PENDING',
            title: 'admin community review contract post',
            images: [],checkStatus:'LEGACY',
            tags: ['review', 'contract'],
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

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/community/posts/${TEST_POST_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: TEST_POST_ID,
        richContent: richText('admin community review contract content'),
        comments: expect.arrayContaining([
          expect.objectContaining({
            id: TEST_COMMENT_ID,
            content: 'admin community review contract comment',
            author: expect.objectContaining({
              id: customerAccountId
            })
          })
        ])
      }
    })
  })

  it('refuses approval and gates independent featuring', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/community/posts/${TEST_POST_ID}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve',
        isFeatured: true,
        remark: 'contract approve'
      }
    })
    expect(response.statusCode).toBe(400)
    const feature=(token:string)=>app.inject({method:'PATCH',url:'/api/admin/v1/community/posts/'+TEST_POST_ID+'/featured',headers:{authorization:'Bearer '+token},payload:{isFeatured:true}})
    expect((await feature(customerToken)).statusCode).toBe(403)
    expect((await feature(adminToken)).statusCode).toBe(409)
    await prisma.communityPost.update({where:{id:TEST_POST_ID},data:{status:'PUBLISHED',checkVersion:1,checkStatus:'PASSED'}})
    expect((await feature(adminToken)).json().data.post.isFeatured).toBe(true)
  })

  it('rejects a post and clears featured state', async () => {
    await prisma.communityPost.update({
      where: { id: TEST_POST_ID },
      data: { isFeatured: true }
    })

    const response = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/community/posts/${TEST_POST_ID}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'reject',
        remark: 'contract reject'
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        action: 'reject',
        remark: 'contract reject',
        post: {
          id: TEST_POST_ID,
          status: 'REJECTED',
          isFeatured: false
        }
      }
    })
  })
})


import { setupCommunityIdentity } from './fixtures/community-identity.js'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))

let cleanupIdentity:()=>Promise<void>
let app: Awaited<ReturnType<typeof createApp>>
let customerAccountId = ''
let communityAuthorId = ''
let accessToken = ''
const richText = (text: string) => ({ schema: 'daodaorv.rich-content' as const, version: 1 as const, nodes: [{ type: 'paragraph' as const, html: text }], assets: [] })

async function login(phone = '13800000000') {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: {
      phone,
      password: 'Passw0rd!'
    }
  })

  expect(response.statusCode).toBe(200)
  const payload = response.json()
  expect(payload.code).toBe(0)
  return payload.data.token as string
}

async function cleanupCommunityForAccount(accountId: string) {
  const ownedPosts = await prisma.communityPost.findMany({
    where: { authorId: accountId },
    select: { id: true }
  })

  const ownedPostIds = ownedPosts.map((item) => item.id)

  if (ownedPostIds.length > 0) {
    await prisma.communityRecommendation.deleteMany({ where: { postId: { in: ownedPostIds } } })
    await prisma.communityPostFavorite.deleteMany({
      where: {
        postId: {
          in: ownedPostIds
        }
      }
    })

    await prisma.communityPostLike.deleteMany({
      where: {
        postId: {
          in: ownedPostIds
        }
      }
    })

    await prisma.communityComment.deleteMany({
      where: {
        postId: {
          in: ownedPostIds
        }
      }
    })

    await prisma.communityPost.deleteMany({
      where: {
        id: {
          in: ownedPostIds
        }
      }
    })
  }

  await prisma.communityComment.deleteMany({
    where: { authorId: accountId }
  })

  await prisma.communityPostFavorite.deleteMany({
    where: { accountId }
  })

  await prisma.communityPostLike.deleteMany({
    where: { accountId }
  })

  await prisma.communityFollow.deleteMany({
    where: { followerId: accountId }
  })
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  cleanupIdentity=await setupCommunityIdentity()

  const [customer, communityAuthor] = await Promise.all([
    prisma.account.findUnique({
      where: { phone: '13800000000' }
    }),
    prisma.account.findUnique({
      where: { phone: '13600000000' }
    })
  ])

  if (!customer || !communityAuthor) {
    throw new Error('required seeded community accounts missing')
  }

  customerAccountId = customer.id
  communityAuthorId = communityAuthor.id
  accessToken = await login()
})

beforeEach(async () => {
  await cleanupCommunityForAccount(customerAccountId)
})

afterAll(async () => {
  await cleanupCommunityForAccount(customerAccountId)
  await cleanupIdentity?.()
  await app.close()
})

describe('community contract', () => {
  async function commentThread() {
    const postId = 'comment-like-post'
    const data = { status:'PUBLISHED',checkVersion:1,checkStatus:'PASSED',authorId: customerAccountId, type: 'GUIDE', title: '评论点赞测试', images: [], tags: [] }
    await prisma.communityPost.createMany({ data: [{ ...data, id: postId }, { ...data, id: 'other-thread' }] })
    const base = `/api/v1/community/posts/${postId}/comments`
    const headers = { authorization: `Bearer ${accessToken}` }
    const create = (replyToId?: string, url = base) => app.inject({
      method: 'POST', url, headers, payload: { content: '评论测试', replyToId }
    })
    const root = (await create()).json().data.id as string
    await prisma.communityComment.update({where:{id:root},data:{status:'PUBLISHED',checkStatus:'PASSED'}})
    const reply = (await create(root)).json().data.id as string
    await prisma.communityComment.update({where:{id:reply},data:{status:'PUBLISHED',checkStatus:'PASSED'}})
    const react = (id: string, action = 'like', token = accessToken, url = base) => app.inject({
      method: 'POST', url: `${url}/${id}/${action}`, headers: token ? { authorization: `Bearer ${token}` } : {}
    })
    const list = async (token = '') => (await app.inject({
      method: 'GET', url: base, headers: token ? { authorization: `Bearer ${token}` } : {}
    })).json().data.list
    return { postId, root, reply, create, react, list }
  }

  it('serializes repeated likes and unlikes on both levels and isolates viewers', async () => {
    const { root, reply, react, list } = await commentThread()
    const other = await login('13600000000')
    expect((await react(root, 'like', '')).statusCode).toBe(401)
    for (const id of [root, reply]) {
      const results = await Promise.all(Array.from({ length: 5 }, () => react(id)))
      for (const response of results) expect(response.json().data).toEqual({ isLiked: true, likeCount: 1 })
      expect(await prisma.communityCommentLike.count({ where: { commentId: id } })).toBe(1)
    }
    for (const token of [accessToken, other, '']) {
      const expected = { isLiked: token === accessToken, likeCount: 1 }
      expect(await list(token)).toMatchObject([{ id: root, ...expected, replies: [{ id: reply, ...expected }] }])
    }
    for (const id of [root, reply]) {
      expect((await react(id, 'unlike', other)).json().data).toEqual({ isLiked: false, likeCount: 1 })
      const results = await Promise.all(Array.from({ length: 5 }, () => react(id, 'unlike')))
      for (const response of results) expect(response.json().data).toEqual({ isLiked: false, likeCount: 0 })
      await Promise.all([react(id), react(id, 'like', other)])
      expect(await prisma.communityCommentLike.count({ where: { commentId: id } })).toBe(2)
      expect((await prisma.communityComment.findUniqueOrThrow({ where: { id } })).likeCount).toBe(2)
    }
  })

  it('rejects cross-post and deeper replies, hidden ancestors and unavailable posts, and cascades deletion', async () => {
    const { postId, root, reply, react, create, list } = await commentThread()
    const other = '/api/v1/community/posts/other-thread/comments'
    expect((await create(root, other)).statusCode).toBe(400)
    expect((await create(reply)).statusCode).toBe(400)
    expect((await react(reply, 'like', accessToken, other)).statusCode).toBe(404)
    await prisma.communityComment.create({ data: { id: 'too-deep', authorId: customerAccountId, postId, parentId: reply, content: '历史三级' } })
    expect((await react('too-deep')).statusCode).toBe(404)
    await prisma.communityComment.update({ where: { id: reply }, data: { likeCount: 7 } })
    expect((await react(reply, 'unlike')).json().data).toEqual({ isLiked: false, likeCount: 7 })
    expect((await react(reply)).json().data).toEqual({ isLiked: true, likeCount: 8 })
    await prisma.communityComment.update({ where: { id: root }, data: { status: 'HIDDEN' } })
    expect(await list(accessToken)).toEqual([])
    expect((await create(root)).statusCode).toBe(400)
    expect((await react(root)).statusCode).toBe(404)
    expect((await react(reply, 'unlike')).statusCode).toBe(404)
    await prisma.communityComment.update({ where: { id: root }, data: { status: 'PUBLISHED' } })
    for (const status of ['PENDING', 'REJECTED']) {
      await prisma.communityPost.update({ where: { id: postId }, data: { status } })
      expect((await react(root)).statusCode).toBe(404)
      expect((await react(reply, 'unlike')).statusCode).toBe(404)
    }
    expect(await prisma.communityCommentLike.count({ where: { commentId: reply } })).toBe(1)
    await prisma.communityPost.delete({ where: { id: postId } })
    expect((await react(reply)).statusCode).toBe(404)
    expect(await prisma.communityCommentLike.count({ where: { commentId: reply } })).toBe(0)
  })

  it('lists featured and typed posts for the homepage and community feed', async () => {
    // 不依赖其他测试保留 seed 帖子，使用本测试拥有且会清理的公开攻略。
    const postId = `community-contract-featured-${customerAccountId}`
    await prisma.communityPost.create({ data: { id: postId, authorId: customerAccountId, type: 'GUIDE', status: 'PUBLISHED', checkVersion:1,checkStatus:'PASSED', title: '社区攻略契约测试', richContent: richText('用于首页和攻略列表的独立测试资料'), images: [], tags: [], isFeatured: true } })
    await prisma.communityRecommendation.create({ data: { slot: 'community_featured', postId, active: true } })
    const featuredResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/community/posts?featured=true&page=1&pageSize=4'
    })

    expect(featuredResponse.statusCode).toBe(200)
    expect(featuredResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        list: expect.arrayContaining([
          expect.objectContaining({
            id: postId,
            userName: expect.any(String),
            userAvatar: expect.any(String),
            title: expect.any(String),
            richContent: expect.any(Object),
            images: expect.any(Array),
            likeCount: expect.any(Number)
          })
        ]),
        total: expect.any(Number),
        hasMore: expect.any(Boolean)
      }
    })

    const guideResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/community/posts?type=GUIDE&page=1&pageSize=20'
    })

    expect(guideResponse.statusCode).toBe(200)
    expect(guideResponse.json()).toMatchObject({
      code: 0,
      data: {
        list: expect.arrayContaining([
          expect.objectContaining({
            id: postId,
            type: 'GUIDE',
            title: expect.any(String)
          })
        ])
      }
    })
  })

  it('returns post detail and nested comments consumed by the detail page', async () => {
    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/community/posts?page=1&pageSize=10'
    })

    const listPayload = listResponse.json()
    const postId = listPayload.data.list[0].id as string

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/community/posts/${postId}`
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: postId,
        userId: expect.any(String),
        userName: expect.any(String),
        userAvatar: expect.any(String),
        title: expect.any(String),
        richContent: expect.any(Object),
        images: expect.any(Array),
        tags: expect.any(Array),
        viewCount: expect.any(Number),
        commentCount: expect.any(Number),
        likeCount: expect.any(Number),
        favoriteCount: expect.any(Number),
        isLiked: expect.any(Boolean),
        isFavorited: expect.any(Boolean),
        createdAt: expect.any(String)
      }
    })

    const commentsResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/community/posts/${postId}/comments?page=1&pageSize=20`
    })

    expect(commentsResponse.statusCode).toBe(200)
    expect(commentsResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        list: [
          {
            id: expect.any(String),
            postId,
            userName: expect.any(String),
            userAvatar: expect.any(String),
            content: expect.any(String),
            likeCount: expect.any(Number),
            createdAt: expect.any(String),
            replies: expect.any(Array)
          }
        ],
        total: expect.any(Number),
        hasMore: expect.any(Boolean)
      }
    })
  })

  it('toggles like and favorite, then posts a comment on a seeded post', async () => {
    const seededPost = await prisma.communityPost.findFirst({
      where: {
        authorId: communityAuthorId,
        status: 'PUBLISHED'
      },
      orderBy: {
        createdAt: 'asc'
      }
    })

    if (!seededPost) {
      throw new Error('seeded community post missing')
    }

    const likeResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/community/posts/${seededPost.id}/like`,
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(likeResponse.statusCode).toBe(200)
    expect(likeResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        isLiked: true,
        likeCount: expect.any(Number)
      }
    })

    const unlikeResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/community/posts/${seededPost.id}/unlike`,
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(unlikeResponse.statusCode).toBe(200)
    expect(unlikeResponse.json()).toMatchObject({
      code: 0,
      data: {
        isLiked: false,
        likeCount: expect.any(Number)
      }
    })

    const favoriteResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/community/posts/${seededPost.id}/favorite`,
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(favoriteResponse.statusCode).toBe(200)
    expect(favoriteResponse.json()).toMatchObject({
      code: 0,
      data: {
        isFavorited: true,
        favoriteCount: expect.any(Number)
      }
    })

    const unfavoriteResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/community/posts/${seededPost.id}/unfavorite`,
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(unfavoriteResponse.statusCode).toBe(200)
    expect(unfavoriteResponse.json()).toMatchObject({
      code: 0,
      data: {
        isFavorited: false,
        favoriteCount: expect.any(Number)
      }
    })

    const commentResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/community/posts/${seededPost.id}/comments`,
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        content: 'community contract comment'
      }
    })

    expect(commentResponse.statusCode).toBe(200)
    expect(commentResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: expect.any(String),
        postId: seededPost.id,
        userId: customerAccountId,
        userName: expect.any(String),
        userAvatar: expect.any(String),
        content: 'community contract comment',
        likeCount: 0,
        createdAt: expect.any(String)
      }
    })

    const commentsResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/community/posts/${seededPost.id}/comments?page=1&pageSize=20`
    })

    expect(commentsResponse.statusCode).toBe(200)
    expect(commentsResponse.json()).toMatchObject({
      code: 0,
      data: {
        list: expect.not.arrayContaining([
          expect.objectContaining({
            content: 'community contract comment'
          })
        ])
      }
    })
  })

  it('uploads an image, creates a post, and supports user profile follow actions', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
    const multipartHead = Buffer.from('--boundary\r\nContent-Disposition: form-data; name="file"; filename="community-contract.png"\r\nContent-Type: image/png\r\n\r\n')
    const multipartTail = Buffer.from('\r\n--boundary--\r\n')
    const uploadResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/community/upload/image',
      headers: {
        authorization: `Bearer ${accessToken}`,
        'content-type': 'multipart/form-data; boundary=boundary'
      },
      payload: Buffer.concat([multipartHead, png, multipartTail])
    })

    expect(uploadResponse.statusCode).toBe(404)
    const createPostResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/community/posts',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        type: 'GUIDE',
        title: 'community contract created post',
        richContent: richText('community contract created content'),
        images: ['https://example.com/community-contract.png'],
        imageAssetIds: [],
        tags: ['contract', 'p1'],
        location: '杭州'
      }
    })

    expect(createPostResponse.statusCode).toBe(400)
    expect(createPostResponse.json()).toMatchObject({ code: 400 })

    const validCreatePostResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/community/posts',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        type: 'GUIDE',
        title: 'community contract created post',
        richContent: richText('community contract created content'),
        imageAssetIds: [],
        tags: ['contract', 'p1'],
        location: '杭州'
      }
    })

    expect(validCreatePostResponse.statusCode).toBe(200)
    const createPostPayload = validCreatePostResponse.json()
    expect(createPostPayload).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: expect.any(String),
        userId: customerAccountId,
        title: 'community contract created post',
        images: [],
        tags: ['contract', 'p1'],
        status: 'PENDING'
      }
    })

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/community/posts/${createPostPayload.data.id}`,
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: createPostPayload.data.id,
        title: 'community contract created post'
      }
    })

    const profileResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/community/users/${communityAuthorId}/profile`,
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(profileResponse.statusCode).toBe(200)
    expect(profileResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: communityAuthorId,
        userName: expect.any(String),
        postCount: expect.any(Number),
        followerCount: expect.any(Number),
        followingCount: expect.any(Number),
        likeCount: expect.any(Number),
        isFollowing: false,
        posts: expect.any(Array)
      }
    })

    const followResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/community/users/${communityAuthorId}/follow`,
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(followResponse.statusCode).toBe(200)
    expect(followResponse.json()).toMatchObject({
      code: 0,
      data: {
        isFollowing: true,
        followerCount: expect.any(Number)
      }
    })

    const unfollowResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/community/users/${communityAuthorId}/unfollow`,
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(unfollowResponse.statusCode).toBe(200)
    expect(unfollowResponse.json()).toMatchObject({
      code: 0,
      data: {
        isFollowing: false,
        followerCount: expect.any(Number)
      }
    })
  })
})

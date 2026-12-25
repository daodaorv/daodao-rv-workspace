import test from 'node:test'
import assert from 'node:assert/strict'

const baseUrl = process.env.MINIPROGRAM_TEST_BASE_URL

assert.ok(baseUrl, 'MINIPROGRAM_TEST_BASE_URL is required')

async function requestJson(url, options = {}) {
  const headers = {
    'x-contract-test': process.env.MINIPROGRAM_CONTRACT_NAMESPACE ?? 'manual',
    ...(options.headers ?? {})
  }

  if (typeof options.body !== 'undefined') {
    headers['content-type'] = 'application/json'
  }

  const response = await fetch(`${baseUrl}${url}`, {
    ...options,
    headers
  })
  const payload = await response.json().catch(() => null)

  if (!response.ok || payload?.code !== 0) {
    const message = payload?.message ?? `request failed: ${response.status}`
    throw new Error(message)
  }

  return payload
}

async function login() {
  const payload = await requestJson('/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      phone: '13800000000',
      password: 'Passw0rd!'
    })
  })

  return payload.data.token
}

async function uploadCommunityAsset(headers, filename, content) {
  const formData = new FormData()
  const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='), (char) => char.charCodeAt(0))
  formData.set('file', new Blob([bytes], { type: 'image/png' }), filename)

  const response = await fetch(`${baseUrl}/v1/community/upload/image`, {
    method: 'POST',
    headers: {
      Authorization: headers.Authorization
    },
    body: formData
  })
  const payload = await response.json().catch(() => null)

  return { status: response.status, payload }
}

test('miniprogram P1 community and home content contract stays aligned with backend', async () => {
  const token = await login()
  const headers = {
    'x-contract-test': process.env.MINIPROGRAM_CONTRACT_NAMESPACE ?? 'manual',
    Authorization: `Bearer ${token}`
  }

  const homeContentPayload = await requestJson('/v1/content/pages/home')
  assert.equal(homeContentPayload.data.pageKey, 'home')
  assert.ok(Array.isArray(homeContentPayload.data.blocks))
  assert.ok(homeContentPayload.data.blocks.some((block) => block.type === 'banner'))
  assert.ok(homeContentPayload.data.blocks.some((block) => block.type === 'notice'))

  const featuredPayload = await requestJson('/v1/community/posts?featured=true&page=1&pageSize=4')
  assert.ok(Array.isArray(featuredPayload.data.list))
  assert.ok(featuredPayload.data.list.length > 0)
  assert.equal(typeof featuredPayload.data.list[0].id, 'string')
  assert.equal(typeof featuredPayload.data.list[0].title, 'string')
  assert.ok(Array.isArray(featuredPayload.data.list[0].images))
  assert.equal(typeof featuredPayload.data.list[0].likeCount, 'number')

  const guidePayload = await requestJson('/v1/community/posts?type=GUIDE&page=1&pageSize=20')
  assert.ok(Array.isArray(guidePayload.data.list))
  assert.ok(guidePayload.data.list.every((item) => item.type === 'GUIDE'))

  const targetPost = guidePayload.data.list[0] ?? featuredPayload.data.list[0]
  assert.ok(targetPost)

  const detailPayload = await requestJson(`/v1/community/posts/${targetPost.id}`, {
    headers
  })
  assert.equal(detailPayload.data.id, targetPost.id)
  assert.equal(typeof detailPayload.data.userId, 'string')
  assert.equal(typeof detailPayload.data.userName, 'string')
  assert.equal(typeof detailPayload.data.userAvatar, 'string')
  assert.equal(detailPayload.data.richContent?.schema, 'daodaorv.rich-content')
  assert.ok(Array.isArray(detailPayload.data.images))
  assert.ok(Array.isArray(detailPayload.data.tags))
  assert.equal(typeof detailPayload.data.isLiked, 'boolean')
  assert.equal(typeof detailPayload.data.isFavorited, 'boolean')

  const commentsPayload = await requestJson(`/v1/community/posts/${targetPost.id}/comments?page=1&pageSize=20`)
  assert.ok(Array.isArray(commentsPayload.data.list))
  if (commentsPayload.data.list.length > 0) {
    assert.equal(typeof commentsPayload.data.list[0].id, 'string')
    assert.equal(typeof commentsPayload.data.list[0].userName, 'string')
    assert.equal(typeof commentsPayload.data.list[0].userAvatar, 'string')
    assert.equal(typeof commentsPayload.data.list[0].content, 'string')
    assert.ok(Array.isArray(commentsPayload.data.list[0].replies))
  }

  const likePayload = await requestJson(`/v1/community/posts/${targetPost.id}/like`, {
    method: 'POST',
    headers,
    body: JSON.stringify({})
  })
  assert.equal(likePayload.data.isLiked, true)
  assert.equal(typeof likePayload.data.likeCount, 'number')

  const unlikePayload = await requestJson(`/v1/community/posts/${targetPost.id}/unlike`, {
    method: 'POST',
    headers,
    body: JSON.stringify({})
  })
  assert.equal(unlikePayload.data.isLiked, false)

  const favoritePayload = await requestJson(`/v1/community/posts/${targetPost.id}/favorite`, {
    method: 'POST',
    headers,
    body: JSON.stringify({})
  })
  assert.equal(favoritePayload.data.isFavorited, true)
  assert.equal(typeof favoritePayload.data.favoriteCount, 'number')

  const unfavoritePayload = await requestJson(`/v1/community/posts/${targetPost.id}/unfavorite`, {
    method: 'POST',
    headers,
    body: JSON.stringify({})
  })
  assert.equal(unfavoritePayload.data.isFavorited, false)

  const commentPayload = await requestJson(`/v1/community/posts/${targetPost.id}/comments`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      content: 'miniprogram p1 contract comment'
    })
  })
  assert.equal(typeof commentPayload.data.id, 'string')
  assert.equal(commentPayload.data.postId, targetPost.id)
  assert.equal(commentPayload.data.content, 'miniprogram p1 contract comment')
  assert.equal(typeof commentPayload.data.userName, 'string')
  assert.equal(typeof commentPayload.data.userAvatar, 'string')

  const thread = `/v1/community/posts/${targetPost.id}/comments`
  const reply = await requestJson(thread, {
    method: 'POST', headers, body: JSON.stringify({ content: '二级回复', replyToId: commentPayload.data.id })
  })
  const ids = [commentPayload.data.id, reply.data.id]
  for (const id of ids) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await requestJson(`${thread}/${id}/like`, { method: 'POST', headers })
      assert.deepEqual(result.data, { isLiked: true, likeCount: 1 })
    }
  }
  for (const authenticated of [true, false]) {
    const page = await requestJson(thread, authenticated ? { headers } : {})
    const root = page.data.list.find(item => item.id === ids[0])
    assert.ok(root)
    assert.equal(root.isLiked, authenticated)
    assert.equal(root.replies.find(item => item.id === ids[1])?.isLiked, authenticated)
  }
  for (const id of ids) {
    const result = await requestJson(`${thread}/${id}/unlike`, { method: 'POST', headers })
    assert.deepEqual(result.data, { isLiked: false, likeCount: 0 })
  }

  const profilePayload = await requestJson(`/v1/community/users/${detailPayload.data.userId}/profile`, {
    headers
  })
  assert.equal(profilePayload.data.id, detailPayload.data.userId)
  assert.equal(typeof profilePayload.data.userName, 'string')
  assert.ok(Array.isArray(profilePayload.data.posts))

  const followPayload = await requestJson(`/v1/community/users/${detailPayload.data.userId}/follow`, {
    method: 'POST',
    headers,
    body: JSON.stringify({})
  })
  assert.equal(followPayload.data.isFollowing, true)

  const unfollowPayload = await requestJson(`/v1/community/users/${detailPayload.data.userId}/unfollow`, {
    method: 'POST',
    headers,
    body: JSON.stringify({})
  })
  assert.equal(unfollowPayload.data.isFollowing, false)

  const uploadResult = await uploadCommunityAsset(
    headers,
    'miniprogram-community-contract.txt',
    'miniprogram community upload contract'
  )
  if (uploadResult.status === 503) {
    assert.equal(uploadResult.payload.code, 503)
  } else {
    assert.equal(uploadResult.status, 200)
    assert.equal(uploadResult.payload.code, 0)
    assert.equal(typeof uploadResult.payload.data.assetId, 'string')
    assert.equal(typeof uploadResult.payload.data.url, 'string')
  }

  const createPostPayload = await requestJson('/v1/community/posts', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      type: 'GUIDE',
      title: 'miniprogram community contract created post',
      richContent: { schema: 'daodaorv.rich-content', version: 1, nodes: [{ type: 'paragraph', html: '<p>miniprogram community contract created content</p>' }], assets: [] },
      images: uploadResult.status === 200 ? [uploadResult.payload.data.url] : [],
      imageAssetIds: uploadResult.status === 200 ? [uploadResult.payload.data.assetId] : [],
      tags: ['contract', 'community'],
      location: '杭州'
    })
  })

  assert.equal(typeof createPostPayload.data.id, 'string')
  assert.equal(createPostPayload.data.title, 'miniprogram community contract created post')
  assert.equal(createPostPayload.data.status, 'PENDING')
  assert.deepEqual(createPostPayload.data.tags, ['contract', 'community'])

  const createdPostDetailPayload = await requestJson(`/v1/community/posts/${createPostPayload.data.id}`, {
    headers
  })
  assert.equal(createdPostDetailPayload.data.id, createPostPayload.data.id)
  assert.equal(createdPostDetailPayload.data.title, 'miniprogram community contract created post')
})

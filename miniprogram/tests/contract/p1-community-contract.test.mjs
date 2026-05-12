import test from 'node:test'
import assert from 'node:assert/strict'

const baseUrl = process.env.MINIPROGRAM_TEST_BASE_URL

assert.ok(baseUrl, 'MINIPROGRAM_TEST_BASE_URL is required')

async function requestJson(url, options = {}) {
  const headers = {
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

async function rawRequestJson(url, options = {}) {
  const headers = {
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

  return {
    status: response.status,
    payload
  }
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
  formData.set('file', new Blob([content], { type: 'text/plain' }), filename)

  const response = await fetch(`${baseUrl}/v1/community/upload/image`, {
    method: 'POST',
    headers: {
      Authorization: headers.Authorization
    },
    body: formData
  })
  const payload = await response.json().catch(() => null)

  if (!response.ok || payload?.code !== 0 || !payload?.data?.url) {
    const message = payload?.message ?? `upload failed: ${response.status}`
    throw new Error(message)
  }

  return payload.data
}

test('miniprogram P1 community and home content contract stays aligned with backend', async () => {
  const token = await login()
  const headers = {
    Authorization: `Bearer ${token}`
  }

  const bannersPayload = await requestJson('/v1/miniprogram/banners')
  assert.ok(Array.isArray(bannersPayload.data))
  assert.ok(bannersPayload.data.length > 0)
  assert.equal(typeof bannersPayload.data[0].id, 'string')
  assert.equal(typeof bannersPayload.data[0].image, 'string')

  const noticesPayload = await requestJson('/v1/miniprogram/notices')
  assert.ok(Array.isArray(noticesPayload.data))
  assert.ok(noticesPayload.data.length > 0)
  assert.equal(typeof noticesPayload.data[0].id, 'string')
  assert.equal(typeof noticesPayload.data[0].content, 'string')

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
  assert.equal(typeof detailPayload.data.content, 'string')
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

  const commentLikeGapPayload = await rawRequestJson(`/v1/community/comments/${commentPayload.data.id}/like`, {
    method: 'POST',
    headers,
    body: JSON.stringify({})
  })
  assert.notEqual(commentLikeGapPayload.status, 200)
  assert.notEqual(commentLikeGapPayload.payload?.code, 0)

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

  const uploadedAsset = await uploadCommunityAsset(
    headers,
    'miniprogram-community-contract.txt',
    'miniprogram community upload contract'
  )
  assert.match(uploadedAsset.url, /\/uploads\/community\//)
  assert.match(uploadedAsset.thumbnail, /\/uploads\/community\//)

  const createPostPayload = await requestJson('/v1/community/posts', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      type: 'GUIDE',
      title: 'miniprogram community contract created post',
      content: 'miniprogram community contract created content',
      images: [uploadedAsset.url],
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

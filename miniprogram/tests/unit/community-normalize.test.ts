import test from 'node:test'
import assert from 'node:assert/strict'

import {
  normalizeCommunityComment,
  normalizeCommunityPaginatedList,
  normalizeCommunityPostPayload,
  normalizeCommunityUserProfile
} from '../../utils/community-normalize.ts'

const defaults = {
  type: 'GUIDE',
  status: 'PUBLISHED'
}

test('community detail payload normalizes null arrays before render', async () => {
  const post = normalizeCommunityPostPayload({
    id: 'post-1',
    type: 'GUIDE',
    status: 'PUBLISHED',
    images: null,
    tags: null
  }, defaults)
  assert.deepEqual(post.images, [])
  assert.deepEqual(post.tags, [])
})

test('community comment payload normalizes null list and replies', async () => {
  const result = normalizeCommunityPaginatedList({
    list: [
      {
        id: 'comment-1',
        replies: null
      }
    ],
    total: 1,
    hasMore: false
  }, (item) => normalizeCommunityComment(item))
  assert.equal(result.list.length, 1)
  assert.deepEqual((result.list[0] as ReturnType<typeof normalizeCommunityComment>).replies, [])
})

test('community user profile normalizes null post list', async () => {
  const profile = normalizeCommunityUserProfile({
    id: 'user-1',
    posts: null
  }, defaults)
  assert.deepEqual(profile.posts, [])
})

test('community list payload normalizes null post arrays in rows', async () => {
  const result = normalizeCommunityPaginatedList({
    list: [
      {
        id: 'post-2',
        type: 'GUIDE',
        status: 'PUBLISHED',
        images: null,
        tags: null
      }
    ],
    total: 1,
    hasMore: false
  }, (item) => normalizeCommunityPostPayload(item, defaults))
  assert.deepEqual((result.list[0] as ReturnType<typeof normalizeCommunityPostPayload>).images, [])
  assert.deepEqual((result.list[0] as ReturnType<typeof normalizeCommunityPostPayload>).tags, [])
})

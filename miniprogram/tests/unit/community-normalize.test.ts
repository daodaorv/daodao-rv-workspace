import test from 'node:test'
import assert from 'node:assert/strict'
import { createCommentLikeState } from '../../utils/community-comment-likes.ts'
import type { Comment } from '../../api/community.ts'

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

function likeFixture() {
  const reply = { id: 'child', likeCount: 0, isLiked: false } as Comment
  const root = { id: 'root', likeCount: 2, isLiked: true, replies: [reply] } as Comment
  type Result = { isLiked: boolean; likeCount: number }
  let resolve!: (value: Result) => void
  let reject!: (error: Error) => void
  const promise = new Promise<Result>((success, failure) => { resolve = success; reject = failure })
  const delivery = { promise, resolve, reject }
  const calls: string[] = []
  const context = { viewer: 'a', post: 'p', comments: [root] }
  const state = createCommentLikeState({
    viewer: () => context.viewer, postId: () => context.post, comments: () => context.comments,
    like: (post, id) => { calls.push(`${post}/${id}`); return delivery.promise },
    unlike: async (post, id) => { calls.push(`${post}/${id}/unlike`); return { isLiked: false, likeCount: 1 } }
  })
  return { state, root, reply, context, calls, delivery }
}

test('comment likes suppress double taps, keep independent rows and reject stale list results', async () => {
  const { state, root, reply, calls, delivery } = likeFixture()
  const old = state.beginLoad()
  const latest = state.beginLoad()
  assert.equal(old([]), false)
  assert.equal(latest([]), true)
  const pending = state.toggle(reply)
  await state.toggle(reply)
  await state.toggle(root)
  assert.deepEqual(calls, ['p/child', 'p/root/unlike'])
  assert.equal(root.likeCount, 1)
  assert.equal(reply.likeCount, 0)
  const reload = state.beginLoad()
  delivery.resolve({ isLiked: true, likeCount: 5 })
  await pending
  const rows = [{ ...root, replies: [{ ...reply, isLiked: false, likeCount: 0 }] }]
  assert.equal(reload(rows), true)
  assert.equal(rows[0].replies[0].likeCount, 5)
  assert.equal(rows[0].replies[0].isLiked, true)
  assert.equal(reply.isLiked, true)
  assert.equal(reply.likeCount, 5)
})

test('a refresh can remove a liked row and later snapshots remain authoritative', async () => {
  const { state, context, root, reply, delivery } = likeFixture()
  const old = state.beginLoad()
  const accept = state.beginLoad()
  const pending = state.toggle(reply)
  delivery.resolve({ isLiked: true, likeCount: 8 })
  await pending
  const visible = [{ ...root, replies: [] }]
  assert.equal(accept(visible), true)
  context.comments = visible
  assert.equal(old([root]), false)
  assert.deepEqual(visible[0].replies, [])
  const next = [{ ...root, replies: [{ ...reply, likeCount: 15 }] }]
  assert.equal(state.beginLoad()(next), true)
  assert.equal(next[0].replies[0].likeCount, 15)
})

test('a late acknowledgement cannot restore a reply omitted from the accepted page', async () => {
  const { state, context, root, reply, delivery } = likeFixture()
  const pending = state.toggle(reply)
  const rows = [{ ...root, replies: [] }]
  assert.equal(state.beginLoad()(rows), true)
  context.comments = rows
  delivery.resolve({ isLiked: true, likeCount: 8 })
  await pending
  assert.deepEqual(context.comments[0].replies, [])
  assert.equal(reply.likeCount, 0)
})

test('returning to the same account does not revive earlier detail or list requests', () => {
  const { state, context } = likeFixture()
  const current = state.capture()
  const accept = state.beginLoad()
  context.viewer = 'b'
  assert.equal(current(), false)
  state.syncViewer()
  context.viewer = 'a'
  state.syncViewer()
  assert.equal(current(), false)
  assert.equal(accept([]), false)
  const latest = state.capture()
  assert.equal(latest(), true)
  state.dispose()
  assert.equal(latest(), false)
})

test('a load only overlays the latest acknowledged fields of each retained row', async () => {
  const { state, root, reply, delivery } = likeFixture()
  const accept = state.beginLoad()
  const pending = state.toggle(reply)
  delivery.resolve({ isLiked: true, likeCount: 5 })
  await pending
  await state.toggle(reply)
  await state.toggle(root)
  const rows = [{ ...root, likeCount: 2, isLiked: true, replies: [{ ...reply, content: '新内容', likeCount: 0 }] }]
  assert.equal(accept(rows), true)
  assert.equal(rows[0].likeCount, 1)
  assert.equal(rows[0].isLiked, false)
  assert.equal(rows[0].replies[0].likeCount, 1)
  assert.equal(rows[0].replies[0].content, '新内容')
})

test('comment failure keeps state, releases the row and ignores late cross-session results', async () => {
  const first = likeFixture()
  const pending = first.state.toggle(first.reply)
  first.delivery.reject(new Error('请求失败'))
  await assert.rejects(pending, /请求失败/)
  await assert.rejects(first.state.toggle(first.reply), /请求失败/)
  assert.equal(first.calls.length, 2)
  assert.equal(first.reply.likeCount, 0)
  assert.equal(first.reply.isLiked, false)
  for (const mode of ['switch', 'logout', 'post', 'dispose', 'removed']) {
    const { state, reply, context, delivery } = likeFixture()
    const accept = state.beginLoad()
    const request = state.toggle(reply)
    if (mode === 'switch' || mode === 'logout') {
      context.viewer = mode === 'switch' ? 'b' : ''
      assert.equal(state.syncViewer(), true)
      assert.equal(state.syncViewer(), false)
    } else if (mode === 'post') context.post = 'other'
    else if (mode === 'dispose') state.dispose()
    else context.comments = []
    if (mode !== 'removed') assert.equal(accept([]), false)
    if (mode === 'logout') delivery.reject(new Error('过期'))
    else delivery.resolve({ isLiked: true, likeCount: 1 })
    await request
    assert.equal(reply.likeCount, 0)
  }
})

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

test('community payload rewrites placeholder images and avatars before render', async () => {
  const post = normalizeCommunityPostPayload({
    id: 'post-placeholder',
    userAvatar: 'https://example.com/avatar/default.png',
    images: [
      'https://example.com/community/guide-cover.jpg',
      'https://assets.daodao.test/community/real-cover.jpg'
    ],
    tags: []
  }, defaults)

  assert.equal(post.userAvatar, '/static/default-avatar.png')
  assert.deepEqual(post.images, ['/static/场景推荐2.jpg', 'https://assets.daodao.test/community/real-cover.jpg'])

  const comment = normalizeCommunityComment({
    id: 'comment-placeholder',
    userAvatar: 'https://example.com/avatar/reviewer.jpg'
  })
  assert.equal(comment.userAvatar, '/static/default-avatar.png')

  const profile = normalizeCommunityUserProfile({
    id: 'user-placeholder',
    avatar: 'https://example.com/avatar/profile.jpg',
    posts: []
  }, defaults)
  assert.equal(profile.avatar, '/static/default-avatar.png')
})

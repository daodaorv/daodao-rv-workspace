import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'
import { computed, ref } from 'vue'

const root = fileURLToPath(new URL('../..', import.meta.url))
const originalUni = globalThis.uni
test.after(() => { globalThis.uni = originalUni })

let pageInstance = 0
const nextTurn = () => new Promise(resolve => setImmediate(resolve))

async function openCommunityPage(initialViewer = 'a', pending = false) {
  const source = await readFile(`${root}/pages/community-sub/detail.vue`, 'utf8')
  for (const item of ['comment', 'reply']) assert.ok(source.includes(`@click.stop="handleCommentLike(${item})"`))
  const script = source.split('<script setup lang="ts">')[1].split('</script>')[0]
    .replace("import { computed, ref } from 'vue'", 'const { computed, ref } = uni')
    .replace(/import \{[^}]+\} from '@dcloudio\/uni-app'/, 'const { onLoad, onShow, onUnload, onShareAppMessage } = uni')
  const bundled = await build({
    stdin: { contents: `${script}\nexport { handleCommentLike, handleLike, comments, post, loadComments, loadPost, refreshRevision, sendComment, commentInput, replyTarget, submittingComment, showInput, isFollowing, loading }`, loader: 'ts', resolveDir: root },
    alias: { '@': root }, bundle: true, platform: 'node', format: 'esm', write: false,
    define: { 'import.meta.env': JSON.stringify({ VITE_API_BASE_URL: 'http://current.invalid/api' }) }
  })
  const hooks = {}
  const calls = []
  const toasts = []
  let viewer = initialViewer
  let navigated = false
  const listeners = new Set()
  globalThis.uni = {
    $on(name, fn) { if (name === 'auth-session-cleared') listeners.add(fn) },
    $off(name, fn) { if (name === 'auth-session-cleared') listeners.delete(fn) },
    computed, ref, onLoad: fn => { hooks.load = fn }, onShow: fn => { hooks.show = fn },
    onUnload: fn => { hooks.unload = fn }, onShareAppMessage() {},
    getStorageSync: key => key === 'token' ? viewer : key === 'userInfo' ? { id: viewer } : '',
    showToast: ({ title }) => toasts.push(title), navigateTo: () => { navigated = true },
    request: options => {
      if (options.url.endsWith('/v1/logs/error')) return options.success?.({ statusCode: 200 })
      calls.push(options)
    }
  }
  const page = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}#${++pageInstance}`)
  const take = path => {
    const call = calls.shift()
    const endpoint = path.startsWith('/users/') ? path : `/posts/p${path}`
    assert.equal(call?.url, `http://current.invalid/api/v1/community${endpoint}`)
    return (data, code = 0) => call.success({ statusCode: code || 200, data: { code, data }, header: {} })
  }
  const refresh = async () => {
    take('')({ id: 'p', status:'PUBLISHED', likeCount: 9 })
    await nextTurn()
    take('/comments')({ list: [{ id: 'top', postId: 'p', replies: [{ id: 'reply', postId: 'p' }] }] })
    await nextTurn()
  }
  hooks.load({ id: 'p' })
  hooks.show()
  if (!pending) await refresh()
  return { page, hooks, calls, toasts, take, refresh, listeners,
    clear() { viewer = ''; for (const fn of [...listeners]) fn() },
    navigated: () => navigated, switchTo(id) { viewer = id; hooks.show() } }
}

for (const failure of [false,true]) {
  test('清凭证只补拉一次并忽略旧详情'+(failure?'失败':'成功'),async()=>{
    const {page,hooks,calls,toasts,clear,take,refresh,listeners}=await openCommunityPage('a',true)
    const oldPost=take('')
    clear();clear();await nextTurn()
    assert.equal(calls.length,1)
    oldPost({id:'old',status:'PUBLISHED'},failure?500:0)
    await nextTurn()
    assert.equal(page.loading.value,true)
    await refresh()
    assert.equal(page.loading.value,false)
    assert.equal(page.post.value.id,'p')
    assert.equal(page.comments.value[0].id,'top')
    assert.deepEqual(toasts,[])
    hooks.unload();assert.equal(listeners.size,0);assert.equal(calls.length,0)
  })
}
test('待检详情不加载评论，不允许互动',async()=>{
  const {page,calls,take}=await openCommunityPage('a',true)
  take('')({id:'p',status:'PENDING'})
  await nextTurn();page.commentInput.value='测试';await page.sendComment();await page.handleLike()
  assert.equal(calls.length,0);assert.equal(page.comments.value.length,0)
})
test('待检回复不得入列或增加计数',async()=>{
  const {page,calls,take,toasts}=await openCommunityPage()
  page.commentInput.value='测试';page.replyTarget.value=page.comments.value[0]
  const sent=page.sendComment();take('/comments')({id:'pending',status:'PENDING'});await sent
  assert.equal(page.post.value?.commentCount,0);assert.equal(calls.length,0)
  assert.equal(page.comments.value[0].replies.length,1);assert.match(toasts[0],/审核中/)
})
test('详情卸载后清凭证不补拉', async () => {
  const { hooks, calls, clear, listeners } = await openCommunityPage()
  hooks.unload()
  clear()
  await nextTurn()
  assert.equal(listeners.size, 0)
  assert.equal(calls.length, 0)
})

test('社区详情页接入真实状态工具和 API，隔离帖子赞、两层评论赞与迟到请求', async () => {
  const { page, hooks, calls, toasts, take, refresh, navigated, switchTo } = await openCommunityPage('')
  await page.handleCommentLike(page.comments.value[0])
  assert.equal(navigated(), true)
  switchTo('a')
  await refresh()
  const top = page.comments.value[0]
  const child = top.replies[0]
  const postLike = page.handleLike()
  take('/like')({ isLiked: true, likeCount: 10 })
  await postLike
  for (const item of [top, child]) {
    const pending = page.handleCommentLike(item)
    await page.handleCommentLike(item)
    take(`/comments/${item.id}/like`)({ isLiked: true, likeCount: 1 })
    await pending
    assert.equal(item.isLiked, true)
    assert.equal(item.likeCount, 1)
  }
  assert.equal(page.post.value.likeCount, 10)
  const failed = page.handleCommentLike(child)
  take('/comments/reply/unlike')(null, 404)
  await failed
  assert.equal(child.likeCount, 1)
  assert.deepEqual(toasts, ['评论点赞操作失败，请重试'])
  const late = page.handleCommentLike(top)
  const finish = take('/comments/top/unlike')
  const oldList = page.loadComments()
  const finishList = take('/comments')
  switchTo('b')
  assert.equal(page.comments.value.length, 0)
  await refresh()
  finish({ isLiked: false, likeCount: 4 })
  finishList({ list: [{ id: 'wrong' }] })
  await Promise.all([late, oldList])
  assert.equal(page.comments.value[0].id, 'top')
  assert.equal(page.comments.value[0].likeCount, 0)
  assert.equal(page.comments.value[0].replies[0].isLiked, false)
  hooks.unload()
  assert.equal(calls.length, 0)
})

for (const reply of [false, true]) {
  for (const unlike of [false, true]) {
    for (const listFirst of [false, true]) {
      test(`${reply ? '回复' : '发评'}重载与${unlike ? '撤赞' : '点赞'}并发，${listFirst ? '列表' : '赞态'}先返回`, async () => {
        const { page, take, calls } = await openCommunityPage()
        const top = page.comments.value[0]
        const item = reply ? top.replies[0] : top
        item.isLiked = unlike
        item.likeCount = 2
        const reaction = page.handleCommentLike(item)
        const finishReaction = take(`/comments/${item.id}/${unlike ? 'unlike' : 'like'}`)
        page.commentInput.value = '新内容'
        if (reply) page.replyTarget.value = top
        const send = page.sendComment()
        take('/comments')({ id: 'new', status:'PUBLISHED', content: '新内容' })
        await nextTurn()
        const finishList = take('/comments')
        const fresh = { id: 'new', postId: 'p', content: '新内容' }
        const stale = { isLiked: unlike, likeCount: 2 }
        const updated = { id: 'top', ...stale, replies: [{ id: 'reply', ...stale }] }
        if (reply) updated.replies.push(fresh)
        const list = reply ? [updated] : [fresh, updated]
        const result = { isLiked: !unlike, likeCount: unlike ? 1 : 3 }
        if (listFirst) {
          finishList({ list })
          await send
          finishReaction(result)
        } else {
          finishReaction(result)
          await reaction
          finishList({ list })
        }
        await Promise.all([send, reaction])
        const current = page.comments.value.find(row => row.id === 'top')
        const rows = reply ? current.replies : page.comments.value
        assert.equal(rows.find(row => row.id === 'new')?.content, '新内容')
        const target = rows.find(row => row.id === item.id)
        assert.equal(target.isLiked, result.isLiked)
        assert.equal(target.likeCount, result.likeCount)
        assert.equal(calls.length, 0)
      })
    }
  }
}

for (const mode of ['切号', '卸载']) {
  test(`${mode}后旧发评重载的错误不得提示或解锁当前操作`, async () => {
    const { page, hooks, take, refresh, switchTo, calls, toasts } = await openCommunityPage()
    page.commentInput.value = '旧评论'
    const send = page.sendComment()
    take('/comments')({ id: 'old',status:'PUBLISHED' })
    await nextTurn()
    const reload = take('/comments')
    if (mode === '切号') { switchTo('b'); await refresh() } else hooks.unload()
    page.submittingComment.value = true
    reload(null, 404)
    await send
    assert.equal(page.submittingComment.value, true)
    assert.deepEqual(toasts, ['评论已公开'])
    assert.equal(calls.length, 0)
  })

  test(`${mode}后旧详情和作者资料不得覆盖当前页`, async () => {
    const { page, hooks, take, refresh, switchTo } = await openCommunityPage()
    const oldProfile = page.loadPost(page.refreshRevision)
    take('')({ id: 'p',status:'PUBLISHED', userId: 'author' })
    await nextTurn()
    const profile = take('/users/author/profile')
    const oldPost = page.loadPost(page.refreshRevision)
    const detail = take('')
    if (mode === '切号') { switchTo('b'); await refresh() } else hooks.unload()
    const before = page.post.value
    detail({ id: 'p', title: '旧账号详情', isLiked: true })
    profile({ isFollowing: true })
    await Promise.all([oldProfile, oldPost])
    assert.equal(page.post.value, before)
    assert.equal(page.isFollowing.value, false)
  })

  test(`${mode}后旧发评不得清草稿、解锁新请求、改计数或触发重载`, async () => {
    const { page, hooks, take, refresh, switchTo, calls, toasts } = await openCommunityPage()
    page.commentInput.value = '旧账号'
    const oldSend = page.sendComment()
    const finish = take('/comments')
    if (mode === '切号') { switchTo('b'); await refresh() } else hooks.unload()
    const wasBusy = page.submittingComment.value
    page.commentInput.value = '保留草稿'
    page.replyTarget.value = page.comments.value[0]
    page.showInput.value = true
    page.submittingComment.value = true
    const count = page.post.value?.commentCount
    finish({ id: 'old' })
    await nextTurn()
    assert.equal(page.commentInput.value, '保留草稿')
    if (mode === '切号') assert.equal(wasBusy, false)
    assert.equal(page.replyTarget.value?.id, mode==='切号'?'top':undefined)
    assert.equal(page.showInput.value, true)
    assert.equal(page.submittingComment.value, true)
    assert.equal(page.post.value?.commentCount, count)
    assert.equal(calls.length, 0)
    await oldSend
    assert.deepEqual(toasts, [])
  })
}

async function loadApi(name) {
  const bundled = await build({
    entryPoints: [`${root}/api/${name}.ts`], absWorkingDir: root,
    alias: { '@': root }, bundle: true, platform: 'node', format: 'esm',
    write: false, logLevel: 'silent',
    define: { 'import.meta.env': JSON.stringify({
      VITE_API_BASE_URL: 'http://current.invalid/api',
      VITE_NEXT_API_BASE_URL: 'http://retired.invalid'
    }) }
  })
  return import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`)
}

const tourBooking = { tourId: 'tour-1', batchId: 'batch-1', adults: 2, children: 0, serviceDate: '2026-12-01', amountSnapshot: 50000, idempotencyKey: 'tour-request' }
const campsiteBooking = { campsiteId: 'campsite-1', siteTypeId: 'site-1', checkInDate: '2026-12-01', checkOutDate: '2026-12-02', guests: 2, amountSnapshot: 10000, idempotencyKey: 'campsite-request' }
const ratingUpdate = { expectedUpdatedAt: '2026-12-21T00:00:00.000Z', images: ['https://example.test/rating.jpg'], imageAssetIds: ['asset-1'] }

for (const [name, operation, path, expectedData, method] of [
  ['store', api => api.getCities(), '/v1/stores/cities'],
  ['community', api => api.likeComment('p/1', 'c/2'), '/v1/community/posts/p%2F1/comments/c%2F2/like', undefined, 'POST'],
  ['community', api => api.unlikeComment('p/1', 'r/3'), '/v1/community/posts/p%2F1/comments/r%2F3/unlike', undefined, 'POST'],
  ['vehicle', api => api.getVehicleDetail('vehicle-1'), '/v1/vehicles/vehicle-1'],
  ['auth', api => api.login({ phone: '13800138000', password: 'test' }), '/v1/auth/login'],
  ['order', api => api.calculatePrice({ vehicleId: 'vehicle-1' }), '/v1/orders/calculate-price'],
  ['hosting', api => api.createHostingUploadSession('gallery'), '/v1/media-upload-sessions'],
  ['value-fees', api => api.getCustomerValueFees('rental'), '/v1/value-fees/options'],
  ['tour', api => api.createTourBooking(tourBooking), '/v1/tours/bookings', tourBooking],
  ['campsite', api => api.createCampsiteBooking(campsiteBooking), '/v1/campsites/bookings', campsiteBooking],
  ['rating', api => api.getVehicleRatings('vehicle/1', { page: 2, pageSize: 10 }), '/v1/vehicles/vehicle%2F1/ratings', { page: 2, pageSize: 10 }, 'GET'],
  ['rating', api => api.updateRating('rating/1', ratingUpdate), '/v1/ratings/rating%2F1', ratingUpdate, 'PUT']
]) {
  test(`${name} requests ${path} on the current backend`, async () => {
    const requests = []
    globalThis.uni = {
      getStorageSync: () => '', setStorageSync() {},
      request(options) {
        requests.push(options)
        options.success({ statusCode: 200, header: {}, data: { code: 0, message: 'ok', data: {} } })
      }
    }
    const api = await loadApi(name)
    await operation(api)
    assert.equal(requests[0]?.url, `http://current.invalid/api${path}`)
    if (method) assert.equal(requests[0]?.method, method)
    if (expectedData) assert.deepEqual(requests[0]?.data, expectedData)
  })
}

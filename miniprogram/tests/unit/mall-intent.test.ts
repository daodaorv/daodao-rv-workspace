import { createMallProgress } from '../../utils/mall-progress.ts'
import test, { type TestContext } from 'node:test'
import { submitMallLead, submitViewingAppointment, uploadSellApplicationImage } from '../../api/mall.ts'
import assert from 'node:assert/strict'
import { createMallIntent, createMallSell, type MallSellState, type MallIntentState } from '../../utils/mall-intent.ts'

function setup() {
  let session = '甲'
  let state!: MallIntentState
  const calls: string[] = []
  const deps = {
    session: () => session,
    onChange: (next: MallIntentState) => { state = next },
    submitMallLead: async (): Promise<unknown> => { calls.push('咨询'); return { id: 'lead-1' } },
    submitViewingAppointment: async ({ idempotencyKey }: { idempotencyKey: string }): Promise<unknown> => { calls.push(idempotencyKey); return { id: 'appointment-1', listingId: '车', slotId: '时段', status: 'requested' } }
  }
  const page = createMallIntent(deps)
  page.show()
  return { page, calls, deps, state: () => state, login: (id: string) => { session = id } }
}

test('登录返回不自动提交，咨询防并发及成功后连点', async () => {
  const t = setup()
  t.login('')
  await t.page.lead('车')
  t.login('乙')
  t.page.show()
  assert.deepEqual(t.calls, [])
  await Promise.all([t.page.lead('车'), t.page.lead('车')])
  await t.page.lead('车')
  assert.deepEqual(t.calls, ['咨询'])
  assert.equal(t.state().success, 'lead')
})

test('同一时段失败重试复用预约键，不额外创建咨询，切号隔离', async () => {
  const t = setup()
  const send = t.deps.submitViewingAppointment
  t.deps.submitViewingAppointment = async data => { await send(data); throw new Error('隐私') }
  await t.page.appointment('车', '时段')
  assert.doesNotMatch(t.state().message, /隐私/)
  t.deps.submitViewingAppointment = send
  await t.page.appointment('车', '时段')
  await t.page.appointment('车', '时段')
  assert.equal(t.calls.length, 2)
  assert.equal(t.calls[0], t.calls[1])
  assert.equal(t.state().success, 'appointment')
  t.login('乙')
  t.page.show()
  await t.page.appointment('车', '时段')
  assert.notEqual(t.calls[2], t.calls[1])
})

test('迟到回执不覆盖新会话，隐藏与销毁禁止提交', async () => {
  const t = setup()
  let reject!: (reason: Error) => void
  const wait = new Promise<void>((_, fail) => { reject = fail })
  t.deps.submitMallLead = () => wait
  const old = t.page.lead('车')
  t.page.hide()
  await t.page.appointment('车', '时段')
  t.login('乙')
  t.page.show()
  reject(new Error('隐私'))
  await old
  assert.deepEqual(t.state(), { busy: false, message: '', success: '' })
  t.page.dispose()
  await t.page.appointment('车', '时段')
  assert.deepEqual(t.calls, [])
})

test('同一会话隐藏再进入，不重发仍在途的咨询或展示旧回执', async () => {
  const t = setup()
  let finish!: () => void
  const wait = new Promise<void>(resolve => { finish = resolve })
  t.deps.submitMallLead = () => { t.calls.push('咨询'); return wait }
  const first = t.page.lead('车')
  t.page.hide()
  t.page.show()
  const second = t.page.lead('车')
  finish()
  await Promise.all([first, second])
  assert.deepEqual(t.calls, ['咨询'])
  assert.equal(t.state().success, '')
  assert.equal(t.state().busy, false)
})

const input = { brandModelText: '样车', phone: '测试号码', images: ['一', '二', '三'] }
function seller() {
  let state!: MallSellState
  let session = '甲'
  const calls: string[] = []
  const deps = {
    session: () => session,
    onChange: (next: MallSellState) => { state = next },
    submitSellApplication: async () => { calls.push('创建'); return { id: '申请' } },
    uploadSellApplicationImage: async (id: string, path: string) => {
      calls.push(id + path)
      if (path === '二' && calls.length === 3) throw new Error('测试号码')
      return { assetId: path }
    }
  }
  const page = createMallSell(deps)
  page.show()
  return { page, deps, calls, state: () => state, login: (id: string) => { session = id } }
}

test('卖车只创建一次，图失败只重试未完成图片，成功之前不误报', async () => {
  const t = seller()
  await Promise.all([t.page.submit(input), t.page.submit(input)])
  assert.equal(t.state().success, false)
  assert.equal(t.state().canRetry, true)
  assert.equal(t.state().locked, true)
  assert.doesNotMatch(JSON.stringify(t.state()), /测试号码|申请二/)
  t.page.hide()
  t.page.show()
  await t.page.submit(input)
  await Promise.all([t.page.retryImages(), t.page.retryImages()])
  assert.deepEqual(t.calls, ['创建', '申请一', '申请二', '申请二', '申请三'])
  assert.equal(t.state().success, true)
  assert.equal(t.state().canRetry, false)
})

test('卖车创建结果不明时锁住重提，切号不续传原图', async () => {
  const t = seller()
  t.deps.submitSellApplication = async () => { t.calls.push('创建'); throw new Error('测试号码') }
  await t.page.submit(input)
  await t.page.submit(input)
  assert.deepEqual(t.calls, ['创建'])
  assert.equal(t.state().locked, true)
  assert.equal(t.state().success, false)
  assert.doesNotMatch(t.state().message, /测试号码/)
  const other = seller()
  await other.page.submit(input)
  other.login('乙')
  other.page.show()
  await other.page.retryImages()
  assert.equal(other.state().locked, false)
  assert.deepEqual(other.calls, ['创建', '申请一', '申请二'])
})

test('创建回执迟到时切号或退出，不启动上传', async () => {
  for (const next of ['', '乙']) {
    const t = seller()
    const old = t.page.submit(input)
    t.login(next)
    t.page.show()
    await old
    assert.deepEqual(t.calls, ['创建'])
    assert.equal(t.state().success, false)
    assert.equal(t.state().locked, false)
  }
})

test('咨询超时不自动重建，下一账号可正常咨询', async () => {
  const t = setup()
  const send = t.deps.submitMallLead
  t.deps.submitMallLead = async () => { await send(); throw new Error('超时') }
  await t.page.lead('车')
  t.deps.submitMallLead = send
  await t.page.lead('车')
  assert.deepEqual(t.calls, ['咨询'])
  assert.equal(t.state().success, '')
  t.login('乙')
  t.page.show()
  await t.page.lead('车')
  assert.deepEqual(t.calls, ['咨询', '咨询'])
})

test('预约只发送当前车源、时段、幂等键和来源', async () => {
  const t = setup()
  let payload: unknown
  t.deps.submitViewingAppointment = async value => { payload = value; return { id: 'appointment-2' } }
  await t.page.appointment('车', '时段')
  assert.deepEqual(payload, { listingId: '车', slotId: '时段', contact: { source: 'miniprogram' }, idempotencyKey: (payload as { idempotencyKey: string }).idempotencyKey })
  assert.match((payload as { idempotencyKey: string }).idempotencyKey, /^mall-\d+-[a-z0-9]+$/)
})

function actualTransport(t: TestContext, body: unknown) {
  const previous = Reflect.get(globalThis, 'uni')
  t.after(() => { Reflect.set(globalThis, 'uni', previous) })
  const posts: { url: string; data: { idempotencyKey?: string } }[] = []
  let session = '甲'
  let state!: MallIntentState
  Reflect.set(globalThis, 'uni', {
    getStorageSync: () => session,
    request(options: { method: string; url: string; data: { idempotencyKey?: string }; success: (response: { statusCode: number; data: unknown }) => void }) {
      assert.equal(options.method, 'POST')
      posts.push({ url: options.url, data: options.data })
      options.success({ statusCode: 200, data: body })
    }
  })
  const page = createMallIntent({ session: () => session, submitMallLead, submitViewingAppointment, onChange: next => { state = next } })
  page.show()
  return { page, posts, state: () => state, respond: (next: unknown) => { body = next }, switchAccount: () => { session = '乙'; page.show() } }
}

test('真实封装收到 HTTP 200 截断正文，同账号同车再次点击及隐藏重进仅发一次咨询', async t => {
  const f = actualTransport(t, '{"code":0,"data":')
  await f.page.lead('车一')
  await f.page.lead('车一')
  assert.equal(f.posts.length, 1)
  assert.match(f.posts[0].url, /\/v1\/mall\/leads$/)
  f.page.hide()
  f.page.show()
  await f.page.lead('车一')
  assert.equal(f.posts.length, 1)
  assert.equal(f.state().success, '')
  assert.equal(f.state().uncertain, true)
  assert.match(f.state().message, /查看本人进度/)
  f.respond({ code: 0, data: { id: '有效编号' } })
  await f.page.lead('车二')
  assert.equal(f.state().success, 'lead')
  f.switchAccount()
  await f.page.lead('车一')
  assert.equal(f.posts.length, 3)
  assert.equal(f.state().success, 'lead')
})

for (const kind of ['lead', 'appointment'] as const) {
  test(`真实封装 HTTP 200 code=0 空回执或编号异常不能报告成功 ${kind}`, async t => {
    const f = actualTransport(t, null)
    for (const [index, data] of [null, undefined, {}, [], { id: '' }, { id: '  ' }, { id: 7 }, { id: {} }, { id: ' 编号 ' }].entries()) {
      const car = `车${index}`
      const send = () => kind === 'lead' ? f.page.lead(car) : f.page.appointment(car, '时段')
      const start = f.posts.length
      f.respond({ code: 0, data })
      await send()
      assert.equal(f.state().success, '')
      assert.equal(f.state().uncertain, true)
      assert.match(f.state().message, /查看本人进度/)
      f.respond({ code: 0, data: { id: 'valid-1', listingId: car, slotId: '时段', status: 'requested' } })
      await send()
      if (kind === 'lead') {
        assert.equal(f.posts.length, start + 1)
        assert.equal(f.state().success, '')
      } else {
        assert.equal(f.posts.length, start + 2)
        assert.ok(f.posts[start].data.idempotencyKey)
        assert.equal(f.posts[start].data.idempotencyKey, f.posts[start + 1].data.idempotencyKey)
        assert.equal(f.state().success, 'appointment')
      }
    }
  })
}

test('本人取消只释放对应的成功预约和旧键，隐藏返回重约仍防并发', async () => {
  const t = setup()
  let n = 0
  t.deps.submitViewingAppointment = async ({ idempotencyKey }) => {
    t.calls.push(idempotencyKey)
    return { id: `预约${++n}`, listingId: '车', slotId: n === 2 ? '下午' : '上午', status: 'requested' }
  }
  await t.page.appointment('车', '上午')
  await t.page.appointment('车', '下午')
  t.page.hide()
  assert.equal(t.page.releaseCancelled({ ...cancellation, id: '他人预约', slotId: '上午' }), false)
  assert.equal(t.page.releaseCancelled({ ...cancellation, id: '预约1', slotId: '上午' }), true)
  assert.equal(t.page.releaseCancelled({ ...cancellation, id: '预约1', slotId: '上午' }), false)
  t.page.show()
  await t.page.appointment('车', '下午')
  assert.equal(t.calls.length, 2)
  await Promise.all([t.page.appointment('车', '上午'), t.page.appointment('车', '上午')])
  assert.equal(t.calls.length, 3)
  assert.notEqual(t.calls[2], t.calls[0])
  assert.equal(t.page.releaseCancelled({ ...cancellation, id: '预约1', slotId: '上午' }), false)
  await t.page.appointment('车', '上午')
  assert.equal(t.calls.length, 3)
  t.login('乙')
  assert.equal(t.page.releaseCancelled({ ...cancellation, id: '预约3', slotId: '上午' }), false)
  t.page.show()
  assert.equal(t.page.releaseCancelled({ ...cancellation, id: '预约2', slotId: '下午' }), false)
  t.page.dispose()
  assert.equal(t.page.releaseCancelled({ ...cancellation, id: '预约3', slotId: '上午' }), false)
})

for (const lost of [1, 10, 20]) {
  test(`20张第${lost}张已保存但回执丢失，原申请按原键续传`, async t => {
    const previous = Reflect.get(globalThis, 'uni')
    t.after(() => { Reflect.set(globalThis, 'uni', previous) })
    const keys = new Map<string, string>()
    const attempts: string[] = []
    const images = Array.from({ length: 20 }, (_, i) => `图片${i + 1}`)
    Reflect.set(globalThis, 'uni', {
      getStorageSync: () => '测试会话',
      uploadFile(req: { filePath: string; header: Record<string, string>; success: (response: unknown) => void; fail: () => void }) {
        const key = req.header['Idempotency-Key']
        attempts.push(key)
        if (!keys.has(key)) keys.set(key, req.filePath)
        if (attempts.length === lost) return req.fail()
        req.success({ statusCode: 200, data: JSON.stringify({ code: 0, data: { applicationId: '申请', assetId: keys.get(key) } }) })
      }
    })
    const s = seller()
    Object.assign(s.deps, { uploadSellApplicationImage })
    await s.page.submit({ ...input, images })
    assert.equal(s.state().success, false)
    assert.equal(s.state().canRetry, true)
    await Promise.all([s.page.retryImages(), s.page.retryImages()])
    assert.deepEqual(s.calls, ['创建'])
    assert.equal(attempts.length, 21)
    assert.equal(attempts[lost], attempts[lost - 1])
    assert.equal(attempts.every(k => typeof k === 'string' && k.length >= 8), true)
    assert.deepEqual([...keys.values()], images)
    assert.equal(s.state().success, true)
  })
}

const booking = { listingId: '车', slotId: '上午', id: '原单', status: 'requested', startsAt: '2026-12-26T01:00:00Z' }
const cancellation = { id: booking.id, listingId: booking.listingId, slotId: booking.slotId, status: 'cancelled' } as const

function combined() {
  const t = setup()
  const events: unknown[] = []
  let refreshes = 0
  let confirmed = false
  const progress = createMallProgress({
    session: t.deps.session, confirm: async () => true, onChange: () => {},
    getMyMallProgress: async () => ({ leads: [], applications: [], appointments: [{ ...booking, status: confirmed ? 'cancelled' : 'requested' }] }),
    cancelViewingAppointment: async () => { confirmed = true; return { ...cancellation, leadId: '内部' } },
    onCancelled: value => { events.push(value); if (t.page.releaseCancelled(value)) refreshes++ }
  })
  const send = () => t.page.appointment(booking.listingId, booking.slotId)
  const cancel = async () => {
    t.page.hide()
    await progress.show()
    await progress.cancel(booking.id)
    t.page.show()
  }
  return { ...t, send, cancel, events, refreshes: () => refreshes }
}

for (const mode of ['已落库', '新键丢回执', '原请求未到', '同账号另一台设备', '错号', '错槽', '错车', '未知', '切号', '隐藏重进', '再次取消']) {
  test(`容量一两工厂取消重约，${mode}`, async () => {
    const t = combined()
    const active = { ...booking, id: '新单' }
    t.deps.submitViewingAppointment = async ({ idempotencyKey }) => {
      t.calls.push(idempotencyKey)
      if (t.calls.length === 1) throw new Error('未收到回执')
      if (t.calls.length === 2) {
        if (mode === '原请求未到') return active
        if (mode === '同账号另一台设备') return { ...active, status: 'confirmed' }
        if (mode === '错号') return { ...cancellation, id: '其他单' }
        if (mode === '错槽') return { ...cancellation, slotId: '下午' }
        if (mode === '错车') return { ...cancellation, listingId: '其他车' }
        if (mode === '未知') return null
        await Promise.resolve() // 两次点击均发生在旧会话中，随后切号，再收到旧请求回执。
        if (mode === '切号') { t.login('乙'); t.page.show() }
        if (mode === '隐藏重进') { t.page.hide(); t.page.show() }
        return cancellation
      }
      if (mode === '新键丢回执' && t.calls.length === 3) throw new Error('再次丢失')
      if (mode === '再次取消') return cancellation
      return active
    }
    await t.send()
    assert.equal(t.state().uncertain, true)
    await t.cancel()
    assert.equal(t.calls.length, 1)
    assert.deepEqual(t.events, [cancellation])
    assert.equal(t.refreshes(), 1)
    await Promise.all([t.send(), t.send()])
    assert.equal(t.calls[0], t.calls[1])
    const retry = ['已落库', '新键丢回执', '再次取消'].includes(mode)
    assert.equal(t.calls.length, retry ? 3 : 2)
    if (retry) assert.notEqual(t.calls[1], t.calls[2])
    assert.equal(t.state().success, ['已落库', '原请求未到', '同账号另一台设备'].includes(mode) ? 'appointment' : '')
    if (mode === '新键丢回执') {
      await t.send()
      assert.equal(t.calls[3], t.calls[2])
      assert.equal(t.state().success, 'appointment')
    }
  })
}

test('没有本人取消证据时旧键重放取消、无状态、错槽或终态回执均不成功也不换键', async () => {
  const t = combined()
  for (const receipt of [cancellation, { id: '单' }, { ...booking, slotId: '下午' }, { ...booking, status: 'completed' }]) {
    t.deps.submitViewingAppointment = async ({ idempotencyKey }) => { t.calls.push(idempotencyKey); return receipt }
    await t.send()
    assert.equal(t.state().success, '')
  }
  assert.equal(t.calls.length, 4)
  assert.equal(new Set(t.calls).size, 1)
})

test('容量一按键重放先于余量校验，取消后手动双击只新增一单', async () => {
  const orders = new Map<string, typeof booking>()
  const keys: string[] = []
  let refreshes = 0
  let state!: MallIntentState
  const detail = createMallIntent({
    session: () => '甲', onChange: value => { state = value }, submitMallLead: async () => assert.fail(),
    submitViewingAppointment: async ({ idempotencyKey }) => {
      keys.push(idempotencyKey)
      const replay = orders.get(idempotencyKey)
      if (replay) return { ...replay }
      if ([...orders.values()].some(item => item.status === 'requested')) throw { statusCode: 409 }
      const order = { ...booking, id: `预约${orders.size + 1}` }
      orders.set(idempotencyKey, order)
      if (orders.size === 1) throw new Error('写入后丢失回执')
      return { ...order }
    }
  })
  const progress = createMallProgress({
    session: () => '甲', confirm: async () => true, onChange: () => {},
    getMyMallProgress: async () => ({ leads: [], applications: [], appointments: [...orders.values()] }),
    cancelViewingAppointment: async id => {
      const order = [...orders.values()].find(item => item.id === id)!
      order.status = 'cancelled'
      return { ...order }
    },
    onCancelled: event => { if (detail.releaseCancelled(event)) refreshes++ }
  })
  detail.show()
  const submit = () => detail.appointment(booking.listingId, booking.slotId)
  await submit()
  assert.equal(state.uncertain, true)
  detail.hide()
  await progress.show()
  await progress.cancel('预约1')
  detail.show()
  assert.equal(refreshes, 1)
  assert.equal(keys.length, 1)
  await Promise.all([submit(), submit()])
  await submit()
  assert.equal(keys.length, 3)
  assert.equal(keys[0], keys[1])
  assert.notEqual(keys[1], keys[2])
  assert.deepEqual([...orders.values()].map(item => item.status), ['cancelled', 'requested'])
  assert.equal(state.success, 'appointment')
})

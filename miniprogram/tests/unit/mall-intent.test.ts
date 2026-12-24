import test, { type TestContext } from 'node:test'
import { submitMallLead, submitViewingAppointment } from '../../api/mall.ts'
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
    submitViewingAppointment: async ({ idempotencyKey }: { idempotencyKey: string }): Promise<unknown> => { calls.push(idempotencyKey); return { id: 'appointment-1' } }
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
      f.respond({ code: 0, data: { id: 'valid-1' } })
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

import test from 'node:test'
import assert from 'node:assert/strict'
import { createMallProgress, createMallSession, type MallProgressState } from '../../utils/mall-progress.ts'

const row = { id: 'a', status: 'requested', startsAt: '2026-12-24T20:00:00Z', contact: '隐私', leadId: '内部' }
function setup() {
  let session = '甲'
  let state!: MallProgressState
  const calls: string[] = []
  let cancelled = false
  const deps = {
    session: () => session,
    onChange: (next: MallProgressState) => { state = next },
    get: async (path: string): Promise<{ data: unknown }> => {
      calls.push(path)
      return { data: path.endsWith('/leads') ? [{ id: 'l', status: 'won', createdAt: row.startsAt, message: '隐私' }] : [cancelled ? { ...row, status: 'cancelled' } : row] }
    },
    getMyMallProgress: async () => {
      const [leads, appointments] = await Promise.all([deps.get('/v1/mall/me/leads'), deps.get('/v1/mall/me/viewing-appointments')])
      return { leads: leads.data, appointments: appointments.data, applications: [{id: 's', createdAt: row.startsAt, status: 'reviewing', contact: '隐私'}] }
    },
    confirm: async () => true,
    cancelViewingAppointment: async (id: string) => { calls.push(id); cancelled = true }
  }
  return { deps, calls, page: createMallProgress(deps), state: () => state, login: (id: string) => { session = id } }
}

test('直达和取消登录不读取，登录返回投影三类，退出清空', async () => {
  const t = setup()
  t.login('')
  await t.page.show()
  await t.page.show()
  assert.equal(t.state().phase, 'loggedOut')
  assert.deepEqual(t.calls, [])
  t.login('甲')
  await t.page.show()
  assert.deepEqual(t.calls, ['/v1/mall/me/leads', '/v1/mall/me/viewing-appointments'])
  assert.deepEqual(t.state().appointments, [{ id: 'a', label: '待确认', time: '2026-12-25 04:00', canCancel: true }])
  assert.equal(t.state().applications[0].label, '评估中')
  assert.equal(t.state().leads[0].label, '咨询已结束')
  assert.doesNotMatch(JSON.stringify(t.state()), /隐私|内部|甲/)
  t.login('')
  await t.page.show()
  assert.deepEqual(t.state().appointments, [])
})

test('隐藏再进入丢弃旧请求的成功和失败，销毁后不发布', async () => {
  for (const fail of [true, false]) {
    const t = setup()
    const original = t.deps.get
    let reject!: (reason: Error) => void
    let resolve!: (value: { data: unknown }) => void
    const wait = new Promise<{ data: unknown }>((ok, error) => { resolve = ok; reject = error })
    t.deps.get = () => wait
    const old = t.page.show()
    t.page.hide()
    t.login('乙')
    t.deps.get = original
    await t.page.show()
    const current = t.state()
    if (fail) reject(new Error('隐私'))
    else resolve({ data: [] })
    await old
    assert.equal(t.state(), current)
    t.page.dispose()
    const final = t.state()
    await t.page.show()
    assert.equal(t.state(), final)
  }
})

test('失败清空，重试恢复，非法编号、重复点击、已取消均不重复写', async () => {
  const t = setup()
  await t.page.show()
  const original = t.deps.get
  t.deps.get = async () => { throw new Error('隐私') }
  await t.page.retry()
  assert.equal(t.state().phase, 'error')
  assert.deepEqual(t.state().leads, [])
  assert.doesNotMatch(t.state().message, /隐私/)
  t.deps.get = original
  await t.page.retry()
  await t.page.cancel('x')
  await Promise.all([t.page.cancel('a'), t.page.cancel('a')])
  await t.page.cancel('a')
  assert.deepEqual(t.calls.filter(x => !x.startsWith('/')), ['a'])
  assert.equal(t.state().appointments[0].canCancel, false)
})

test('确认框中切号不执行取消，拒绝确认不写', async () => {
  const t = setup()
  await t.page.show()
  t.deps.confirm = async () => false
  await t.page.cancel('a')
  assert.equal(t.state().cancelling, false)
  t.deps.confirm = async () => { t.login('乙'); return true }
  await t.page.cancel('a')
  assert.equal(t.calls.includes('a'), false)
  assert.deepEqual(t.state().appointments, [])
})

test('取消结果未知时清空并允许重新读取，未到店不可取消', async () => {
  const t = setup()
  await t.page.show()
  t.deps.cancelViewingAppointment = async () => { throw new Error('隐私') }
  await t.page.cancel('a')
  assert.equal(t.state().phase, 'error')
  assert.doesNotMatch(t.state().message, /隐私/)
  t.deps.get = async path => ({ data: path.endsWith('/leads') ? [] : [{ ...row, status: 'no_show' }] })
  await t.page.retry()
  assert.equal(t.state().appointments[0].label, '未到店')
  assert.equal(t.state().appointments[0].canCancel, false)
})

test('会话仅暴露内存代次，退出再登录和换号、换令牌均失效', t => {
  const original = Reflect.get(globalThis, 'uni')
  t.after(() => { Reflect.set(globalThis, 'uni', original) })
  let token = '隐私凭证'
  let user: unknown = JSON.stringify({ id: '甲' })
  Reflect.set(globalThis, 'uni', { getStorageSync: (key: string) => key === 'token' ? token : user })
  const session = createMallSession()
  const initial = session()
  assert.match(initial, /^\d+$/)
  assert.equal(session(), initial)
  user = { id: '乙' }
  const changed = session()
  assert.notEqual(changed, initial)
  token = '新凭证'
  const renewed = session()
  assert.notEqual(renewed, changed)
  token = ''
  assert.equal(session(), '')
  token = '新凭证'
  assert.notEqual(session(), renewed)
  user = '非法格式'
  assert.equal(session(), '')
})

import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'

for (const [name, file, customer] of [
  ['customer', '../../miniprogram/pages/order/cooperation.vue', true],
  ['staff', '../../mobile-admin/pages/cooperation/index.vue', false]
]) {
  test(`${name} handover refresh and pagination keep the cursor on failure`, async () => {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8')
    assert.match(source, /@tap="load\(\)"/)
    const script = source.match(/<script setup>([\s\S]*?)<\/script>/)[1]
      .replace(/^import .*$/gm, '')
      .replaceAll('import.meta.env', 'env')
    const requests = []
    let fail = false
    const state = runInNewContext(`${script}\n;({load, items, page, error})`, {
      env: {}, ref: value => ({ value }), onShow() {},
      uni: { getStorageSync: () => 'test-token' }, getAccessToken: () => 'test-token',
      get: async (_url, { page }) => {
        requests.push(page)
        if (fail) throw new Error('测试读取失败')
        const data = { items: [`交接-${page}`], total: 3 }
        return customer ? { data } : data
      }
    })
    await state.load()
    await state.load(true)
    fail = true
    await state.load()
    assert.equal(state.error.value, '测试读取失败')
    assert.equal(state.page.value, 2)
    assert.deepEqual([...state.items.value], ['交接-1', '交接-2'])
    await state.load(true)
    assert.equal(state.page.value, 2)
    fail = false
    await state.load(true)
    assert.deepEqual([...state.items.value], ['交接-1', '交接-2', '交接-3'])
    await state.load()
    assert.deepEqual([...state.items.value], ['交接-1'])
    assert.equal(state.page.value, 1)
    assert.deepEqual(requests, [1, 2, 1, 3, 3, 1])
  })
}

test('staff handover suppresses duplicate confirmation and preserves the request ID after failure', async () => {
  const source = readFileSync(new URL('../../mobile-admin/pages/cooperation/index.vue', import.meta.url), 'utf8')
  const script = source.match(/<script setup>([\s\S]*?)<\/script>/)[1]
    .replace(/^import .*$/gm, '').replaceAll('import.meta.env', 'env')
  const calls = [], modals = [], store = new Map()
  const state = runInNewContext(`${script}\n;({move, handover, busy})`, {
    env: {}, ref: value => ({ value }), onShow() {},
    uni: { showModal: modal => modals.push(modal), getStorageSync: key => store.get(key),
      setStorageSync: (key, value) => store.set(key, value), removeStorageSync: key => store.delete(key) },
    post: async (url, body) => {
      calls.push([url, body])
      if (calls.length === 1) throw new Error('网络中断')
      return { id: 'test' }
    }
  })
  const item = { id: 'test', version: 2 }
  const first = state.handover(item, 'pickup')
  await state.move(item, 'entry')
  assert.equal(modals.length, 1)
  modals[0].success({ confirm: true })
  await first
  const retry = state.handover(item, 'pickup')
  modals[1].success({ confirm: true })
  await retry
  assert.equal(calls.length, 2)
  assert.equal(calls[0][1].requestId, calls[1][1].requestId)
  assert.equal(calls[1][1].confirmedOnSite, true)
  assert.equal(store.size, 0)
  const cancelled = state.move(item, 'entry')
  modals[2].success({ confirm: false })
  await cancelled
  assert.equal(state.busy.value, false)
  assert.equal(calls.length, 2)
})

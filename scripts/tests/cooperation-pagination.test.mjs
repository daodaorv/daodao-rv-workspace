import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'

test('customer handover refresh and pagination keep the cursor on failure', async () => {
  const source = readFileSync(new URL('../../miniprogram/pages/order/cooperation.vue', import.meta.url), 'utf8')
  assert.match(source, /@tap="load\(\)"/)
  const script = source.match(/<script setup>([\s\S]*?)<\/script>/)[1]
    .replace(/^import .*$/gm, '')
    .replaceAll('import.meta.env', 'env')
  const requests = []
  let fail = false
  const state = runInNewContext(`${script}\n;({load, items, page, error})`, {
    env: { VITE_COOPERATION_MANAGEMENT_ENABLED: 'true', VITE_UNIFIED_ACCEPTANCE_ENABLED: 'true' },
    ref: value => ({ value }), computed: getter => ({ get value() { return getter() } }), onShow() {},
    uni: { getStorageSync: () => 'test-token' }, getAccessToken: () => 'test-token',
    get: async (_url, { page }) => {
      requests.push(page)
      if (fail) throw new Error('测试读取失败')
      const data = { items: [`交接-${page}`], total: 3 }
      return { data }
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

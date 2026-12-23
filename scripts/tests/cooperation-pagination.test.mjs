import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'

test('四端示例配置显式关闭合作交接、统一验收和分润', () => {
  for (const project of ['backend', 'admin-console', 'mobile-admin', 'miniprogram']) {
    const lines = readFileSync(new URL(`../../${project}/.env.example`, import.meta.url), 'utf8').split(/\r?\n/)
    for (const flag of ['COOPERATION_MANAGEMENT_ENABLED', 'UNIFIED_ACCEPTANCE_ENABLED', 'COMMISSION_MANAGEMENT_ENABLED']) {
      const key = project === 'backend' ? flag : `VITE_${flag}`
      assert.deepEqual(lines.filter(line => line.startsWith(`${key}=`)), [`${key}=false`], `${project} ${key}`)
    }
  }
})

test('customer handover refresh and pagination keep the cursor on failure', async () => {
  const source = readFileSync(new URL('../../miniprogram/pages/order/cooperation.vue', import.meta.url), 'utf8')
  assert.match(source, /@tap="load\(\)"/)
  const script = source.match(/<script setup>([\s\S]*?)<\/script>/)[1]
    .replace(/^import .*$/gm, '')
    .replaceAll('import.meta.env', 'env')
  const requests = []
  const user = { userInfo: { phone: '13800000000' }, syncUserInfoFromStorage() {} }
  const cooperationPhoneRequired = '该账号未绑定手机号，请先让对方绑定手机号'
  let failure = ''
  let show
  const state = runInNewContext(`${script}\n;({load, items, page, error, needsPhone})`, {
    env: { VITE_COOPERATION_MANAGEMENT_ENABLED: 'true', VITE_UNIFIED_ACCEPTANCE_ENABLED: 'true' },
    ref: value => ({ value }), computed: getter => ({ get value() { return getter() } }),
    onShow(callback) { show = callback },
    useUserStore: () => user, hasMainlandMobile: phone => /^1[3-9]\d{9}$/.test(phone), cooperationPhoneRequired,
    uni: { getStorageSync: () => 'test-token' },
    get: async (_url, { page }) => {
      requests.push(page)
      if (failure) throw new Error(failure)
      const data = { items: [`交接-${page}`], total: 3 }
      return { data }
    }
  })
  await state.load()
  await state.load(true)
  failure = '测试读取失败'
  await state.load()
  assert.equal(state.error.value, '测试读取失败')
  assert.equal(state.page.value, 2)
  assert.deepEqual([...state.items.value], ['交接-1', '交接-2'])
  await state.load(true)
  assert.equal(state.page.value, 2)
  failure = ''
  await state.load(true)
  assert.deepEqual([...state.items.value], ['交接-1', '交接-2', '交接-3'])
  await state.load()
  assert.deepEqual([...state.items.value], ['交接-1'])
  assert.equal(state.page.value, 1)
  assert.deepEqual(requests, [1, 2, 1, 3, 3, 1])

  user.userInfo.phone = 'wechat_placeholder'
  show()
  await state.load()
  assert.equal(state.needsPhone.value, true)
  assert.equal(requests.length, 6)

  user.userInfo.phone = '13800000000'
  show()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(state.needsPhone.value, false)
  assert.equal(requests.length, 7)

  failure = cooperationPhoneRequired
  await state.load()
  assert.equal(state.needsPhone.value, true)
  assert.equal(state.error.value, '')
  assert.equal(state.items.value.length, 0)
})

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { setImmediate } from 'node:timers/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const require = createRequire(import.meta.url)
const ts = require('../../../backend/node_modules/typescript')
const source = readFileSync(new URL('../../pages/index/index.vue', import.meta.url), 'utf8')
const script = source.match(/<script setup lang="ts">([\s\S]+?)<\/script>/)[1]
const compiled = ts.transpileModule(`${script}\nexport { unreadCount, openNotifications }`, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText

function setup() {
  const page = {}
  const calls = []
  const pending = []
  const state = { loggedIn: false }
  let show
  const deps = {
    vue: { ref: value => ({ value }), onMounted() {} },
    '@dcloudio/uni-app': { onShow: callback => { show = callback } },
    '@/utils/auth': {
      isLoggedIn: () => {
        calls.push(['登录状态'])
        return state.loggedIn
      },
      requireLogin: url => {
        calls.push(['登录校验', url])
        return state.loggedIn
      }
    },
    '@/api/notification': {
      getUnreadNotifications: () => {
        calls.push(['查询未读'])
        return new Promise((resolve, reject) => { pending.push({ resolve, reject }) })
      }
    },
    '@/api/content': { getBanners: async () => [], getNotices: async () => [] },
    '@/api/community': { getPosts: async () => ({ list: [] }) }
  }
  const uni = {
    navigateTo: ({ url }) => calls.push(['跳转', url]),
    showToast: ({ title }) => calls.push(['提示', title])
  }
  runInNewContext(compiled, { exports: page, require: name => deps[name], uni })
  return { page, calls, pending, state, show }
}

test('访客打开首页仅检查登录状态，点击铃铛交给登录入口处理', () => {
  assert.match(source, /<view class="navbar-bell-btn"[^>]*@tap="openNotifications"/)
  assert.match(source, /<view v-if="unreadCount > 0" class="navbar-bell-dot"/)
  const { page, calls, state, show } = setup()
  show()
  assert.equal(page.unreadCount.value, 0)
  page.openNotifications()
  assert.deepEqual(calls, [['登录状态'], ['登录校验', '/pages/profile-sub/notifications']])

  state.loggedIn = true
  page.openNotifications()
  assert.deepEqual(calls.slice(2), [
    ['登录校验', '/pages/profile-sub/notifications'],
    ['跳转', '/pages/profile-sub/notifications']
  ])
})

test('登录后按未读数显示红点，读完通知返回首页时重新查询并清除红点', async () => {
  const { page, calls, pending, state, show } = setup()
  state.loggedIn = true
  show()
  assert.deepEqual(calls, [['登录状态'], ['查询未读']])
  pending[0].resolve(2)
  await setImmediate()
  assert.equal(page.unreadCount.value, 2)

  page.openNotifications()
  show()
  assert.deepEqual(calls.slice(-2), [['登录状态'], ['查询未读']])
  pending[1].resolve(0)
  await setImmediate()
  assert.equal(page.unreadCount.value, 0)
})

test('未读接口失败时静默清零', async () => {
  const { page, calls, pending, state, show } = setup()
  state.loggedIn = true
  show()
  pending[0].resolve(1)
  await setImmediate()
  assert.equal(page.unreadCount.value, 1)

  show()
  pending[1].reject(new Error('请求失败'))
  await setImmediate()
  assert.equal(page.unreadCount.value, 0)
  assert.deepEqual(calls, [['登录状态'], ['查询未读'], ['登录状态'], ['查询未读']])
})

test('旧请求的成功或失败回包不会覆盖较新的首页状态', async () => {
  const { page, calls, pending, state, show } = setup()
  state.loggedIn = true
  show()
  show()
  pending[1].resolve(3)
  await setImmediate()
  pending[0].reject(new Error('旧请求失败'))
  await setImmediate()
  assert.equal(page.unreadCount.value, 3)

  show()
  state.loggedIn = false
  show()
  assert.equal(page.unreadCount.value, 0)
  assert.deepEqual(calls.slice(-3), [['登录状态'], ['查询未读'], ['登录状态']])
  pending[2].resolve(5)
  await setImmediate()
  assert.equal(page.unreadCount.value, 0)
})

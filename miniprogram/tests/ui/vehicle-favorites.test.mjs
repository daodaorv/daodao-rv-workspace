import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'

const require = createRequire(import.meta.url)
const ts = require('../../../backend/node_modules/typescript')
const source = readFileSync(new URL('../../pages/profile-sub/favorites.vue', import.meta.url), 'utf8')
const script = source.match(/<script setup lang="ts">([\s\S]+?)<\/script>/)[1]
const compiled = ts.transpileModule(script + '\nexport { favorites, loadFavorites, removeFavorite }', {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText

function setup() {
  const exports = {}, calls = [], notices = []
  const state = { confirm: true, fail: false, token: 'customer-a' }
  const api = {
    getFavoriteVehicles: async () => ({ list: [{ vehicleId: 'vehicle-1', vehicle: null }], total: 1 }),
    setVehicleFavorite: async (id, favorited) => {
      calls.push([id, favorited]); if (state.fail) throw Error('offline')
      return { vehicleId: id, favorited }
    }
  }
  const deps = {
    'vue': { ref: value => ({ value }) },
    '@/api/vehicle': api,
    '@/utils/auth': { getToken: () => state.token, requireLogin: () => true },
    '@/utils/image-url': {},
    '@dcloudio/uni-app': { onShow() {}, onPullDownRefresh() {}, onReachBottom() {} }
  }
  const uni = { stopPullDownRefresh() {}, showModal: async () => ({ confirm: state.confirm }), showToast: msg => notices.push(msg.title) }
  runInNewContext(compiled, { exports, require: name => deps[name], uni })
  return { page: exports, calls, notices, api, state, uni }
}

test('取消确认和写入失败都保留原收藏', async () => {
  const { page, calls, state, notices } = setup()
  await page.loadFavorites(true)
  state.confirm = false
  await page.removeFavorite('vehicle-1')
  assert.equal(calls.length, 0)
  assert.equal(page.favorites.value.length, 1)
  state.confirm = true; state.fail = true
  await page.removeFavorite('vehicle-1')
  assert.deepEqual(calls, [['vehicle-1', false]])
  assert.equal(page.favorites.value.length, 1)
  assert.equal(notices.at(-1), '取消收藏失败，请重试')
})

test('重复点击只提交一次，确认后下架记录可以移除', async () => {
  const { page, calls, api, uni } = setup()
  await page.loadFavorites(true)
  let finish
  uni.showModal = () => new Promise(resolve => { finish = resolve })
  const removing = page.removeFavorite('vehicle-1')
  await page.removeFavorite('vehicle-1')
  assert.equal(calls.length, 0)
  api.getFavoriteVehicles = async () => ({ list: [], total: 0 })
  finish({ confirm: true }); await removing
  assert.deepEqual(calls, [['vehicle-1', false]])
  assert.equal(page.favorites.value.length, 0)
})

test('账号切换时丢弃旧请求的列表结果和取消确认', async () => {
  const { page, calls, api, state, uni } = setup()
  let finish
  api.getFavoriteVehicles = () => new Promise(resolve => { finish = resolve })
  const loading = page.loadFavorites(true)
  state.token = 'customer-b'; finish({ list: [{ vehicleId: 'a-only' }], total: 1 }); await loading
  assert.equal(page.favorites.value.length, 0)
  uni.showModal = async () => { state.token = 'customer-c'; return { confirm: true } }
  await page.removeFavorite('vehicle-1')
  assert.equal(calls.length, 0)
})

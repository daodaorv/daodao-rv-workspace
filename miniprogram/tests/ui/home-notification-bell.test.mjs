import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { setImmediate } from 'node:timers/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const require = createRequire(import.meta.url)
const ts = require('../../../backend/node_modules/typescript')
const home = '/pages/index/index'
const login = '/pages/auth/login'
const completeInfo = '/pages/profile-sub/complete-info'
const notifications = '/pages/profile-sub/notifications'
const source = readFileSync(new URL(`../..${home}.vue`, import.meta.url), 'utf8')

function compile(path, exposed = '') {
  const file = readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
  const script = path.endsWith('.vue') ? file.match(/<script setup lang="ts">([\s\S]+?)<\/script>/)[1] : file
  return ts.transpileModule(script + exposed, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText
}

const homeScript = compile('pages/index/index.vue', '\nexport { unreadCount, openNotifications, communityList, removeCommunityImage }')
const loginScript = compile('pages/auth/login.vue', '\nexport { consentPanel, loginType, usernameForm, handleLogin, handleWechatOneClickLogin, finishWechatLogin, handleOneClickLogin }')
const completeInfoScript = compile('pages/profile-sub/complete-info.vue', '\nexport { userInfo, handleSave, handleSkip }')
const authScript = compile('utils/auth.ts')
const authSessionScript = compile('utils/auth-session.ts')
const consentScript = compile('../shared/ui/consent-panel.ts')

function setup(destination = home, { platform = 'h5', isNewUser = true, selections = {} } = {}) {
  const stack = []
  const storage = new Map()
  const listeners = new Map()
  const pending = []
  const timers = []
  const savedProfiles = []
  const consentCalls = []
  const logger = { debug() {}, info() {}, error() {} }
  let hide, show, load, unload, mount

  function open(url) {
    const [path, query] = url.split('?')
    stack.push({ route: path.slice(1), options: Object.fromEntries(new URLSearchParams(query)) })
  }

  const current = () => '/' + stack.at(-1).route
  const uni = {
    navigateTo: ({ url }) => open(url),
    redirectTo: ({ url }) => { stack.pop(); open(url) },
    navigateBack: () => { stack.pop() },
    switchTab: ({ url }) => { stack.length = 0; open(url) },
    getStorageSync: key => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, value),
    removeStorageSync: key => storage.delete(key),
    $on: (event, listener) => {
      if (!listeners.has(event)) listeners.set(event, new Set())
      listeners.get(event).add(listener)
    },
    $off: (event, listener) => listeners.get(event)?.delete(listener),
    $emit: (event, payload) => {
      for (const listener of listeners.get(event) ?? []) listener(payload)
    },
    login: ({ success }) => success({ code: 'test-code' }),
    showToast() {}
  }
  const account = { token: 'token-A', refreshToken: 'refresh-A', userInfo: { id: 'A', phone: 'wechat_A' } }
  const deps = {
    vue: {
      ref: value => ({ value }), computed: fn => ({ get value() { return fn() } }),
      onMounted: callback => { mount = callback }, onUnmounted() {}, watch() {}
    },
    '@dcloudio/uni-app': {
      onHide: callback => { hide = callback },
      onShow: callback => { show = callback },
      onLoad: callback => { load = callback },
      onUnload: callback => { unload = callback }
    },
    './logger': { logger },
    '@/utils/logger': { logger },
    '@/api/auth': {
      loginWithUsername: async () => account,
      wechatLogin: async () => ({ ...account, isNewUser: true }),
      alipayLogin: async () => ({ ...account, isNewUser }),
      douyinLogin: async () => ({ ...account, isNewUser }),
      getPlatform: () => platform,
      supportOneClickLogin: () => true,
      updateUserProfile: async profile => {
        savedProfiles.push(profile)
        return { avatar: '/avatar.png', avatarAssetId: profile.avatarAssetId }
      }
    },
    '@/api/notification': {
      getUnreadNotifications: () => new Promise((resolve, reject) => { pending.push({ resolve, reject }) })
    },
    '@/api/content': { getBanners: async () => [], getNotices: async () => [] },
    '@/utils/rich-content': { richContentPlainText: () => '' },
    '@/api/community': { getPosts: async () => ({ list: [] }) }
  }

  function run(script) {
    const exports = {}
    runInNewContext(script, {
      exports, require: name => deps[name], uni, getCurrentPages: () => stack,
      setTimeout: (callback, delay) => timers.push({ callback, delay })
    })
    return exports
  }

  open(destination)
  const authSession = run(authSessionScript)
  deps['./auth-session'] = deps['@/utils/auth-session'] = authSession
  const auth = deps['@/utils/auth'] = run(authScript)
  deps['../../../shared/ui/consent-panel'] = run(consentScript)
  const page = run(homeScript)
  const signIn = ({ token = account.token, id = account.userInfo.id } = {}) => auth.saveLoginInfo(token, account.refreshToken, { id })
  const loginPage = () => {
    const page = run(loginScript)
    mount()
    page.consentPanel.value = {
      selections: () => selections,
      clearSelections() {},
      confirmAfterLogin: async (selected, id) => {
        assert.equal(auth.getCurrentUser()?.id, id)
        consentCalls.push({ selected, id })
        return ''
      }
    }
    return page
  }
  const profilePage = () => {
    const page = run(completeInfoScript)
    load(stack.at(-1).options)
    return page
  }
  return {
    page, pending, stack, current, open, uni, auth, authSession, signIn, loginPage, profilePage, savedProfiles, consentCalls,
    hide, show, unload, deps, listeners, finishDelay: () => {
      const index = timers.findIndex(({ delay }) => delay === 1500)
      assert.notEqual(index, -1)
      timers.splice(index, 1)[0].callback()
    }
  }
}

async function finishAccountLogin(fixture) {
  const page = fixture.loginPage()
  page.loginType.value = 'username'
  page.usernameForm.value = { username: 'test-user', password: 'test-password' }
  await page.handleLogin()
  fixture.finishDelay()
}

test('访客点击首页铃铛，已有账号登录后进入通知页并可返回首页', async () => {
  assert.match(source, /<view class="navbar-bell-btn"[^>]*@tap="openNotifications"/)
  assert.match(source, /<view v-if="unreadCount > 0" class="navbar-bell-dot"/)
  const fixture = setup()
  fixture.show()
  assert.equal(fixture.page.unreadCount.value, 0)
  assert.equal(fixture.pending.length, 0)
  fixture.page.openNotifications()
  assert.equal(fixture.current(), login)
  await finishAccountLogin(fixture)
  assert.equal(fixture.current(), notifications)
  fixture.uni.navigateBack()
  assert.equal(fixture.current(), home)
})

test('登录保存本人账号后携带刚才主动勾选的隐私政策实际版本', async () => {
  const selections = { privacy_policy: 3 }
  const fixture = setup(home, { selections })
  fixture.page.openNotifications()
  await finishAccountLogin(fixture)
  assert.deepEqual(fixture.consentCalls, [{ selected: selections, id: 'A' }])
})

for (const [action, handler] of [['保存', 'handleSave'], ['跳过', 'handleSkip']]) {
  test(`新微信账号${action}资料后进入通知页`, async () => {
    const fixture = setup()
    fixture.page.openNotifications()
    const loginPage = fixture.loginPage()
    await loginPage.handleWechatOneClickLogin()
    assert.equal(fixture.current(), login)
    loginPage.finishWechatLogin()
    assert.equal(fixture.current(), completeInfo)
    const profile = fixture.profilePage()
    profile.userInfo.value = { nickname: '测试车友', avatarAssetId: 'asset-A', gender: 0 }
    await profile[handler]()
    assert.equal(fixture.savedProfiles.length, 1)
    fixture.finishDelay()
    assert.equal(fixture.current(), notifications)
    fixture.uni.navigateBack()
    assert.equal(fixture.current(), home)
  })
}

for (const [platform, name] of [['alipay', '支付宝'], ['douyin', '抖音']]) {
  for (const [action, handler] of [['保存', 'handleSave'], ['跳过', 'handleSkip']]) {
    test(`新${name}账号${action}资料后进入通知页`, async () => {
      const fixture = setup(home, { platform })
      fixture.page.openNotifications()
      fixture.loginPage().handleOneClickLogin()
      await setImmediate()
      fixture.finishDelay()
      assert.equal(fixture.current(), completeInfo)
      const profile = fixture.profilePage()
      profile.userInfo.value = { nickname: '测试车友', avatarAssetId: 'asset-A', gender: 0 }
      await profile[handler]()
      assert.equal(fixture.savedProfiles.length, 1)
      fixture.finishDelay()
      assert.equal(fixture.current(), notifications)
      fixture.uni.navigateBack()
      assert.equal(fixture.current(), home)
    })
  }

  test(`${name}一般登录保留已有账号返回上一页和新账号完善资料后回首页`, async () => {
    const route = '/pages/profile-sub/favorites'
    const existing = setup(route, { platform, isNewUser: false })
    existing.auth.requireLogin(route)
    existing.loginPage().handleOneClickLogin()
    await setImmediate()
    existing.finishDelay()
    assert.equal(existing.current(), route)
    assert.equal(existing.stack.length, 1)

    const fresh = setup(route, { platform })
    fresh.auth.requireLogin(route)
    fresh.loginPage().handleOneClickLogin()
    await setImmediate()
    fresh.finishDelay()
    assert.equal(fresh.current(), completeInfo)
    assert.equal(fresh.stack.at(-1).options.redirect, undefined)
    await fresh.profilePage().handleSkip()
    fresh.finishDelay()
    assert.equal(fresh.current(), home)
  })
}

test('一般登录仍返回上一页，安全站内目标仍可用于单页登录回跳', async () => {
  const route = '/pages/profile-sub/favorites'
  const regular = setup(route)
  regular.auth.requireLogin(route)
  await finishAccountLogin(regular)
  assert.equal(regular.current(), route)
  assert.equal(regular.stack.length, 1)

  const direct = setup(`${login}?redirect=${encodeURIComponent(route + '?tab=1')}`)
  await finishAccountLogin(direct)
  assert.equal(direct.current(), route)
  assert.equal(direct.stack.at(-1).options.tab, '1')
})

test('登录和完善资料不跳转到伪装、外部或损坏的通知目标', async () => {
  for (const target of ['https://example.com', '//example.com', '/pages/../profile-sub/notifications', '%', `${notifications}/other`]) {
    const fixture = setup(`${login}?redirect=${encodeURIComponent(target)}`)
    const loginPage = fixture.loginPage()
    await loginPage.handleWechatOneClickLogin()
    loginPage.finishWechatLogin()
    assert.equal(fixture.current(), completeInfo)
    assert.equal(fixture.stack.at(-1).options.redirect, undefined)
  }
  const invalid = setup(`${login}?redirect=%25`)
  await finishAccountLogin(invalid)
  assert.equal(invalid.current(), home)
  const complete = setup(`${completeInfo}?from=login&redirect=${encodeURIComponent('//example.com')}`)
  complete.signIn()
  await complete.profilePage().handleSkip()
  complete.finishDelay()
  assert.equal(complete.current(), home)
})

test('登录后按未读数显示红点，读完通知返回首页时重新查询并清除红点', async () => {
  const { page, pending, show, signIn, current, uni } = setup()
  signIn()
  show()
  pending[0].resolve(2)
  await setImmediate()
  assert.equal(page.unreadCount.value, 2)

  page.openNotifications()
  assert.equal(current(), notifications)
  uni.navigateBack()
  show()
  pending[1].resolve(0)
  await setImmediate()
  assert.equal(page.unreadCount.value, 0)
})

test('未读接口失败时静默清零', async () => {
  const { page, pending, show, signIn } = setup()
  signIn()
  show()
  pending[0].resolve(1)
  await setImmediate()
  assert.equal(page.unreadCount.value, 1)

  show()
  pending[1].reject(new Error('请求失败'))
  await setImmediate()
  assert.equal(page.unreadCount.value, 0)
})

test('旧请求的成功或失败回包不会覆盖较新的首页状态', async () => {
  const { page, pending, show, auth, signIn } = setup()
  signIn()
  show()
  show()
  show()
  pending[2].resolve(3)
  await setImmediate()
  pending[1].resolve(9)
  pending[0].reject(new Error('旧请求失败'))
  await setImmediate()
  assert.equal(page.unreadCount.value, 3)

  show()
  auth.clearLoginInfo()
  show()
  assert.equal(page.unreadCount.value, 0)
  assert.equal(pending.length, 4)
  pending[3].resolve(5)
  await setImmediate()
  assert.equal(page.unreadCount.value, 0)
})

test('同一次首页展示中清除会话、换令牌或换账号后，旧响应不能恢复红点', async () => {
  for (const changeSession of [
    ({ auth }) => auth.clearLoginInfo(),
    ({ signIn }) => signIn({ token: 'token-B' }),
    ({ signIn }) => signIn({ id: 'B' })
  ]) {
    const fixture = setup()
    fixture.signIn()
    fixture.show()
    changeSession(fixture)
    fixture.pending[0].resolve(5)
    await setImmediate()
    assert.equal(fixture.page.unreadCount.value, 0)
  }
})

test('会话清除时，首页已显示的红点在没有在途请求时也立即消失', async () => {
  for (const clearSession of [
    ({ auth }) => auth.clearLoginInfo(),
    ({ authSession }) => authSession.emitAuthExpired('unauthorized')
  ]) {
    const fixture = setup()
    fixture.signIn()
    fixture.show()
    fixture.pending[0].resolve(5)
    await setImmediate()
    assert.equal(fixture.page.unreadCount.value, 5)

    clearSession(fixture)
    assert.equal(fixture.page.unreadCount.value, 0)
    assert.equal(fixture.pending.length, 1)

    fixture.unload()
    assert.equal(fixture.listeners.get(fixture.authSession.AUTH_SESSION_CLEARED_EVENT).size, 0)
  }
})

test('清除会话会作废在途请求，即使相同会话凭据已重新写入', async () => {
  const fixture = setup()
  fixture.signIn()
  fixture.show()
  fixture.auth.clearLoginInfo()
  fixture.signIn()
  fixture.pending[0].resolve(5)
  await setImmediate()
  assert.equal(fixture.page.unreadCount.value, 0)
})

test('首页社区推荐忽略后台迟到响应和旧图片错误，当前坏图只影响自身', async () => {
  const { show, hide, page, deps, unload } = setup()
  const pending = []
  deps['@/api/community'].getPosts = () => new Promise(resolve => pending.push(resolve))
  const result = image => ({ list: [{ id: 'a', images: [image] }, { id: 'b', images: ['second'] }] })
  show()
  hide()
  show()
  pending[1](result('current'))
  await setImmediate()
  pending[0](result('late'))
  await setImmediate()
  const old = page.communityList.value[0]
  assert.equal(old.image, 'current')
  show()
  pending[2](result('new'))
  await setImmediate()
  page.removeCommunityImage(old)
  const [first, second] = page.communityList.value
  assert.equal(first.image, 'new')
  page.removeCommunityImage(first)
  assert.equal(first.image, '')
  assert.equal(second.image, 'second')
  show()
  unload()
  pending[3](result('unloaded'))
  await setImmediate()
  assert.ok(!page.communityList.value.some(row => row.image === 'unloaded'))
})

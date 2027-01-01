import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import test from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('../../backend/node_modules/typescript')
const vue = require('../../admin-console/node_modules/vue')
const source = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
const compile = script => ts.transpileModule(script, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const common = {}
runInNewContext(compile(source('shared/ui/consent-panel.ts')), { exports: common })

const phoneA = '13900000000', phoneB = '13700000000'
const entries = [
  ['移动管理端登录', 'mobile-admin/pages/login/index.vue', 'value => { phone.value = value }', 'submit'],
  ['PC 管理端登录', 'admin-console/src/modules/auth/pages/LoginPage.vue', 'value => { form.phone = value; form.password = "合成密码" }', 'handleSubmit'],
  ['小程序登录', 'miniprogram/pages/auth/login.vue', 'value => { phoneForm.value.phone = value }', 'handleLogin'],
  ['小程序注册', 'miniprogram/pages/auth/register.vue', 'value => { formData.value.phone = value; formData.value.code = "123456" }', 'handleRegister'],
]

function fixture(entry, wait = async () => {}, consentApi) {
  const [, path, setPhone, submit] = entry
  let identity = '', authenticatedPhone = '', selected = {}
  let succeeds = false
  const posts = [], pending = [], redirects = [], notices = [], exports = {}
  const reset = () => { selected = {} }
  const authenticate = async phone => {
    await wait(phone)
    if (!succeeds) throw new Error('合成失败')
    authenticatedPhone = phone
    identity = phone === phoneA ? 'A' : 'B'
    return { token: 'synthetic-token', userInfo: { id: identity, phone }, isNewUser: false }
  }
  const auth = { get profile() { return { id: identity } }, permissionSet: new Set(), login: params => authenticate(params.phone) }
  const dependencies = {
    vue: { ...vue, onMounted() {}, onUnmounted() {} },
    'vue-router': { useRouter: () => ({ push: path => redirects.push(path) }), useRoute: () => ({ query: {} }) },
    'element-plus': { ElMessageBox: { alert: async notice => { notices.push(notice) } } },
    '@/stores/auth': { useAuthStore: () => auth }, '@/config/business-features': {},
    '../../utils/api.js': { getSessionAccountId: () => identity, login: authenticate, request: async () => ({ id: identity, phone: authenticatedPhone }) },
    '@dcloudio/uni-app': { onLoad() {}, onHide() {}, onShow() {} },
    '@/utils/auth': { getCurrentUser: () => ({ id: identity }), saveLoginInfo() {} },
    '@/api/auth': { login: params => authenticate(params.phone), loginWithCode: authenticate, register: params => authenticate(params.phone), wechatLogin: () => authenticate(phoneB) },
    '@/utils/logger': { logger: { debug() {}, error() {} } },
  }
  const model = consentApi && common.createConsentPanel(common.consentPanelState(), async () => consentApi, () => identity)
  const panel = {
    selections: () => ({ ...selected }), reset, refresh: async () => { reset() }, clearSelections: reset,
    confirmAfterLogin: async (picked, account, current = () => true) => {
      if (model) return model.submit(picked, account, current)
      if (!current()) return ''
      for (const [businessType, version] of Object.entries(picked)) posts.push({ account, businessType, version })
      return ''
    },
  }
  panel.prepareLoginConfirmation = (picked, current) => account => panel.confirmAfterLogin(picked, account, current)
  const script = source(path).match(/<script setup[^>]*>([\s\S]+?)<\/script>/)[1].replaceAll('import.meta.env','env')
  runInNewContext(compile(`${script}
    consentPanel.value = stubPanel
    ${submit === 'submit' ? 'password.value = "合成密码"' : ''}
    export const target = ${setPhone}; export const start = ${submit};
    ${path.endsWith('/auth/login.vue') ? 'export const switchToPassword = () => { phoneLoginMethod.value = "password" }; export const switchToWechat = handleWechatOneClickLogin;' : ''}`), {
    exports, stubPanel: panel, env: {}, require: name => name.includes('/shared/ui/consent-panel') ? common : dependencies[name] ?? {},
    uni: { showToast() {}, showModal: options => { notices.push(options.content); options.complete?.() }, login: options => options.success({ code: 'mock-code' }) },
    setTimeout: callback => pending.push(callback),
  })
  return { ...exports, posts, redirects, notices, checked: () => selected, choose: version => { selected = { privacy_policy: version } }, success: () => { succeeds = true } }
}

for (const entry of entries) {
  test(`${entry[0]}记录功能关闭时登录成功且不访问本人接口或弹框`, async () => {
    const calls = []
    const flow = fixture(entry, undefined, {
      getPublishedAgreements: async () => ({ documents: [], consentRecordingEnabled: false }),
      getMyConsents: async () => { calls.push('GET'); throw new Error('服务未开启') },
      confirmMyConsent: async () => { calls.push('POST'); throw new Error('服务未开启') },
    })
    flow.target(phoneB); flow.choose(3); flow.success()
    await flow.start()
    assert.deepEqual(calls, [])
    assert.deepEqual(flow.notices, [])
    if (entry[1].startsWith('admin-console/')) assert.deepEqual(flow.redirects, ['/'])
  })
  test(`${entry[0]}甲失败后改乙，必须立即清空，乙仅提交重新勾选的版本`, async () => {
    const flow = fixture(entry)
    flow.target(phoneA); flow.choose(3); await flow.start()
    flow.target(phoneB)
    assert.deepEqual(flow.checked(), {}, '换号当下清空')
    flow.success(); await flow.start()
    assert.deepEqual(flow.posts, [], '乙未勾选不允许提交')
    flow.choose(4); await flow.start()
    assert.deepEqual(flow.posts, [{ account: 'B', businessType: 'privacy_policy', version: 4 }])
  })
  test(`${entry[0]}切换身份后，甲在途登录成功也不能提交旧选择`, async () => {
    let release
    const paused = new Promise(resolve => { release = resolve })
    const flow = fixture(entry, () => paused)
    flow.target(phoneA); flow.choose(3); flow.success()
    const attempt = flow.start()
    flow.target(phoneB); release(); await attempt
    assert.deepEqual(flow.posts, [])
    assert.deepEqual(flow.checked(), {})
  })
}

test('小程序从验证码切密码或微信时清除上一种方式的选择', async () => {
  const flow = fixture(entries[2]); flow.target(phoneA); flow.choose(3); flow.switchToPassword()
  assert.deepEqual(flow.checked(), {})
  flow.choose(4); flow.success(); await flow.switchToWechat()
  assert.deepEqual(flow.posts, [])
})

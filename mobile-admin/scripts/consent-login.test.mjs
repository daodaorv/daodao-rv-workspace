import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import test from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('../../backend/node_modules/typescript')
const shared = readFileSync(new URL('../../shared/ui/consent-panel.ts', import.meta.url), 'utf8')
const consentExports = {}
runInNewContext(ts.transpileModule(shared, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: consentExports })

const page = readFileSync(new URL('../pages/login/index.vue', import.meta.url), 'utf8')
const script = page.match(/<script setup>([\s\S]+?)<\/script>/)[1]
  .replace(/^import .*$/gm, '')
  .replaceAll('import.meta.env', 'env')

function fixture(readProfile) {
  let accountId = ''
  const calls = []
  const notices = []
  const login = () => { accountId = 'staff-a' }
  const context = {
    calls, env: {}, login, onLoad() {}, watch() {}, ref: value => ({ value }), getSessionAccountId: () => accountId,
    createLoginConsentIntent: consentExports.createLoginConsentIntent,
    request: () => readProfile(() => { accountId = 'staff-b' }),
    uni: { showModal: input => notices.push(input.content) },
  }
  const submit = runInNewContext(`${script}
    phone.value = '13900000000'
    password.value = '合成测试密码'
    consentPanel.value = {
      selections: () => ({ privacy_policy: 3 }),
      prepareLoginConfirmation: selections => async account => { calls.push({ ...selections, account }); return '待重新确认' }
    }
    submit`, context)
  return { submit, calls, notices }
}

test('员工账号验证后把明确勾选的文种与版本交给本人确认界面', async () => {
  const { submit, calls, notices } = fixture(async () => ({ id: 'staff-a', phone: '13900000000' }))
  await submit()
  assert.equal(JSON.stringify(calls), JSON.stringify([{ privacy_policy: 3, account: 'staff-a' }]))
  assert.deepEqual(notices, ['待重新确认'])
})

test('读取登录身份期间切号时，旧勾选和提示不会传给新账号', async () => {
  const { submit, calls, notices } = fixture(async switchAccount => {
    switchAccount()
    return { id: 'staff-a', phone: '13900000000' }
  })
  await submit()
  assert.deepEqual(calls, [])
  assert.deepEqual(notices, [])
})

const { JSDOM } = require('../../admin-console/node_modules/jsdom')
const { compileScript, parse } = require('../../admin-console/node_modules/@vue/compiler-sfc')
const dom = new JSDOM()
for (const key of ['document', 'window', 'Element', 'SVGElement', 'Document', 'ShadowRoot']) globalThis[key] = dom.window[key]
const vue = require('../../admin-console/node_modules/vue')

function deferred() {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}

async function realLogin({ enabled = true, rechecked = enabled, directoryError = false, unmount = true, switched = false, wrongProfile = false, publicVersion = 3, ownVersion = 3 } = {}) {
  const calls = [], notices = [], storage = new Map()
  const secondProfile = deferred()
  const phone = '13900000000'
  const staff = { id: 'staff-a', phone, userType: 'staff' }
  let profileReads = 0, directoryReads = 0, navigated = false
  const uni = {
    getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value),
    removeStorageSync: key => storage.delete(key), showModal: input => notices.push(input.content),
    switchTab({ success }) { navigated = true; success() },
    request({ url, success }) {
      const response = data => success({ statusCode: 200, data: { data } })
      if (url.endsWith('/auth/login')) response({ token: 'synthetic-token' })
      else if (url.endsWith('/users/profile')) {
        profileReads++
        if (profileReads === 1) response(staff)
        else secondProfile.resolve(response)
      } else assert.fail(url)
    },
  }
  const published = version => [{ businessType: 'privacy_policy', title: '隐私政策', version, pdfPath: '/v1/agreements/privacy_policy/pdf' }]
  const adapter = {
    async getPublishedAgreements() {
      directoryReads++
      if (directoryReads > 1 && directoryError) throw new Error('公开目录加载失败')
      return { consentRecordingEnabled: directoryReads === 1 ? enabled : rechecked, documents: published(directoryReads === 1 ? 3 : publicVersion) }
    },
    async getMyConsents() {
      calls.push('GET')
      return { documents: [{ businessType: 'privacy_policy', version: ownVersion, status: 'required' }], records: [] }
    },
    async confirmMyConsent(input) {
      calls.push(JSON.parse(JSON.stringify(input)))
      return { documents: [{ businessType: 'privacy_policy', version: input.version, status: 'confirmed' }], records: [] }
    },
  }
  const dependencies = { vue, '@dcloudio/uni-app': { onLoad() {} }, '../../../shared/ui/consent-panel.ts': consentExports, '../../shared/ui/consent-panel.ts': consentExports }
  function load(code) {
    const exports = {}
    runInNewContext(ts.transpileModule(code.replaceAll('import.meta.env', 'env').replace(/import\.meta\.glob<ConsentApi>\([^\n]+\)/, 'adapters'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText, { exports, require: name => dependencies[name], env: { VITE_API_BASE_URL: 'http://localhost' }, adapters: { consent: adapter }, uni, document })
    return exports
  }
  const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
  dependencies['./login-return.mjs'] = dependencies['../../utils/login-return.mjs'] = load(read('../utils/login-return.mjs'))
  dependencies['../utils/api.js'] = dependencies['../../utils/api.js'] = load(read('../utils/api.js'))
  function component(filename, source, exposeSubmit = false) {
    const { descriptor } = parse(exposeSubmit ? source.replace('</script>', '\ndefineExpose({ submit, setCredentials: (value, secret) => { phone.value = value; password.value = secret } })\n</script>') : source, { filename })
    return load(compileScript(descriptor, {
      id: filename, inlineTemplate: true,
      templateOptions: { compilerOptions: { isCustomElement: tag => ['view', 'text', 'image', 'checkbox-group', 'checkbox'].includes(tag) } },
    }).content).default
  }
  dependencies['../../components/ConsentPanel.vue'] = { default: component('ConsentPanel.vue', read('../components/ConsentPanel.vue')), __esModule: true }
  const root = document.createElement('div')
  const app = vue.createApp(component('index.vue', page, true))
  const mounted = app.mount(root)
  await new Promise(resolve => setImmediate(resolve))
  await vue.nextTick()
  const group = root.querySelector('checkbox-group')
  assert.ok(group)
  mounted.setCredentials(phone, 'synthetic-password')
  group.dispatchEvent(new dom.window.CustomEvent('change', { detail: { value: ['confirmed'] } }))
  await vue.nextTick()
  const submission = mounted.submit()
  try {
    const response = await Promise.race([secondProfile.promise, submission.then(() => null)])
    assert.equal(navigated, true)
    if (enabled) assert.equal(typeof response, 'function')
    if (unmount) app.unmount()
    assert.equal(root.querySelector('checkbox-group') === null, unmount)
    if (switched) dependencies['../../utils/api.js'].clearSession()
    response?.(wrongProfile ? { ...staff, id: 'staff-b' } : staff)
    await submission
    return { calls, notices, directoryReads, profileReads }
  } finally {
    if (!unmount) app.unmount()
  }
}

test('真实卸载后仍复核目录和本人身份，仅确认主动选择的隐私第 3 版', async () => {
  const result = await realLogin()
  assert.equal(result.profileReads, 2)
  assert.equal(result.directoryReads, 2)
  assert.deepEqual(result.calls, ['GET', { businessType: 'privacy_policy', version: 3, confirmed: true }])
  assert.deepEqual(result.notices, [])
})

test('真实卸载后换号或第二次身份不符时丢弃旧意图', async () => {
  for (const scenario of [{ switched: true }, { wrongProfile: true }]) {
    const result = await realLogin(scenario)
    assert.deepEqual(result.calls, [])
    assert.deepEqual(result.notices, [])
  }
})

test('真实卸载后公开版或本人版升至第 4 版时不提交任何版本', async () => {
  for (const scenario of [{ publicVersion: 4 }, { ownVersion: 4 }]) {
    const result = await realLogin(scenario)
    assert.deepEqual(result.calls, ['GET'])
    assert.match(result.notices[0], /版本已变化/)
  }
})

test('关闭态及登录后复核变为关闭时不读写本人记录或弹框', async () => {
  for (const scenario of [{ enabled: false }, { enabled: false, unmount: false }, { rechecked: false }]) {
    const result = await realLogin(scenario)
    assert.deepEqual(result.calls, [])
    assert.deepEqual(result.notices, [])
  }
})

test('真实卸载后目录异常或开关缺失时无法确认', async () => {
  for (const scenario of [{ directoryError: true }, { rechecked: null }]) {
    const result = await realLogin(scenario)
    assert.equal(result.directoryReads, 2)
    assert.deepEqual(result.calls, [])
    assert.deepEqual(result.notices, [])
  }
})

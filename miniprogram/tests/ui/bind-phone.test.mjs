import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { computed, ref } from 'vue'
import ts from '../../../backend/node_modules/typescript/lib/typescript.js'
import { hasMainlandMobile } from '../../utils/business-phone.ts'

const source = readFileSync(new URL('../../pages/auth/bind-phone.vue', import.meta.url), 'utf8')
const script = source.split('<script setup lang="ts">')[1].split('</script>')[0]
const { outputText } = ts.transpileModule(script + '\nexport { formData, canSubmit, handleBind, handleSkip }', {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
})
const original = '13800000000'

function setup() {
  const requests = [], cached = [], timers = [], returns = []
  const pending = Promise.withResolvers()
  const dependencies = {
    vue: { computed, ref, onUnmounted() {} },
    '@dcloudio/uni-app': { onLoad: callback => callback({ from: 'enterprise' }) },
    '@/stores/user': { useUserStore: () => ({ syncUserInfoFromStorage() {}, updateUserInfo: data => cached.push(data.phone) }) },
    '@/utils/business-phone': { hasMainlandMobile, backToTab: path => returns.push(path) },
    '@/api/auth': { bindPhone: data => { requests.push(data); return pending.promise } },
    '@/constants/messages': {}
  }
  const page = {}
  runInNewContext(outputText, {
    exports: page, require: id => dependencies[id], uni: { showToast() {} },
    getCurrentPages: () => [{}, {}], setTimeout: callback => timers.push(callback)
  })
  page.formData.value = { phone: original, code: '123456' }
  return { page, requests, cached, timers, returns, pending }
}

for (const edit of ['13900000000', '']) {
  test('绑定请求期间' + (edit ? '改号' : '清空号码') + '不会改变缓存或重复回跳', async () => {
    const { page, requests, cached, timers, returns, pending } = setup()
    const binding = page.handleBind()
    assert.equal(page.canSubmit.value, false)
    page.formData.value.phone = edit
    void page.handleBind()
    page.handleSkip()
    assert.deepEqual(requests.map(item => item.phone), [original])
    assert.deepEqual([cached, timers, returns], [[], [], []])
    pending.resolve({ success: true, phone: original })
    await binding
    assert.deepEqual(cached, [original])
    assert.equal(timers.length, 1)
    assert.equal(page.canSubmit.value, false)
    timers[0]()
    assert.equal(returns.length, 1)
  })
}

for (const phone of ['', '13900000000']) {
  test('返回手机号' + (phone ? '与提交值不符' : '为空') + '时不写缓存或回跳', async () => {
    const { page, cached, timers, returns, pending } = setup()
    const binding = page.handleBind()
    pending.resolve({ success: true, phone })
    await binding
    assert.deepEqual([cached, timers, returns], [[], [], []])
    assert.equal(page.canSubmit.value, true)
  })
}

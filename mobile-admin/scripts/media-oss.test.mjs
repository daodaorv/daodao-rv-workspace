import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { computed, ref } from 'vue'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const page = read('../pages/media/index.vue')
const panel = read('../components/MediaLibraryOperations.vue')
function setup(source, mocks, bindings) {
  const script = source.split('<script setup>')[1].split('</script>')[0].replace(/^import .*$/gm, '')
  return runInNewContext(`${script}\n;({ ${bindings} })`, { ref, computed, ...mocks })
}

test('总部工作区与精确动作权独立判断，刷新期间与撤权后关闭入口', async () => {
  assert.match(page, /:can-test-connection="canTestConnection"/)
  assert.match(panel, /<button v-if="canTestConnection"[^>]*@tap="test"/)
  let show, profile, workspace
  const state = setup(page, {
    watch() {}, onShow(fn) { show = fn }, requireSession: () => true, getSessionAccountId: () => 'staff',
    request: async path => path === '/v1/users/profile' ? profile : workspace
  }, 'canTestConnection, identity, permitted')
  const manage = 'system.settings.manage', decorate = 'content.page_decoration.manage'
  assert.equal(state.canTestConnection.value, false)
  for (const [permissions, scope, allowed] of [
    [[decorate], 'headquarters', false], [[], 'headquarters', false], [['*'], 'headquarters', false],
    [[manage], 'store', false], [[manage], undefined, false], [[manage, decorate], 'headquarters', true],
    [[decorate], 'headquarters', false]
  ]) {
    profile = { id: 'staff', permissions, roles: allowed ? [] : [{ code: 'pc_admin' }] }
    workspace = { scope, currentStoreId: scope === 'store' ? 'store' : null }
    const pending = show()
    assert.equal(state.canTestConnection.value, false)
    await pending
    assert.equal(state.canTestConnection.value, allowed)
    assert.equal(state.identity.value.isPlatform, !allowed)
    assert.equal(state.permitted.value, permissions.includes(decorate))
  }
})

test('无权和撤权零请求，连接结果只显示固定文案，其他操作保持可用', async () => {
  const props = { platform: true, canTestConnection: false }, calls = []
  let response
  const state = setup(panel, {
    defineProps: () => props, uni: { showModal: options => options.success({ confirm: true }) },
    request: async (path, options) => {
      calls.push([path, options])
      if (response instanceof Error) throw response
      return response
    }
  }, 'test, notice, objects, cleanup, audit, retry, reasons')
  await state.test()
  assert.equal(calls.length, 0)
  props.canTestConnection = true
  const failure = '连接失败，请稍后重试'
  for (const [status, expected] of [[200, '连接成功'], [200, failure], [403, '没有系统设置管理权限'],
    [409, '存储配置不可用，请检查系统设置'], [502, failure], [504, failure], [0, failure]]) {
    response = status === 200 ? { ok: expected === '连接成功', bucket: 'secret-bucket', endpoint: 'secret-endpoint' }
      : Object.assign(new Error('secret-error'), { statusCode: status })
    await state.test()
    assert.equal(state.notice.value, expected)
    assert.equal(JSON.stringify(calls.splice(0)), JSON.stringify([['/ops/v1/media-library/oss/test-connection', { method: 'POST' }]]))
  }
  props.canTestConnection = false
  await state.test()
  assert.equal(calls.length, 0)
  response = { items: [], pagination: { pages: 0 } }
  await state.objects()
  await state.cleanup(true)
  await state.audit()
  state.reasons.value.job = '重试'
  await state.retry({ id: 'job' })
  assert.deepEqual(calls.map(([path]) => path.replace('/ops/v1/media-library/', '')),
    ['oss/objects', 'cleanup', 'cleanup/audit', 'promotions/job/retry', 'promotions'])
})

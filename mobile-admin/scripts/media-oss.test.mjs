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
  await state.cleanup()
  await state.audit()
  state.reasons.value.job = '重试'
  await state.retry({ id: 'job' })
  assert.deepEqual(calls.map(([path]) => path.replace('/ops/v1/media-library/', '')),
    ['oss/objects', 'cleanup', 'cleanup/audit', 'promotions/job/retry', 'promotions'])
})

test('媒体页模板删除所有岗位的破坏性入口，保留业务引用和过期草稿检查', () => {
  assert.doesNotMatch(page, /@tap="remove\(|删除媒体|method:\s*['"]DELETE['"]/)
  assert.doesNotMatch(panel, /执行清理|cleanup\(false\)|确认执行/)
  assert.match(page, /@tap="references\(row\)"[^>]*>查看业务引用/)
  assert.match(panel, /<template v-if="platform">[\s\S]*@tap="cleanup"[^>]*>检查过期草稿/)
})

test('过期草稿检查仅发试算请求，零候选和失败可显示且不弹确认', async () => {
  const calls = []
  let fail = false
  const state = setup(panel, {
    defineProps: () => ({ platform: true }),
    uni: { showModal: () => assert.fail('试算不应弹出确认') },
    request: async (path, options) => {
      calls.push({ path, options })
      if (fail) throw new Error('模拟检查失败')
      return { dryRun: true, inspected: 0, cleanedAssets: 0, cleanedSessions: 0, retryable: 0, failed: [] }
    }
  }, 'cleanup, result, notice, busy')
  await state.cleanup()
  assert.equal(state.result.value.inspected, 0)
  assert.equal(state.notice.value, '')
  fail = true
  await state.cleanup()
  assert.equal(state.notice.value, '模拟检查失败')
  assert.equal(state.busy.value, false)
  const expected = { path: '/ops/v1/media-library/cleanup', options: { method: 'POST', data: { dryRun: true, limit: 100 } } }
  assert.equal(JSON.stringify(calls), JSON.stringify([expected, expected]))
})

test('获权平台与非平台访问业务引用，未获权无媒体请求', async () => {
  assert.match(page, /<template v-if="permitted">/)
  assert.match(page, /当前账号没有媒体资源管理权限/)
  assert.match(page, /暂无业务引用/)
  for (const [role, permitted] of [['pc_admin', true], ['store_staff', true], ['pc_admin', false], ['store_staff', false]]) {
    let show
    let response = []
    const row = { id: 'mock asset' }
    const calls = []
    const state = setup(page, {
      watch() {}, onShow(fn) { show = fn }, requireSession: () => true, getSessionAccountId: () => 'staff',
      request: async (path, options) => {
        calls.push({ path, options })
        if (path === '/v1/users/profile') {
          return { id: 'staff', roles: [{ code: role }], permissions: permitted ? ['content.page_decoration.manage'] : [] }
        }
        assert.equal(path, '/ops/v1/media-library/assets/mock%20asset/references')
        assert.equal(options, undefined)
        if (response instanceof Error) throw response
        return response
      }
    }, 'identity, permitted, references, refsList, selected, error')
    await show()
    assert.equal(state.permitted.value, permitted)
    assert.equal(state.identity.value.isPlatform, role === 'pc_admin')
    await state.references(row)
    assert.equal(calls.length, permitted ? 2 : 1)
    if (!permitted) continue
    assert.equal(state.selected.value, row.id)
    assert.equal(state.refsList.value.length, 0)
    response = [{ id: 'mock-reference' }]
    await state.references(row)
    assert.deepEqual(state.refsList.value, response)
    response = new Error('模拟引用查询失败')
    await state.references(row)
    assert.equal(state.error.value, '模拟引用查询失败')
    assert.equal(calls.length, 4)
  }
})

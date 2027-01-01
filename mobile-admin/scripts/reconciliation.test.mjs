import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createContext, runInContext } from 'node:vm'
import { compileTemplate, parse } from '@vue/compiler-sfc'

const page = name => parse(readFileSync(new URL(`../pages/${name}.vue`, import.meta.url), 'utf8')).descriptor
const reconciliation = page('finance/reconciliation')
const workbench = page('workbench/index')
const view = 'finance.view'
const manage = 'finance.reconciliation.channel_diff.manage'
const exportFile = 'finance.reconciliation.export'
const adjust = 'finance.reconciliation.adjust'
const base = '/ops/v1/finance/reconciliation/'

async function setup(permissions, isPlatformStaff = true) {
  const calls = []
  const navigation = []
  const batch = { id: 'batch', createdBy: 'staff' }
  const diff = { id: 'diff', status: 'pending_review' }
  const identity = { value: { isPlatformStaff, permissions, accountId: 'staff' } }
  let initialize
  function load(component) {
    const context = createContext({
      ref: value => ({ value }), computed: getter => ({ get value() { return getter() } }),
      onShow() {}, watch(target, callback) { if (target === identity) initialize = callback },
      uni: { navigateTo: ({ url }) => navigation.push(url) }, useStaffIdentity: () => ({ identity }),
      getSessionAccountId: () => 'staff', confirmFinance: async () => ({ remark: '已确认' }),
      financeState: status => status, batch, diff,
      request: async (path, options) => {
        calls.push({ path, method: 'GET', ...options })
        return { batch, items: [path.endsWith('differences') ? diff : batch], total: 1, file: { id: 'file' } }
      }
    })
    const run = code => runInContext(code, context)
    run(component.scriptSetup.content.replace(/^import .*$/gm, '').replaceAll('import.meta.env', '({})'))
    return run
  }
  const home = load(workbench)
  home('openReconciliation()')
  const run = load(reconciliation)
  await initialize()
  async function denied(code, message) {
    const count = calls.length
    await run(code)
    assert.equal(run('error.value'), message)
    assert.equal(calls.length, count)
  }
  function checkEntry(allowed) {
    assert.equal(home('canOpenReconciliation.value'), allowed)
    assert.deepEqual(navigation, allowed ? ['/pages/finance/reconciliation'] : [])
    assert.equal(run('enabled.value'), allowed)
  }
  return { run, calls, denied, checkEntry }
}

test('工作台和对账页绑定独立准入、汇总、历史及操作权限', () => {
  assert.match(workbench.template.content, /v-if="canOpenReconciliation"[^>]+@tap="openReconciliation"/)
  const template = reconciliation.template.content
  assert.deepEqual(compileTemplate({ source: template, filename: 'reconciliation.vue', id: 'finance' }).errors, [])
  for (const gate of ['enabled', 'canViewSummary', 'canHistory', 'canManage', 'canExport', 'canManage && d.status', 'canAdjust && d.status']) {
    assert.ok(template.includes(`v-if="${gate}`))
  }
})

for (const permission of [manage, exportFile]) {
  test(`总部单权 ${permission} 无需财务查看即可进入并查询历史，不请求汇总`, async () => {
    const { run, calls, checkEntry } = await setup([permission])
    checkEntry(true)
    assert.equal(run('canViewSummary.value'), false)
    assert.equal(run('canManage.value'), permission === manage)
    assert.equal(run('canExport.value'), permission === exportFile)
    assert.equal(run('canAdjust.value'), false)
    await run('openBatch(batches.value[0])')
    assert.deepEqual(calls.map(c => [c.method, c.path]), [
      ['GET', base + 'batches'], ['GET', base + 'batches/batch/differences']
    ])
    assert.equal(run('diffs.value[0].id'), 'diff')
    assert.equal(run('error.value'), '')
  })
}

test('仅导出可生成文件，禁止导入、复核和调整', async () => {
  const { run, calls, denied } = await setup([exportFile])
  await run('generate()')
  assert.equal(calls[1].path, base + 'export')
  for (const action of ['pickCsv()', 'compare()', "review(diff, 'resolve')", "review(diff, 'ignore')"]) {
    await denied(action, '缺少渠道差异管理权限')
  }
  await denied("review(diff, 'adjust')", '缺少渠道对账调整权限')
})

test('仅差异管理可粘贴平台账单、查询和复核本人批次，不能导出或调整', async () => {
  const { run, calls, denied } = await setup([manage])
  await run("provider.value = 'wechat'; internalCsv.value = '平台账单'; csv.value = '渠道账单'; compare()")
  assert.equal(calls[1].data.internalCsv, '平台账单')
  assert.equal(run('selected.value.createdBy'), 'staff')
  await run("review(diffs.value[0], 'resolve')")
  assert.deepEqual(calls.map(c => c.path.split('/').pop()), ['batches', 'channel-diffs', 'batches', 'differences', 'review', 'differences'])
  assert.equal(calls[4].method, 'PATCH')
  for (const action of ['generate()', 'saveFile()']) await denied(action, '缺少财务对账导出权限')
  await denied("review(diff, 'adjust')", '缺少渠道对账调整权限')
})

for (const [name, permissions, headquarters] of [
  ['仅查看', [view], true], ['门店角色', [view, manage, exportFile, adjust], false], ['无权总部', [], true]
]) {
  test(`${name}不能查询历史、导出、导入、复核或调整`, async () => {
    const { denied, run, checkEntry, calls } = await setup(permissions, headquarters)
    checkEntry(name === '仅查看')
    assert.equal(run('canViewSummary.value'), name === '仅查看')
    assert.deepEqual(calls, [])
    for (const action of ['history(1)', 'openBatch(batch)', 'differences(2)']) await denied(action, '缺少历史差异批次查看权限')
    for (const action of ['generate()', 'saveFile()']) await denied(action, '缺少财务对账导出权限')
    for (const action of ['pickCsv()', 'compare()', "review(diff, 'ignore')"]) await denied(action, '缺少渠道差异管理权限')
    await denied("review(diff, 'adjust')", '缺少渠道对账调整权限')
  })
}

test('仅调整可进入但不自动读取历史，具备读取权后可调整', async () => {
  const only = await setup([adjust])
  only.checkEntry(true)
  assert.deepEqual(only.calls, [])
  await only.denied('history(1)', '缺少历史差异批次查看权限')
  const { run, calls, denied } = await setup([exportFile, adjust])
  await run('openBatch(batch)')
  await run("review({ ...diff, status: 'resolved' }, 'adjust')")
  assert.equal(calls[2].path, base + 'channel-differences/diff/adjustment')
  await denied("review(diff, 'resolve')", '缺少渠道差异管理权限')
})

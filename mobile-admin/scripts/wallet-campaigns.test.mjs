import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createContext, runInContext } from 'node:vm'
import { compileTemplate, parse } from '@vue/compiler-sfc'

const read = path => readFileSync(new URL('../pages/' + path, import.meta.url), 'utf8')
const { descriptor } = parse(read('finance/operations.vue'))
test('财务查看者保留工作台入口，新增、表单和状态按钮受管理权限控制', () => {
  assert.match(read('workbench/index.vue'), /<button[^>]*'finance\.view'.*@tap="openFinanceOperations"/)
  const source = descriptor.template.content
  assert.deepEqual(compileTemplate({ source, filename: 'operations.vue', id: 'campaigns' }).errors, [])
  assert.match(source, /<view v-if="tab === 'campaigns' && !canManageCampaigns">当前为只读模式/)
  assert.match(source, /<button v-if="tab === 'campaigns' && canManageCampaigns"[^>]*@tap="editing/)
  assert.match(source, /<view v-if="tab === 'campaigns' && canManageCampaigns && editing"[\s\S]*?@tap="createCampaign"/)
  assert.match(source, /<template v-if="canManageCampaigns">\s*<button[^>]*@tap="setCampaign/)
})

for (const extra of ['', 'finance.wallet.adjust', 'finance.wallet_campaigns.manage']) {
  test(`充值方案列表和直接写入检查 ${extra || '仅查看'}`, async () => {
    const methods = []
    const identity = { value: { isPlatformStaff: true, permissions: ['finance.view', extra] } }
    const context = createContext({
      ref: value => ({ value }), computed: getter => ({ get value() { return getter() } }), watch() {},
      useStaffIdentity: () => ({ identity }), getSessionAccountId: () => 'staff',
      fetchEnterpriseTransferProofs() {}, reviewEnterpriseTransferProof() {},
      request: async (path, options) => { methods.push(options.method || 'GET'); return [{ id: '1' }] },
      uni: { showModal: options => options.success({ confirm: true }) }
    })
    const run = code => runInContext(code, context)
    run(descriptor.scriptSetup.content.replace(/^import .*$/gm, ''))
    run("tab.value='campaigns'; name.value='新方案'; threshold.value='100'; reward.value='5'")
    await run('query()')
    assert.equal(run('rows.value.length'), 1)
    const manage = extra === 'finance.wallet_campaigns.manage'
    assert.equal(run('canManageCampaigns.value'), manage)
    for (const call of ['createCampaign()', ...['published','paused','ended'].map(status => `setCampaign(rows.value[0], '${status}')`)]) {
      run("error.value=''")
      await run(call)
      assert.equal(run('error.value'), manage ? '' : '无权管理充值奖励方案')
    }
    assert.deepEqual(methods, manage ? ['GET','POST','GET','PATCH','GET','PATCH','GET','PATCH','GET'] : ['GET'])
  })
}

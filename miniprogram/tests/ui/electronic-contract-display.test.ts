import test from 'node:test'
import assert from 'node:assert/strict'
import { isCustomerContract } from '../../utils/customer-contract.ts'
import { describeElectronicContract } from '../../pages/order/electronic-contract-display.ts'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { runInNewContext } from 'node:vm'

test('only a pending contract offers signing; signed and refused states remain distinct', () => {
  assert.deepEqual(describeElectronicContract({ status: 'pending' }), { status: '待签署', warning: '', canSign: true })
  assert.deepEqual(describeElectronicContract({ status: 'signed' }), { status: '已签署', warning: '', canSign: false })
  assert.deepEqual(describeElectronicContract({ status: 'refused' }), { status: '已拒签', warning: '', canSign: false })
})

test('archive failure does not misrepresent the signature or permit repeat signing', () => {
  assert.deepEqual(describeElectronicContract({ status: 'preserved', archiveStatus: 'failed' }), {
    status: '已保全', warning: '签署归档失败，请联系工作人员核实', canSign: false
  })
  assert.deepEqual(describeElectronicContract({ status: 'uncertain' }), { status: '签署发起结果待核实', warning: '', canSign: false })
  assert.equal(describeElectronicContract({ status: '__proto__' }).status, '待核实')
})

const page = (path: string) => readFileSync(new URL(`../../pages/${path}.vue`, import.meta.url), 'utf8')
function setup(path: string, context: Record<string, unknown>, expression: string) {
  const script = page(path).split('<script setup lang="ts">')[1].split('</script>')[0].replace(/^import .*$/gm, '')
  return runInNewContext(stripTypeScriptTypes(script) + '\n;' + expression, {
    isCustomerContract, ref: (value: unknown) => ({ value }), computed: (get: () => unknown) => ({ get value() { return get() } }),
    onMounted() {}, onShareAppMessage() {}, onShow() {}, onLoad() {}, ...context
  })
}

test('商城只显示三项业务，两个待开放入口保留配置和原操作', () => {
  const source = page('mall/index')
  const collection = source.match(/v-for="entry in (\w+)"/)![1]
  const toasts: string[] = []
  const state = setup('mall/index', {
    uni: { showToast: ({ title }: {title: string}) => toasts.push(title) }
  }, '({ entries, visible: ' + collection + ' })')
  assert.deepEqual(Array.from(state.visible, (entry: {title: string}) => entry.title), ['新车', '二手车', '卖车寄售'])
  for (const name of ['房车配件', '维修保养']) {
    const item = state.entries.find((entry: {title: string}) => entry.title === name)
    assert.equal(item.upcoming, true)
    item.action()
  }
  assert.deepEqual(toasts, ['房车配件即将开放', '维修保养即将开放'])
})

test('签署页直达忽略路由伪造的类型，只有允许业务可请求链接', async () => {
  for (const businessType of ['new_vehicle_sale', 'used_vehicle_sale', 'consignment', 'rental', 'hosting', 'rental_incident', undefined]) {
    const calls: string[] = []
    let enter: Function
    const state = setup('contracts/sign', {
      onLoad: (cb: Function) => { enter = cb },
      request: async ({ method, url }: {method: string; url: string}) => {
        calls.push(method + ' ' + url)
        return { data: method === 'GET' ? { businessType, id: 'abc' } : { url: 'https://sign.example.test/' } }
      }
    }, 'url')
    await enter!({ id: 'abc', businessType: 'rental' })
    const allowed = ['rental', 'hosting', 'rental_incident'].includes(businessType ?? '')
    assert.deepEqual(calls, ['GET /v1/electronic-contracts/abc', ...(allowed ? ['POST /v1/electronic-contracts/abc/signing-link'] : [])])
    assert.equal(state.value, allowed ? 'https://sign.example.test/' : '')
  }
})

test('客户合同列表和跳转都过滤交易合同', async () => {
  const data = ['rental', 'new_vehicle_sale', 'consignment', 'used_vehicle_sale', 'hosting', 'rental_incident'].map(businessType => ({ id: businessType, businessType }))
  const visits: string[] = []
  const state = setup('contracts/index', {
    request: async () => ({ data }), uni: { navigateTo: ({ url }: {url: string}) => visits.push(url) }
  }, '({ load, records, sign })')
  await state.load()
  const allowed = ['rental', 'hosting', 'rental_incident']
  assert.deepEqual(state.records.value.map((item: {id: string}) => item.id), allowed)
  data.forEach(state.sign)
  assert.deepEqual(visits, allowed.map(id => '/pages/contracts/sign?id=' + id))
})

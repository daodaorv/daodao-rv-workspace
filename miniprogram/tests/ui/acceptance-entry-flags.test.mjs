import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { computed, ref } from 'vue'

const source = readFileSync(new URL('../../pages/order/acceptance.vue', import.meta.url), 'utf8')
const script = source.split('<script setup>')[1].split('</script>')[0].replace(/^import .*$/gm, '')

function setup(flag, token) {
  const requests = [], navigations = []
  let load
  runInNewContext(script.replaceAll('import.meta.env', `(${JSON.stringify({ VITE_UNIFIED_ACCEPTANCE_ENABLED: flag })})`), {
    computed, ref, onLoad: callback => { load = callback },
    uni: { getStorageSync: () => token, navigateTo: options => navigations.push(options.url) },
    get: async path => { requests.push(path); return { data: { items: [] } } },
  })
  return { load, requests, navigations }
}

test('统一验收关闭时，直达验收历史、租赁订单或任务均没有请求及登录跳转', () => {
  for (const token of ['', '客户会话']) {
    for (const query of [{}, { orderId: '租赁订单' }, { taskId: '验收任务' }]) {
      const { load, requests, navigations } = setup('false', token)
      load(query)
      assert.deepEqual(requests, [])
      assert.deepEqual(navigations, [])
    }
  }
})

test('统一验收开启时，客户可读取本人入场历史', () => {
  const { load, requests } = setup('true', '客户会话')
  load({})
  assert.deepEqual(requests, ['/v1/vehicle-intakes'])
})

<template>
  <view class="card direction-b-screen service-order-screen">
    <button class="action service-order-secondary" size="mini" :disabled="busy" @tap="load">刷新整备套餐</button>
    <view v-if="!busy && !error && !packages.length">暂无启用套餐</view>
    <view v-for="row in packages" :key="row.id" class="card">
      <view class="service-order-title">{{ row.name }} · 第{{ row.version }}版 · ¥{{ (row.fixedAmountCents / 100).toFixed(2) }}</view>
      <view v-for="item in row.items" :key="item.code"
        >{{ item.name }} · {{ item.required ? '必做' : '选做' }}</view
      >
    </view>
    <view v-if="canManage" class="service-order-detail">
      <input class="service-order-field" v-model="name" maxlength="120" placeholder="套餐名称" />
      <input class="service-order-field" v-model="amount" type="digit" placeholder="固定执行价（元）" />
      <textarea class="service-order-field" v-model="itemsText" maxlength="6000" placeholder="服务内容，每行一项" />
      <button class="action action-primary" :disabled="busy" @tap="save">保存全门店套餐新版本</button>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
  </view>
</template>
<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { getSessionAccountId, request } from '../utils/api.js'
defineProps({ canManage: Boolean })
const formOwner = getSessionAccountId()
let mounted = true
onBeforeUnmount(() => { mounted = false })
const currentForm = () => mounted && !!formOwner && getSessionAccountId() === formOwner
const base = '/ops/v1/service-packages'
const packages = ref([]),
  name = ref(''),
  amount = ref(''),
  itemsText = ref(''),
  busy = ref(false),
  error = ref('')
async function fetchRows() {
  packages.value = await request(base, { data: { serviceCode: 'cleaning', status: 'active' } })
}
async function run(fn) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await fn()
  } catch (cause) {
    error.value = cause.message || '整备套餐办理失败'
  } finally {
    busy.value = false
  }
}
function load() {
  return run(fetchRows)
}
function save() {
  return run(async () => {
    const contents = itemsText.value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
    if (
      name.value.trim().length < 2 ||
      !contents.length ||
      contents.length > 50 ||
      contents.some((line) => line.length > 120)
    )
      throw new Error('套餐名称至少两个字，服务内容为 1 至 50 项，每项最多 120 字')
    const fixedAmountCents = Math.round(Number(amount.value) * 100)
    if (!/^\d{1,8}(\.\d{1,2})?$/.test(amount.value.trim()) || fixedAmountCents > 2147483647)
      throw new Error('请填写有效的固定执行价，最多两位小数')
    const items = contents.map((text, index) => ({ code: `item_${index + 1}`, name: text, required: true }))
    const confirmed = await new Promise((resolve) =>
      uni.showModal({
        title: '生成整备套餐版本',
        content: `${name.value.trim()} · ¥${(fixedAmountCents / 100).toFixed(2)}，适用全部门店。`,
        success: (r) => resolve(r.confirm),
        fail: () => resolve(false)
      })
    )
    if (!confirmed || !currentForm()) return
    await request(base, {
      method: 'POST',
      data: {
        serviceCode: 'cleaning',
        name: name.value.trim(),
        fixedAmountCents,
        items,
        storeScopeMode: 'all_stores',
        storeIds: [],
        evidenceRules: {}
      }
    })
    if (!currentForm()) return
    name.value = ''
    amount.value = ''
    itemsText.value = ''
    uni.showToast({ title: '套餐版本已保存' })
    await fetchRows()
  })
}
onMounted(load)
</script>

<style scoped src="../styles/service-work-orders-direction-b.css"></style>

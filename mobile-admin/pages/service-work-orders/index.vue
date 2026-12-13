<template>
  <view class="screen direction-b-screen service-order-screen">
    <button class="action service-order-secondary" size="mini" :disabled="busy" @tap="load(1)">刷新工单</button>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-else-if="!busy && !items.length">暂无可执行工单</view>
    <view v-for="item in items" :key="item.id" class="card">
      <view class="service-order-title">{{ item.workOrderNo }} · {{ serviceLabels[item.serviceCode || item.serviceType] || '服务工单' }}</view>
      <view v-if="proxyMode">执行主体：{{ item.executorDirectory.name }}</view>
      <ServiceCompletionRecord v-if="proxyMode" :order-id="item.id" :partner="item.executorDirectory.subjectType === 'partner'" @saved="load(1)" />
      <template v-else>
      <view>{{ statuses[item.status] || '状态待核查' }} · 执行费 ¥{{ (item.executorAmountCents / 100).toFixed(2) }}</view>
      <view v-if="item.sourceNo">来源单号：{{ item.sourceNo }}</view>
      <view v-if="item.requirementSnapshot?.packageSnapshot">套餐：{{ item.requirementSnapshot.packageSnapshot.name }}</view>
      <view>{{ item.requirementSnapshot?.copy || '请按工单要求完成服务并上传凭证' }}</view>
      <view v-if="item.requirementSnapshot?.lastReworkNote" class="service-order-warning">整改要求：{{ item.requirementSnapshot.lastReworkNote }}</view>
      <button v-if="item.status === 'published'" class="action action-primary" size="mini" :disabled="busy" @tap="act(item, 'accept')">接单</button>
      <button v-if="item.status === 'returned_for_rework'" class="action action-primary" size="mini" :disabled="busy" @tap="act(item, 'rework-accept')">接单整改</button>
      <template v-if="item.status === 'accepted'">
        <view>已上传 {{ evidence[item.id]?.length || 0 }} 张</view>
        <button class="action" :class="evidence[item.id]?.length ? 'service-order-secondary' : 'action-primary'" size="mini" :disabled="busy || (evidence[item.id]?.length || 0) >= 30" @tap="capture(item)">拍照或选图</button>
        <button class="action" :class="{ 'action-primary': evidence[item.id]?.length }" size="mini" :disabled="busy || !evidence[item.id]?.length" @tap="complete(item)">提交完成</button>
      </template>
      </template>
    </view>
    <button v-if="items.length < total" class="action service-order-secondary" size="mini" :disabled="busy" @tap="load(page + 1)">加载更多</button>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import ServiceCompletionRecord from '../../components/ServiceCompletionRecord.vue'
import { getSessionAccountId, request, requireSession, uploadPhoto } from '../../utils/api.js'

const base = '/ops/v1/service-work-orders'
const proxyMode = ref(false)
onLoad(query => { proxyMode.value = query?.mode === 'record' })
const items = ref([])
const evidence = ref({})
const busy = ref(false)
const error = ref('')
const page = ref(1)
const total = ref(0)
const serviceLabels = { cleaning: '整备清洁', repair: '维修', maintenance: '维保', inspection: '验车' }
const statuses = { published: '待接单', accepted: '执行中', pending_acceptance: '待验收', completed: '已完成', returned_for_rework: '待整改', cancelled: '已取消' }
const pathFor = (item, action) => `${base}/${encodeURIComponent(item.id)}/${action}`

let owner = ''
let generation = 0
function reset(account) {
  generation++
  owner = account
  items.value = []
  evidence.value = {}
  page.value = 1
  total.value = 0
  error.value = ''
  busy.value = false
}

async function run(operation) {
  const account = getSessionAccountId()
  if (owner !== account) reset(account)
  if (!requireSession() || busy.value || !account) return
  const version = generation
  const active = () => generation === version && getSessionAccountId() === account
  busy.value = true
  error.value = ''
  try { await operation(active) } catch (cause) {
    if (!active()) return
    if (cause.statusCode === 403 || cause.statusCode === 401) reset(account)
    error.value = cause.message
  } finally { if (active()) busy.value = false }
}

async function fetchPage(nextPage, active) {
  const result = await request(`${base}/${proxyMode.value ? 'recordable' : 'mine'}`, { data: { page: nextPage, pageSize: 20 } })
  if (!active()) return
  items.value = nextPage === 1 ? result.items : [...items.value, ...result.items]
  page.value = result.page
  total.value = result.total
}

function load(nextPage) { return run(active => fetchPage(nextPage, active)) }

function act(item, action) {
  return run(async active => {
    if (!items.value.includes(item)) return
    await request(pathFor(item, action), { method: 'POST' })
    if (active()) await fetchPage(1, active)
  })
}

function capture(item) {
  return run(async active => {
    if (!items.value.includes(item)) return
    const selected = await new Promise(resolve => uni.chooseImage({ count: 1, sizeType: ['compressed'], sourceType: ['camera', 'album'], success: resolve, fail: () => resolve(null) }))
    const filePath = selected?.tempFilePaths?.[0]
    if (!active() || !filePath) return
    const photo = await uploadPhoto(pathFor(item, 'evidence/upload'), filePath)
    if (active()) evidence.value[item.id] = [...(evidence.value[item.id] || []), photo.id]
  })
}

function complete(item) {
  return run(async active => {
    if (!items.value.includes(item)) return
    const result = await new Promise(resolve => uni.showModal({ title: '提交工单', content: '确认服务已完成，提交后将进入审核。', success: resolve, fail: () => resolve({ confirm: false }) }))
    if (!active() || !result.confirm) return
    await request(pathFor(item, 'complete'), { method: 'POST', data: { assetIds: evidence.value[item.id] } })
    if (!active()) return
    delete evidence.value[item.id]
    await fetchPage(1, active)
  })
}

onShow(() => load(1))
onUnload(() => reset(''))
</script>

<style scoped src="../../styles/service-work-orders-direction-b.css"></style>

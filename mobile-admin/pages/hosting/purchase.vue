<template>
  <view class="screen direction-b-screen operation-screen">
    <view class="card">
      <picker :range="statuses" range-key="name" :value="statusIndex" @change="selectStatus">
        <view>审核状态：{{ statuses[statusIndex].name }} ▾</view>
      </picker>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
    <button class="action" v-if="error" :disabled="busy" size="mini" @tap="load(1)">刷新申请</button>
    <view v-if="busy">正在处理</view>
    <view v-else-if="!error && !rows.length">暂无符合条件的申请</view>
    <view v-for="row in rows" :key="row.id" class="card">
      <view class="section-title">{{ row.applicationNo }}</view>
      <view><text class="status-pill">{{ statusNames[row.status] || '待核查' }}</text></view>
      <view>{{ sources[row.source] || '购车申请' }} · {{ [row.modelBrand, row.modelName].filter(Boolean).join(' ') || '车型待确认' }}</view>
      <view>{{ row.contactName }} · {{ row.contactPhone }} · {{ row.city || '城市待确认' }}</view>
      <view v-if="row.budget != null">购车预算 ¥{{ row.budget }}</view>
      <view v-if="row.purchaseMethod">购车方式 {{ methods[row.purchaseMethod] || '其他方式' }}</view>
      <view v-if="row.remark">申请备注：{{ row.remark }}</view>
      <view v-if="row.reviewRemark">审核备注：{{ row.reviewRemark }}</view>
      <view v-if="row.status === 'pending'" class="operation-actions">
        <button class="action" :class="{ 'action-primary': rows.find(item => item.status === 'pending')?.id === row.id }" size="mini" :disabled="busy" @tap="review(row, 'approve')">通过申请</button>
        <button class="action" size="mini" :disabled="busy" @tap="review(row, 'reject')">驳回申请</button>
      </view>
    </view>
    <button class="action" v-if="page < pages && !error" :disabled="busy" size="mini" @tap="load(page + 1)">加载更多</button>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'

const base = '/ops/v1/hosting/purchase-applications'
const statusNames = { pending: '待审核', approved: '已通过', rejected: '已驳回' }
const statuses = Object.entries(statusNames).map(([code, name]) => ({ code, name }))
const sources = { new_car_apply: '新车托管申请', model_booking: '车型预约' }
const methods = { full_payment: '全款购置', financing: '金融分期', mortgage: '按揭贷款' }
const statusIndex = ref(0), rows = ref([]), page = ref(0), pages = ref(0), busy = ref(false), error = ref('')
let revision = 0

function selectStatus(event) {
  statusIndex.value = Number(event.detail.value)
  load(1)
}
async function load(next) {
  const version = ++revision
  if (next === 1) {
    rows.value = []
    page.value = 0
    pages.value = 0
  }
  busy.value = false
  error.value = ''
  if (!requireSession()) return
  const actor = getSessionAccountId()
  busy.value = true
  try {
    const result = await request(base, { data: { status: statuses[statusIndex.value].code, page: next, pageSize: 20 } })
    if (version !== revision || actor !== getSessionAccountId()) return
    rows.value.push(...result.applications)
    page.value = result.pagination.current
    pages.value = result.pagination.pages
  } catch (cause) {
    if (version !== revision || actor !== getSessionAccountId()) return
    if (cause.statusCode === 403) rows.value = []
    error.value = cause.message || '读取购车申请失败'
  } finally {
    if (version === revision) busy.value = false
  }
}
async function review(row, action) {
  if (busy.value || !requireSession()) return
  const actor = getSessionAccountId(), version = revision
  busy.value = true
  error.value = ''
  try {
    const result = await new Promise((resolve, reject) => uni.showModal({
      title: (action === 'approve' ? '通过 ' : '驳回 ') + row.applicationNo,
      editable: true, placeholderText: '填写审核备注（选填）', success: resolve, fail: reject
    }))
    if (!result.confirm || version !== revision || actor !== getSessionAccountId()) return
    const remark = result.content?.trim() || ''
    if (remark.length > 200) {
      error.value = '审核备注最多 200 字'
      return
    }
    await request(base + '/' + encodeURIComponent(row.id) + '/review', { method: 'POST', data: { action, remark } })
    if (version === revision && actor === getSessionAccountId()) await load(1)
  } catch (cause) {
    if (version !== revision || actor !== getSessionAccountId()) return
    if ([403, 404, 409].includes(cause.statusCode)) await load(1)
    if (actor === getSessionAccountId()) error.value = cause.message || '审核申请失败'
  } finally {
    if (version === revision) busy.value = false
  }
}
onShow(() => load(1))
</script>
<style scoped src="../../styles/operations-direction-b.css"></style>

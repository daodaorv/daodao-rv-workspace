<template>
  <view class="operation-panel">
    <view v-if="showBack" class="operation-actions"><button class="action" size="mini" :disabled="busy" @tap="$emit('close')">返回托管台账</button></view>
    <view v-if="!binding && mode === 'both'" class="operation-actions">
      <button class="action" :class="{ 'tab-active': tab === 'bindings' }" size="mini" :disabled="busy" @tap="switchTab('bindings')">车辆绑定</button>
      <button class="action" :class="{ 'tab-active': tab === 'services' }" size="mini" :disabled="busy" @tap="switchTab('services')">待安排的成本服务</button>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-if="selected" class="card">
      <view class="section-title">托管绑定详情 · 开成本单</view>
      <view>{{ selected.vehicle.name }} · {{ selected.plateNumber }}</view>
      <view>所属门店：{{ selected.vehicle.store.name }}</view>
      <picker :range="costTypes" @change="costTypeIndex = Number($event.detail.value)">
        <view>成本类型：{{ costTypes[costTypeIndex] }}</view>
      </picker>
      <input v-model="amount" type="digit" placeholder="请输入金额（元）" />
      <textarea v-model="reason" maxlength="1000" placeholder="请填写原因说明" />
      <view>成本单不关联租赁订单。车主支付后，车辆所属门店可安排服务。</view>
      <view class="operation-actions">
        <button class="action action-primary" size="mini" :disabled="busy || !amount || !reason.trim()" @tap="submit">
          提交成本单，通知车主确认
        </button>
        <button class="action" size="mini" :disabled="busy" @tap="closeCharge">取消</button>
      </view>
    </view>
    <template v-else-if="tab === 'bindings'">
      <view class="operation-actions">
        <input v-model="keyword" maxlength="80" placeholder="按车牌或车辆名称查询" confirm-type="search" @confirm="load(1)" />
        <button class="action" size="mini" :disabled="busy" @tap="load(1)">查询</button>
      </view>
      <view v-if="!busy && !rows.length">暂无可开单托管绑定</view>
      <view v-for="row in rows" :key="row.id" class="card">
        <view class="section-title">{{ row.vehicle.name }} · {{ row.plateNumber }}</view>
        <view>{{ row.vehicle.store.name }}</view>
        <button class="action" size="mini" :disabled="busy" @tap="openCharge(row)">查看绑定并开成本单</button>
      </view>
    </template>
    <template v-else>
      <view class="operation-actions"><button class="action" size="mini" :disabled="busy" @tap="load(1)">刷新成本服务</button></view>
      <view v-if="!hasStore">请使用车辆所属门店的员工账号办理成本服务。</view>
      <view v-else-if="!busy && !rows.length">本店暂无已支付成本单</view>
      <view v-for="row in rows" :key="row.id" class="card">
        <view class="section-title">{{ row.vehicleName }} · {{ row.plateNumber }}</view>
        <view>{{ row.costType }} · {{ row.amount.toFixed(2) }} 元</view>
        <view>原因：{{ row.reason }}</view>
        <view>{{ serviceLabels[row.serviceStatus] }}</view>
        <view v-if="row.serviceNote">最新进展：{{ row.serviceNote }}</view>
        <button class="action" v-if="row.serviceStatus !== 'completed' && progress?.id !== row.id" size="mini" :disabled="busy" @tap="openProgress(row)">
          {{ row.serviceStatus === 'pending' ? '安排服务' : '记录进展' }}
        </button>
        <view v-if="progress?.id === row.id">
          <picker v-if="row.serviceStatus === 'arranged'" :range="progressLabels" @change="progressIndex = Number($event.detail.value)">
            <view>服务状态：{{ progressLabels[progressIndex] }}</view>
          </picker>
          <textarea v-model="note" maxlength="1000" placeholder="填写服务安排或处理进展" />
          <view class="operation-actions">
            <button class="action action-primary" size="mini" :disabled="busy || !note.trim()" @tap="saveProgress">保存进展</button>
            <button class="action" size="mini" :disabled="busy" @tap="progress = null">取消</button>
          </view>
        </view>
      </view>
    </template>
    <view v-if="!selected && (page > 1 || hasMore)" class="operation-actions">
      <button class="action" size="mini" :disabled="busy || page === 1" @tap="load(page - 1)">上一页</button>
      <text>第 {{ page }} 页</text>
      <button class="action" size="mini" :disabled="busy || !hasMore" @tap="load(page + 1)">下一页</button>
    </view>
  </view>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { getSessionAccountId, request } from '../utils/api.js'

const props = defineProps({ binding: Object, mode: { type: String, default: 'both' }, showBack: Boolean })
const emit = defineEmits(['close'])
const base = '/ops/v1/hosting'
const costTypes = ['维修', '保养', '其他运营成本']
const serviceLabels = { pending: '已支付，待安排', arranged: '已安排', completed: '服务已完成' }
const progressLabels = ['已安排', '已完成']
const tab = ref(props.mode === 'services' ? 'services' : 'bindings')
const selected = ref(props.binding || null)
const busy = ref(false)
const error = ref('')
const costTypeIndex = ref(0)
const amount = ref('')
const reason = ref('')
const keyword = ref('')
const rows = ref([])
const page = ref(1)
const hasMore = ref(false)
const hasStore = ref(true)
const progress = ref(null)
const progressIndex = ref(0)
const note = ref('')
let previousPayload = ''
let requestId = ''

async function load(nextPage) {
  if (busy.value || props.binding) return
  busy.value = true
  error.value = ''
  const actor = getSessionAccountId()
  try {
    const path = tab.value === 'bindings'
      ? `bindings?page=${nextPage}&keyword=${encodeURIComponent(keyword.value.trim())}`
      : `services?page=${nextPage}`
    const result = await request(`${base}/cost-operations/${path}`)
    if (actor !== getSessionAccountId()) return
    rows.value = result.items
    hasMore.value = result.hasMore
    hasStore.value = result.hasStore !== false
    page.value = nextPage
  } catch (cause) {
    error.value = cause.message || '托管成本业务加载失败'
  } finally {
    busy.value = false
  }
}

function switchTab(next) {
  tab.value = next
  progress.value = null
  rows.value = []
  hasMore.value = false
  page.value = 1
  void load(1)
}

function openCharge(row) {
  selected.value = row
  costTypeIndex.value = 0
  amount.value = ''
  reason.value = ''
  error.value = ''
  previousPayload = ''
}

function closeCharge() {
  if (props.binding) emit('close')
  else selected.value = null
}

async function submit() {
  if (busy.value || !selected.value) return
  const actor = getSessionAccountId()
  const value = Number(amount.value)
  if (!actor || !reason.value.trim() || !/^\d+(?:\.\d{1,2})?$/.test(amount.value) || value <= 0 || value > 21474836.47) {
    error.value = '请填写原因及有效金额，金额最多两位小数'
    return
  }
  const payload = { costType: costTypes[costTypeIndex.value], amount: value, reason: reason.value.trim() }
  const key = JSON.stringify(payload)
  if (key !== previousPayload) {
    requestId = `ops-${Date.now()}-${Math.random().toString(36).slice(2)}`
    previousPayload = key
  }
  busy.value = true
  error.value = ''
  try {
    await request(`${base}/bindings/${encodeURIComponent(selected.value.id)}/cost-charges`, {
      method: 'POST', data: { ...payload, requestId }
    })
    if (actor !== getSessionAccountId()) return
    uni.showToast({ title: '已提交，等待车主支付', icon: 'success' })
    closeCharge()
  } catch (cause) {
    error.value = cause.message || '成本单提交失败'
  } finally {
    busy.value = false
  }
}

function openProgress(row) {
  progress.value = row
  progressIndex.value = 0
  note.value = ''
  error.value = ''
}

async function saveProgress() {
  if (busy.value || !progress.value || !note.value.trim()) return
  const actor = getSessionAccountId()
  busy.value = true
  error.value = ''
  try {
    const updated = await request(`${base}/cost-operations/services/${encodeURIComponent(progress.value.id)}/progress`, {
      method: 'POST',
      data: { status: progressIndex.value ? 'completed' : 'arranged', note: note.value.trim(), expectedUpdatedAt: progress.value.updatedAt }
    })
    if (actor !== getSessionAccountId()) return
    rows.value = rows.value.map(row => row.id === updated.id ? updated : row)
    progress.value = null
  } catch (cause) {
    error.value = cause.message || '服务进展保存失败'
  } finally {
    busy.value = false
  }
}

onMounted(() => void load(1))
</script>

<style scoped>
.operation-panel .action.tab-active:not([disabled]) {
  background: var(--dd-teal-100);
  border-color: var(--dd-nav);
  font-weight: 700;
}
textarea { height: 110rpx; width: auto; }
</style>
<style scoped src="../styles/operations-direction-b.css"></style>

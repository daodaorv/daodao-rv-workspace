<template>
  <view class="screen direction-b-screen operation-screen">
    <view class="operation-actions mall-tabs">
      <button class="action" size="mini" :class="{ 'tab-current': kind === 'appointments' }" :disabled="busy" @tap="select('appointments')">看车预约</button>
      <button class="action" size="mini" :class="{ 'tab-current': kind === 'deliveries' }" :disabled="busy" @tap="select('deliveries')">销售交付</button>
      <button class="action" size="mini" :disabled="busy" @tap="load(1)">刷新</button>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-else-if="!busy && !items.length" class="card support">暂无分配给本人的任务</view>
    <view v-for="item in items" :key="item.id" class="card">
      <view class="operation-actions">
        <text class="section-title">{{ kind === 'appointments' ? '看车预约' : '销售订单 ' + item.orderId }}</text>
        <text class="status-pill">{{ statuses[item.status] || '状态待核查' }}</text>
      </view>
      <view v-if="kind === 'appointments'">{{ formatTime(item.startsAt) }} 至 {{ formatTime(item.endsAt) }}</view>
      <template v-if="canEdit(item)">
        <input v-if="kind === 'deliveries'" v-model="drafts[item.id].receiver" maxlength="80" placeholder="填写接收人" :disabled="busy" />
        <textarea v-model="drafts[item.id].note" maxlength="300" placeholder="填写现场核验说明" :disabled="busy" />
        <view v-if="kind === 'appointments'" class="operation-actions">
          <button class="action" size="mini" :class="{ 'action-primary': primaryTask?.id === item.id }" :disabled="busy || Date.parse(item.startsAt) > now" @tap="recordAppointment(item, 'completed')">登记已到店</button>
          <button class="action" size="mini" :disabled="busy || Date.parse(item.endsAt) > now" @tap="recordAppointment(item, 'no_show')">登记未到店</button>
        </view>
        <template v-else>
          <button class="action" size="mini" :disabled="busy" @tap="capture(item)">{{ drafts[item.id].assetId ? '更换已上传凭证' : '拍照或选择交付凭证' }}</button>
          <button class="action" :class="{ 'action-primary': primaryTask?.id === item.id }" :disabled="busy" @tap="completeDelivery(item)">完成交付</button>
        </template>
      </template>
    </view>
    <button class="action" v-if="items.length < total" size="mini" :disabled="busy" @tap="load(page + 1)">加载更多</button>
  </view>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { request, requireSession, uploadPhoto } from '../../utils/api.js'

const kind = ref('appointments')
const items = ref([])
const drafts = reactive({})
const page = ref(1)
const total = ref(0)
const now = ref(Date.now())
const busy = ref(false)
const error = ref('')
const primaryTask = computed(() => items.value.find(item =>
  canEdit(item) && (kind.value === 'deliveries' || Date.parse(item.startsAt) <= now.value),
))
const statuses = { pending: '待办理', confirmed: '已确认', in_progress: '办理中', completed: '已完成', no_show: '未到店', cancelled: '已取消' }
const base = () => '/ops/v1/mall/' + kind.value
const itemPath = item => base() + '/' + encodeURIComponent(item.id)

function canEdit(item) {
  return kind.value === 'appointments' ? item.status === 'confirmed' : ['pending', 'in_progress'].includes(item.status)
}

function formatTime(value) {
  const time = Date.parse(value)
  return Number.isFinite(time) ? new Date(time + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ') : '时间待核查'
}

async function run(action) {
  if (busy.value || !requireSession()) return
  busy.value = true
  error.value = ''
  try { await action() } catch (cause) { error.value = cause.message } finally { busy.value = false }
}

async function fetchPage(next) {
  const result = await request(base(), { data: { page: next, pageSize: 20 } })
  for (const item of result.items) {
    drafts[item.id] ??= { receiver: '', note: '', assetId: '' }
  }
  items.value = next === 1 ? result.items : [...items.value, ...result.items]
  page.value = result.page
  total.value = result.total
  now.value = Date.now()
}

function load(next) { return run(() => fetchPage(next)) }

function select(next) {
  if (busy.value || kind.value === next) return
  kind.value = next
  items.value = []
  total.value = 0
  load(1)
}

function recordAppointment(item, status) {
  return run(async () => {
    const reason = drafts[item.id].note.trim()
    if (!reason) throw new Error('请填写看车核验说明')
    await request(itemPath(item) + '/result', { method: 'POST', data: { status, reason, expectedVersion: item.updatedAt } })
    drafts[item.id].note = ''
    await fetchPage(1)
  })
}

function capture(item) {
  return run(async () => {
    const photo = await new Promise(resolve => uni.chooseImage({ count: 1, sizeType: ['compressed'], sourceType: ['camera', 'album'], success: resolve, fail: () => resolve(null) }))
    const file = photo?.tempFilePaths?.[0]
    if (!file) return
    drafts[item.id].assetId = (await uploadPhoto(itemPath(item) + '/evidence/upload', file)).id
  })
}

function completeDelivery(item) {
  return run(async () => {
    const draft = drafts[item.id]
    const receiver = draft.receiver.trim()
    const note = draft.note.trim()
    if (!receiver || !note || !draft.assetId) throw new Error('请填写接收人及交付说明，并上传凭证')
    const result = await new Promise(resolve => uni.showModal({
      title: '完成交付', content: '确认接收人和凭证无误后提交。', success: resolve, fail: () => resolve({ confirm: false }),
    }))
    if (!result.confirm) return
    await request(itemPath(item) + '/complete', { method: 'POST', data: { receiver, note, evidenceAssetId: draft.assetId, expectedVersion: item.expectedVersion } })
    drafts[item.id] = { receiver: '', note: '', assetId: '' }
    await fetchPage(1)
  })
}

onShow(() => load(1))
</script>

<style scoped src="../../styles/operations-direction-b.css"></style>

<style scoped>
.mall-tabs .tab-current {
  color: var(--dd-nav);
  border-color: var(--dd-nav);
  background: var(--dd-teal-100);
}
</style>

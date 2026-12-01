<template>
  <view class="screen direction-b-screen service-order-screen">
    <button class="action service-order-secondary" size="mini" :disabled="busy" @tap="list(1)">刷新服务单</button>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-if="loaded && !items.length && !error">暂无指派给我的合作服务</view>
    <view v-for="item in items" :key="item.id" class="card">
      <view class="service-order-title">{{ item.serviceNo }} · {{ item.licensePlate }}</view>
      <view>{{ item.vehicleName }} · {{ statuses[item.status] || '状态待核查' }}</view>
      <view v-if="item.parking">实际入场：{{ time(item.parking.enteredAt) }}</view>
      <view v-if="item.parking?.exitedAt">实际离场：{{ time(item.parking.exitedAt) }}</view>
      <button v-if="nextAction(item)" class="action action-primary" :disabled="busy" @tap="submit(item)">{{ actions[nextAction(item)] }}</button>
      <view v-for="task in item.tasks" :key="task.id" class="service-order-detail">
        <view>{{ taskNames[task.action] }} · {{ statuses[task.acceptanceStatus || task.status] || '状态待核查' }}</view>
        <VehicleAcceptanceDraft :key="actor + task.id" :task-id="task.id" direction-b-handoff @refreshed="refreshItem(item.id)" />
      </view>
    </view>
    <button v-if="hasMore" class="action service-order-secondary" :disabled="busy" @tap="list(page + 1)">加载更多</button>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow, onUnload } from '@dcloudio/uni-app'
import VehicleAcceptanceDraft from '../../components/VehicleAcceptanceDraft.vue'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
import { newOperationRequestId } from '../../utils/operation-request-id.mjs'

const base = '/ops/v1/cooperation/parking-services'
const statuses = {
  confirmed: '待现场执行', in_progress: '履约中', completed: '已完成',
  draft: '验收草稿', awaiting_signatures: '待双方签署', disputed: '异议待处理',
}
const actions = { entry: '确认车辆实际入场', exit: '确认车辆实际离场', pickup: '开始取车交付', return: '开始还车接收' }
const taskNames = {
  cooperation_intake: '入场接收', cooperation_exit: '离场交付',
  cooperation_pickup: '取车交付', cooperation_return: '还车接收',
}
const actor = ref('')
const items = ref([])
const busy = ref(false)
const loaded = ref(false)
const error = ref('')
const page = ref(0)
const hasMore = ref(false)
let revision = 0

function currentSession() {
  const accountId = actor.value
  const version = revision
  return () => !!accountId && accountId === getSessionAccountId() && revision === version
}

function clearList() {
  items.value = []
  hasMore.value = false
  loaded.value = false
  page.value = 0
}

function time(value) {
  return new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 19).replace('T', ' ')
}

function nextAction(item) {
  if (item.serviceMode === 'parking') {
    if (item.status === 'confirmed' && !item.parking) return 'entry'
    if (item.status === 'in_progress' && item.parking && !item.parking.exitedAt) return 'exit'
  }
  if (item.serviceMode === 'handover_pair') {
    if (item.status === 'confirmed' && !item.tasks.length) return 'pickup'
    if (item.status === 'in_progress' && item.tasks.some(t => t.action === 'cooperation_pickup' && t.status === 'completed')
      && !item.tasks.some(t => t.action === 'cooperation_return')) return 'return'
  }
  return ''
}

async function list(nextPage) {
  if (busy.value || !requireSession()) return
  const current = currentSession()
  if (!current()) return
  busy.value = true
  error.value = ''
  try {
    const result = await request(base, { data: { page: nextPage } })
    if (!current()) return
    const indexed = new Map((nextPage === 1 ? [] : items.value).map(row => [row.id, row]))
    for (const row of result.items) indexed.set(row.id, row)
    items.value = [...indexed.values()]
    page.value = result.page
    hasMore.value = result.page * result.pageSize < result.total
    loaded.value = true
  } catch (cause) {
    if (!current()) return
    error.value = cause.message
    if ([401, 403].includes(cause.statusCode)) clearList()
  } finally {
    if (current()) busy.value = false
  }
}

function replace(saved) {
  items.value = items.value.map(row => row.id === saved.id && row.version <= saved.version ? saved : row)
}

async function refreshItem(id) {
  const current = currentSession()
  if (!current()) return
  try {
    const item = await request(base + '/' + encodeURIComponent(id))
    if (current()) replace(item)
  } catch (cause) {
    if (current()) {
      error.value = cause.message
      if ([401, 403].includes(cause.statusCode)) clearList()
    }
  }
}

async function submit(item) {
  const action = nextAction(item)
  if (!action || busy.value || !requireSession()) return
  const current = currentSession()
  if (!current()) return
  busy.value = true
  const movement = action === 'entry' || action === 'exit'
  try {
    const approved = await new Promise(resolve => uni.showModal({
      title: actions[action], content: movement ? '请核对车牌并确认车辆此刻实际进出场。系统将记录当前时间。' : '请核对车辆，并确认被授权的签署人已到场。',
      success: result => resolve(result.confirm), fail: () => resolve(false),
    }))
    if (!approved || !current()) return
    error.value = ''
    const key = 'cooperation:' + actor.value + ':' + item.id + ':' + action + ':' + item.version
    const requestId = uni.getStorageSync(key) || newOperationRequestId()
    uni.setStorageSync(key, requestId)
    const saved = await request(base + '/' + encodeURIComponent(item.id) + (movement ? '/movements' : '/handover-actions'), {
      method: 'POST', data: { action, expectedVersion: item.version, requestId,
        ...(movement ? { confirmedPhysicalMovement: true } : { confirmedOnSite: true }) },
    })
    uni.removeStorageSync(key)
    if (current()) replace(saved)
  } catch (cause) {
    if (!current()) return
    error.value = cause.message
    if ([401, 403].includes(cause.statusCode)) clearList()
    else await refreshItem(item.id)
  } finally {
    if (current()) busy.value = false
  }
}
onShow(() => {
  const current = getSessionAccountId()
  if (actor.value !== current) {
    revision++
    actor.value = current
    busy.value = false
    error.value = ''
    clearList()
  }
  return list(1)
})
onUnload(() => { revision++ })
</script>

<style scoped src="../../styles/service-work-orders-direction-b.css"></style>

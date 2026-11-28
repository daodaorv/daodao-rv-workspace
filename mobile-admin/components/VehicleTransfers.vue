<template>
  <view class="card">
    <button size="mini" :disabled="loading" @tap="load(1)">查看调拨记录</button>
    <button size="mini" :disabled="loading || !!draft" @tap="openForm">登记调拨</button>
    <view v-if="draft">
      <view>调出门店：{{ store.name }}</view>
      <picker :range="stores" range-key="label" @change="draft.destination = stores[Number($event.detail.value)]"><view>调入门店：{{ draft.destination?.label || '请选择' }}</view></picker>
      <picker :range="statuses" range-key="label" @change="draft.status = Number($event.detail.value)"><view>调拨后状态：{{ statuses[draft.status].label }}</view></picker>
      <picker mode="date" @change="draft.date = $event.detail.value"><view>计划日期：{{ draft.date || '选填' }}</view></picker>
      <picker v-if="draft.date" mode="time" :value="draft.time" @change="draft.time = $event.detail.value"><view>计划时间（北京时间）：{{ draft.time }}</view></picker>
      <textarea v-model="draft.reason" maxlength="200" placeholder="填写调拨原因" />
      <button size="mini" :disabled="loading" @tap="submit">确认调拨</button><button size="mini" :disabled="loading" @tap="draft = null">取消</button>
    </view>
    <view v-for="row in rows" :key="row.id">
      <view>{{ row.fromStore.name }} → {{ row.toStore.name }}</view>
      <view>调拨时间：{{ time(row.transferredAt) }}</view>
      <view v-if="row.scheduledAt">计划时间：{{ time(row.scheduledAt) }}</view>
      <view v-if="row.statusAfterTransfer">调拨后状态：{{ label(vehicleStatuses, row.statusAfterTransfer) }}</view>
      <view>原因：{{ row.reason }}</view>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-else-if="page && !rows.length">暂无可查看的调拨记录</view>
    <button v-if="page < pages" size="mini" :disabled="loading" @tap="load(page + 1)">更多调拨记录</button>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { request } from '../utils/api.js'
import { label, vehicleStatuses } from '../utils/vehicle-profile.mjs'
const props = defineProps({ vehicleId: { type: String, required: true }, store: { type: Object, required: true } })
const emit = defineEmits(['transferred'])
const stores = ref([]), draft = ref(null)
const statuses = [{ code: '', label: '保留当前状态' }, ...['available','locked','maintenance','offline','in_use','cleaning'].map(code => ({ code, label: vehicleStatuses[code] }))]
const rows = ref([]), page = ref(0), pages = ref(0), error = ref(''), loading = ref(false)
const time = value => new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ')
async function openForm() {
  if (loading.value) return
  loading.value = true; error.value = ''
  try {
    const result = await request('/v1/stores')
    stores.value = result.filter(row => row.id !== props.store.id).map(row => ({ id: row.id, label: `${row.cityName} · ${row.name}` }))
    if (!stores.value.length) { error.value = '暂无可选的调入门店'; return }
    draft.value = { destination: null, reason: '', date: '', time: '09:00', status: 0 }
  } catch (cause) { error.value = cause.message } finally { loading.value = false }
}
async function submit() {
  const item = draft.value
  if (!item || loading.value) return
  if (!item.destination || !item.reason.trim()) { error.value = '请选择调入门店并填写原因'; return }
  loading.value = true; error.value = ''
  try {
    const confirmed = await new Promise(resolve => uni.showModal({ title: '确认变更车辆归属', content: `车辆将立即从${props.store.name}调至${item.destination.label}。`, success: result => resolve(result.confirm), fail: () => resolve(false) }))
    if (!confirmed) return
    const status = statuses[item.status].code
    await request(`/ops/v1/vehicles/${encodeURIComponent(props.vehicleId)}/transfers`, { method: 'POST', data: { fromStoreId: props.store.id, toStoreId: item.destination.id, reason: item.reason.trim(), ...(status ? { statusAfterTransfer: status } : {}), ...(item.date ? { scheduledAt: `${item.date}T${item.time}:00+08:00` } : {}) } })
    uni.showToast({ title: '调拨已登记', icon: 'success' }); emit('transferred')
  } catch (cause) { error.value = cause.message } finally { loading.value = false }
}
async function load(next) {
  if (loading.value) return
  error.value = ''; loading.value = true
  if (next === 1) { rows.value = []; page.value = 0; pages.value = 0 }
  try {
    const result = await request(`/ops/v1/vehicles/${encodeURIComponent(props.vehicleId)}/transfers`, { data: { page: next, pageSize: 20 } })
    rows.value = [...new Map([...rows.value, ...result.items].map(row => [row.id, row])).values()]
    page.value = result.pagination.current; pages.value = result.pagination.pages
  } catch (cause) {
    if ([403, 404].includes(cause.statusCode)) { rows.value = []; page.value = 0; pages.value = 0 }
    error.value = cause.message
  } finally { loading.value = false }
}
</script>

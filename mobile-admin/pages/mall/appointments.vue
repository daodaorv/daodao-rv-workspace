<template>
  <view class="screen direction-b-screen operation-screen">
    <view class="card">
      <picker :range="filters" range-key="label" @change="changeFilter">
        <view>预约状态：{{ filters[filter].label }}</view>
      </picker>
      <button class="action" :disabled="busy" @tap="load(1)">刷新预约</button>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-if="!busy && !error && !rows.length" class="card support">暂无看车预约</view>
    <view v-for="row in rows" :key="row.id" class="card">
      <view class="section-title">{{ time(row.startsAt) }} 至 {{ time(row.endsAt) }}</view>
      <view class="operation-actions">
        <text class="status-pill">{{ labels[row.status] || '待核对' }}</text>
        <text class="support">{{ row.id }}</text>
      </view>
      <button class="action" v-if="['requested','confirmed'].includes(row.status)" size="mini" :disabled="busy" @tap="edit(row)">办理预约</button>
      <view v-if="selected === row.id" class="appointment-form">
        <input v-model.trim="reason" maxlength="300" placeholder="请填写办理说明" />
        <button v-if="row.status === 'requested'" class="action action-primary" :disabled="busy || !reason" @tap="submit(row,'confirm')">确认看车</button>
        <button class="action" size="mini" :disabled="busy" @tap="loadSlots(row)">查询改期时段</button>
        <picker v-if="slots.length" :range="slots" range-key="label" @change="slot = slots[Number($event.detail.value)]"><view>{{ slot?.label || '选择新时段' }}</view></picker>
        <button class="action" v-if="slot" size="mini" :disabled="busy || !reason" @tap="submit(row,'reschedule')">改期并重新确认</button>
        <view v-if="row.status === 'confirmed'" class="operation-actions">
          <button class="action" size="mini" :disabled="busy || !reason" @tap="submit(row,'result','completed')">登记已到店</button>
          <button class="action" size="mini" :disabled="busy || !reason" @tap="submit(row,'result','no_show')">登记未到店</button>
        </view>
        <button class="action" size="mini" :disabled="busy || !reason" @tap="submit(row,'cancel')">取消预约</button>
      </view>
    </view>
    <button class="action" v-if="page * 20 < total" :disabled="busy" @tap="load(page + 1)">更多预约</button>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { getSessionAccountId, request } from '../../utils/api.js'
const labels = { requested:'待确认', confirmed:'已确认', completed:'已到店', no_show:'未到店', cancelled:'已取消' }
const filters = [{ value:'', label:'全部' }, ...Object.entries(labels).map(([value,label]) => ({value,label}))]
const base = '/ops/v1/mall/viewing-appointments'
const rows = ref([]), filter = ref(0), total = ref(0), page = ref(0), error = ref(''), busy = ref(false)
const selected = ref(''), slots = ref([]), slot = ref(null), reason = ref('')
let version = 0
function time(value) { return new Date(value).toLocaleString('zh-CN', { hour12:false }) }
async function run(work) {
  const current = ++version, actor = getSessionAccountId(), active = () => current === version && actor === getSessionAccountId()
  busy.value = true; error.value = ''
  try { await work(active) } catch (e) { if (active()) error.value = e.message || '预约操作失败' } finally { if (version === current) busy.value = false }
}
function edit(row) { selected.value = row.id; slots.value = []; slot.value = null; reason.value = '' }
function load(n) {
  selected.value = ''; if (n === 1) { rows.value = []; total.value = 0 }
  return run(async active => { const status = filters[filter.value].value; const result = await request(base, { data:{ page:n, pageSize:20, ...(status ? {status} : {}) } }); if (active()) { rows.value = [...rows.value,...result.items]; page.value = n; total.value = result.total } })
}
function changeFilter(e) { filter.value = Number(e.detail.value); return load(1) }
function loadSlots(row) { return run(async active => {
  const result = await request(`/v1/mall/listings/${encodeURIComponent(row.listingId)}/viewing-slots`)
  if (active()) { slot.value = null; slots.value = result.items.filter(item => item.remaining > 0 || item.id === row.slotId).map(item => ({ id:item.id, label:`${time(item.startsAt)} · 剩余${item.remaining}位` })); if (!slots.value.length) error.value = '暂无可改期时段' }
}) }
function submit(row, action, status) { return run(async active => {
  const title = { confirm:'确认看车', reschedule:'确认改期', result:labels[status], cancel:'取消预约' }[action]
  const ok = await new Promise(resolve => uni.showModal({title,content:reason.value,success:r=>resolve(r.confirm),fail:()=>resolve(false)}))
  if (!ok || !active()) return
  await request(`${base}/${encodeURIComponent(row.id)}/${action}`, { method:'POST', data:{ expectedVersion:row.updatedAt, reason:reason.value, ...(status ? {status} : {}), ...(action === 'reschedule' ? {slotId:slot.value.id} : {}) } }); if (active()) await load(1)
}) }
onShow(() => load(1))
</script>

<style scoped src="../../styles/operations-direction-b.css"></style>

<style scoped>
.appointment-form {
  padding-top: 16rpx;
  border-top: 1px solid var(--dd-line);
}
</style>

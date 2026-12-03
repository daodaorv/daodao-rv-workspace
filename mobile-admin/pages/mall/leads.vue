<template>
  <view class="screen direction-b-screen operation-screen">
    <view class="card">
      <picker :range="filters" range-key="name" @change="selectFilter">
        <view>线索阶段：{{ filters[filter].name }}</view>
      </picker>
      <button class="action" :disabled="busy" @tap="load(1)">刷新线索</button>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-if="!busy && !rows.length && !error" class="card support">暂无线索</view>
    <view v-for="row in rows" :key="row.id" class="card">
      <view class="operation-actions">
        <text class="section-title">{{ row.id }}</text>
        <text class="status-pill">{{ labels[row.status] || '待核对' }}</text>
      </view>
      <button class="action" size="mini" :disabled="busy" @tap="open(row)">办理线索</button>
      <view v-if="editing === row.id" class="lead-form">
        <picker v-if="assignees.length" :range="assignees" range-key="nickname" @change="assignee = assignees[Number($event.detail.value)]"><view>接待人：{{ assignee?.nickname || '请选择' }}</view></picker>
        <input v-model.trim="reason" maxlength="300" placeholder="填写办理原因" />
        <button class="action action-primary" :disabled="busy || !assignee || !reason" @tap="save(row, 'assign', assignee.id)">确认分配</button>
        <view class="operation-actions">
          <button class="action" v-for="stage in stages[row.status] || []" :key="stage" size="mini" :disabled="busy || !reason || !row.assigneeId" @tap="save(row, 'stage', stage)">转为{{ labels[stage] }}</button>
        </view>
      </view>
    </view>
    <button class="action" v-if="page * 20 < total" :disabled="busy" @tap="load(page + 1)">更多线索</button>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { getSessionAccountId, request } from '../../utils/api.js'
const labels = { new: '待联系', contacted: '已联系', viewing: '看车中', negotiating: '洽谈中', won: '已成交', lost: '已流失' }
const stages = { new: ['contacted','lost'], contacted: ['viewing','negotiating','lost'], viewing: ['negotiating','lost'], negotiating: ['lost'] }
const filters = [{ name: '全部', value: '' }, ...Object.entries(labels).map(([value, name]) => ({ value, name }))]
const base = '/ops/v1/mall/leads'
const filter = ref(0), rows = ref([]), page = ref(0), total = ref(0), busy = ref(false), error = ref('')
const editing = ref(''), assignees = ref([]), assignee = ref(null), reason = ref('')
let version = 0
async function run(work) {
  const current = ++version, actor = getSessionAccountId()
  const active = () => current === version && actor === getSessionAccountId()
  busy.value = true; error.value = ''
  try { await work(active) } catch (cause) { if (active()) error.value = cause.message || '办理失败，请刷新重试' }
  finally { if (current === version) busy.value = false }
}
function load(n) {
  editing.value = ''; if (n === 1) { rows.value = []; total.value = 0 }
  return run(async active => {
    const status = filters[filter.value].value
    const result = await request(base, { data: { page: n, pageSize: 20, ...(status ? { status } : {}) } })
    if (active()) { rows.value = [...rows.value, ...result.items]; page.value = n; total.value = result.total }
  })
}
function selectFilter(event) { filter.value = Number(event.detail.value); return load(1) }
function open(row) {
  editing.value = ''; assignee.value = null; reason.value = ''
  return run(async active => { const people = await request(`${base}/${encodeURIComponent(row.id)}/assignees`); if (active()) { assignees.value = people; editing.value = row.id } })
}
function save(row, action, value) {
  return run(async active => {
    const confirmed = await new Promise(resolve => uni.showModal({ title: '确认办理销售线索', content: action === 'assign' ? `分配给${assignee.value.nickname}` : `转为${labels[value]}`, success: result => resolve(result.confirm), fail: () => resolve(false) }))
    if (!confirmed || !active()) return
    await request(`${base}/${encodeURIComponent(row.id)}/${action}`, { method: 'POST', data: { expectedVersion: row.updatedAt, reason: reason.value, ...(action === 'assign' ? { assigneeId: value } : { status: value }) } })
    if (active()) await load(1)
  })
}
onShow(() => load(1))
</script>

<style scoped src="../../styles/operations-direction-b.css"></style>

<style scoped>
.lead-form {
  padding-top: 16rpx;
  border-top: 1px solid var(--dd-line);
}
</style>

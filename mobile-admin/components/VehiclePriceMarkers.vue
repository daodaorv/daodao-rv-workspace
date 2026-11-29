<template>
  <view class="card">
    <button size="mini" :disabled="busy" @tap="load">查看日历标记</button>
    <button size="mini" :disabled="busy || !!draft" @tap="edit()">新增标记</button>
    <form v-if="draft" @submit="save">
      <label>标记名称<input v-model="draft.name" maxlength="100" /></label>
      <picker mode="date" :value="draft.startDate" @change="draft.startDate = $event.detail.value"><view>起始日期：{{ draft.startDate || '请选择' }}</view></picker>
      <picker mode="date" :value="draft.endDate" :start="draft.startDate" @change="draft.endDate = $event.detail.value"><view>结束日期：{{ draft.endDate || '请选择' }}</view></picker>
      <label>备注<textarea v-model="draft.note" maxlength="1000" /></label>
      <button size="mini" form-type="submit" :disabled="busy">保存标记</button>
      <button size="mini" :disabled="busy" @tap="draft = null">取消</button>
    </form>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-if="loaded && !rows.length">暂无日历标记</view>
    <view v-for="row in rows" :key="row.id" class="marker">
      <view>{{ row.name }} · {{ row.startDate }} 至 {{ row.endDate }}</view>
      <view v-if="row.note">{{ row.note }}</view>
      <button size="mini" :disabled="busy || !!draft" @tap="edit(row)">编辑标记</button>
      <button size="mini" :disabled="busy || !!draft" @tap="remove(row)">删除标记</button>
    </view>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { request } from '../utils/api.js'
const base = '/ops/v1/vehicle-price-strategy/markers'
const rows = ref([]), draft = ref(null), loaded = ref(false), busy = ref(false), error = ref('')
function edit(row) {
  error.value = ''
  draft.value = { id: row?.id, updatedAt: row?.updatedAt, name: row?.name || '', note: row?.note || '', startDate: row?.startDate || '', endDate: row?.endDate || '' }
}
async function refresh() {
  const result = await request(base)
  rows.value = result.items
  loaded.value = true
}
async function run(operation) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try { await operation() }
  catch (cause) {
    if (cause.statusCode === 403) { rows.value = []; draft.value = null; loaded.value = false }
    error.value = cause.message
  } finally { busy.value = false }
}
function load() { return run(refresh) }
function save() {
  const { id, updatedAt, name, startDate, endDate, note } = draft.value
  if (!name.trim() || !startDate || !endDate || startDate > endDate) { error.value = '请填写标记名称和有效的起止日期'; return }
  return run(async () => {
    const data = { name: name.trim(), startDate, endDate, note: note.trim() }
    await request(id ? `${base}/${encodeURIComponent(id)}` : base, {
      method: id ? 'PUT' : 'POST',
      data: id ? { ...data, expectedUpdatedAt: updatedAt } : data
    })
    draft.value = null
    await refresh()
  })
}
function remove(row) {
  uni.showModal({ title: '删除日历标记', content: `确认删除「${row.name}」？`, success: result => {
    if (result.confirm) run(async () => { await request(`${base}/${encodeURIComponent(row.id)}`, { method: 'DELETE' }); await refresh() })
  } })
}
</script>
<style scoped>
.marker { padding: 14rpx 0; }
</style>

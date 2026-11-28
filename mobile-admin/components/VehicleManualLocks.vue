<template>
  <view class="card">
    <button size="mini" :disabled="busy" @tap="load">查看人工锁车记录</button>
    <button size="mini" :disabled="busy" @tap="creating = true">新增锁定</button>
    <view v-if="creating">
      <picker :range="types" range-key="label" @change="selected = Number($event.detail.value)"><view>类型：{{ types[selected].label }}</view></picker>
      <view>开始时间（北京时间）</view><picker mode="date" @change="start = $event.detail.value"><view>{{ start || '选择开始日期' }}</view></picker><picker mode="time" @change="from = $event.detail.value"><view>{{ from }}</view></picker>
      <view>结束时间（北京时间）</view><picker mode="date" :start="start" @change="end = $event.detail.value"><view>{{ end || '选择结束日期' }}</view></picker><picker mode="time" @change="to = $event.detail.value"><view>{{ to }}</view></picker>
      <input v-model="reason" maxlength="200" placeholder="填写锁定原因" />
      <button size="mini" :disabled="busy" @tap="create">确认锁定</button><button size="mini" :disabled="busy" @tap="creating = false">取消</button>
    </view>
    <view v-if="loaded && !locks.length">暂无生效中的人工锁定</view>
    <view v-for="lock in locks" :key="lock.id">
      <view>{{ typeName(lock.lockType) }} · {{ stamp(lock.startDate) }} 至 {{ stamp(lock.endDate) }}</view><view>{{ lock.reason }}</view>
      <button size="mini" :disabled="busy" @tap="release(lock)">解除锁定</button>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { request } from '../utils/api.js'
const props = defineProps({ vehicleId: { type: String, required: true } })
const locks = ref([]), error = ref(''), loaded = ref(false), busy = ref(false), creating = ref(false)
const types = [{ code: 'manual_unavailable', label: '人工停用' }, { code: 'maintenance', label: '维护' }, { code: 'reserved', label: '预留' }]
const selected = ref(0), start = ref(''), end = ref(''), from = ref('09:00'), to = ref('18:00'), reason = ref('')
const typeName = code => types.find(type => type.code === code)?.label || '人工锁定'
const stamp = value => new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ')
const path = () => '/ops/v1/vehicles/' + encodeURIComponent(props.vehicleId) + '/locks'
async function refresh() { locks.value = (await request(path())).items; loaded.value = true }
async function run(operation) {
  if (busy.value) return
  busy.value = true; error.value = ''
  try { await operation() } catch (cause) { if ([403, 404].includes(cause.statusCode)) { locks.value = []; loaded.value = false }; error.value = cause.message }
  finally { busy.value = false }
}
function load() { return run(refresh) }
function create() {
  if (!reason.value.trim() || !start.value || !end.value) { error.value = '请填写锁定原因和起止日期'; return }
  const startDate = `${start.value}T${from.value}:00+08:00`, endDate = `${end.value}T${to.value}:00+08:00`
  if (Date.parse(endDate) < Date.parse(startDate) || Date.parse(endDate) <= Date.now()) { error.value = '请核对锁定起止时间'; return }
  return run(async () => {
    await request(path(), { method: 'POST', data: { lockType: types[selected.value].code, startDate, endDate, reason: reason.value.trim() } })
    creating.value = false; reason.value = ''; await refresh()
  })
}
function release(lock) {
  uni.showModal({ title: '解除车辆锁定', editable: true, placeholderText: '填写解除原因', success: result => {
    if (!result.confirm) return
    const explanation = result.content?.trim()
    if (!explanation || explanation.length > 200) { error.value = '解除原因须为 1 至 200 字'; return }
    run(async () => { await request(path() + '/' + encodeURIComponent(lock.id) + '/release', { method: 'PATCH', data: { reason: explanation } }); await refresh() })
  } })
}
</script>

<template><view>
  <button v-if="!draft" @tap="open">改期／换车</button>
  <view v-else>
    <view>调整 {{order.externalOrderNo}} · 原车牌 {{order.vehiclePlate}}</view>
    <input v-model.trim="draft.vehiclePlate" maxlength="191" placeholder="执行车牌" />
    <view v-for="[key,label] in fields" :key="key">
      <view>{{label}}（北京时间）</view>
      <picker mode="date" :value="draft[key].date" @change="draft[key].date=$event.detail.value"><view>{{draft[key].date || '选择日期'}}</view></picker>
      <picker mode="time" :value="draft[key].time" @change="draft[key].time=$event.detail.value"><view>{{draft[key].time || '选择时间'}}</view></picker>
      <button v-if="draft[key].date || draft[key].time" size="mini" @tap="draft[key].date='';draft[key].time=''">清空{{label}}</button>
    </view>
    <view v-if="!draft.plannedPickupAt.date && !draft.plannedPickupAt.time">
      <view v-for="line in draft.inspections" :key="line.id">
        <view>{{line.label}}约定查验时间（北京时间）</view>
        <picker mode="date" :value="line.when.date" @change="line.when.date=$event.detail.value"><view>{{line.when.date || '选择日期'}}</view></picker>
        <picker mode="time" :value="line.when.time" @change="line.when.time=$event.detail.value"><view>{{line.when.time || '选择时间'}}</view></picker>
      </view>
    </view>
    <textarea v-model.trim="draft.reason" maxlength="300" placeholder="填写变更原因" />
    <view v-if="error">{{error}}</view><view>新档期冲突时保留原车和原档期。</view>
    <button :disabled="busy || !draft.vehiclePlate || !draft.reason" @tap="save">确认变更</button>
    <button :disabled="busy" @tap="draft=null">不保存</button>
  </view>
</view></template>
<script setup>
import {ref} from 'vue'
import {request} from '../../utils/api.js'
const props=defineProps({order:{type:Object,required:true}}),emit=defineEmits(['changed'])
const fields=[['plannedPickupAt','约定交车'],['plannedReturnAt','约定还车'],['inventoryStartAt','库存占用开始'],['inventoryEndAt','库存占用结束']]
const draft=ref(null),busy=ref(false),error=ref('')
function timeDraft(raw) {
  const text = raw ? new Date(Date.parse(raw) + 28800000).toISOString() : ''
  return {raw, original:text.slice(0,16), date:text.slice(0,10), time:text.slice(11,16)}
}
function open() {
  const order = props.order
  const d = {vehiclePlate:order.vehiclePlate, version:order.version, reason:'', inspections:[]}
  for (const [key] of fields) d[key] = timeDraft(order[key])
  d.inspections = (order.lines || []).filter(line => line.revision.trigger === 'before_pickup_48h')
    .map(line => ({id:line.id, label:line.revision.name, when:timeDraft(line.dueAt)}))
  draft.value = d
  error.value = ''
}
function selectedTime(value, label, required = false) {
  if (!value.date && !value.time && !required) return null
  if (!value.date || !value.time) throw new Error('请补全' + label + '的日期和时间')
  const text = value.date + 'T' + value.time
  return text === value.original ? value.raw : text + ':00+08:00'
}
async function save() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const d = draft.value
    const body = {version:d.version, vehiclePlate:d.vehiclePlate, reason:d.reason}
    for (const [key,label] of fields) {
      const value = selectedTime(d[key], label)
      if (value || key.startsWith('planned')) body[key] = value
    }
    if (!body.plannedPickupAt && d.inspections.length) {
      body.inspectionTimes = {}
      for (const line of d.inspections) body.inspectionTimes[line.id] = selectedTime(line.when, line.label, true)
    }
    await request('/ops/v1/handoff-services/orders/'+encodeURIComponent(props.order.id)+'/schedule', {method:'PATCH',data:body})
    draft.value = null
    emit('changed')
    uni.showToast({title:'委托已更新'})
  } catch (e) {
    error.value = e.message || '保存失败，请刷新后重试'
  } finally {
    busy.value = false
  }
}
</script>

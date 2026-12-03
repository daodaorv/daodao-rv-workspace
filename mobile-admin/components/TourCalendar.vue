<template>
  <view class="direction-b-screen"><button class="action" size="mini" :disabled="busy" @tap="load">查看每日价格与库存</button>
    <view v-if="items" class="card"><view v-for="row in items" :key="row.date"><button class="action" size="mini" @tap="edit(row)">{{ row.date }} · 库存 {{ row.stock }} · {{ row.status === 'closed' ? '关闭' : '开放' }}</button></view>
      <button class="action" size="mini" @tap="edit()">添加日期</button>
      <form v-if="draft" @submit="save"><picker mode="date" :value="draft.date" @change="draft.date = $event.detail.value"><view>日期：{{ draft.date || '请选择' }}</view></picker>
        <label v-if="campsite">营位价（元）<input v-model="draft.price" type="digit" /></label><label v-else>成人价（元）<input v-model="draft.adultPrice" type="digit" /></label><label v-if="!campsite">儿童价（元）<input v-model="draft.childPrice" type="digit" /></label><label>库存<input v-model="draft.stock" type="number" /></label>
        <label>开放预订<switch :checked="draft.status === 'available'" @change="draft.status = $event.detail.value ? 'available' : 'closed'" /></label><label>备注<input v-model.trim="draft.remark" /></label>
        <button class="action" size="mini" form-type="submit" :disabled="busy">保存该日配置</button></form>
    </view><view v-if="error" class="error">{{ error }}</view>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { request } from '../utils/api.js'
const props = defineProps({ campsite: { type: Boolean, default: false }, batch: { type: Object, required: true }, tour: { type: Object, required: true } })
const items = ref(null), draft = ref(null), error = ref(''), busy = ref(false)
const path = () => (props.campsite ? '/ops/v1/campsites/site-types/' : '/ops/v1/tours/batches/') + encodeURIComponent(props.batch.id) + '/calendar'
async function load() {
  if (busy.value) return
  busy.value = true; error.value = ''
  try { items.value = (await request(path())).items; draft.value = null }
  catch (cause) { error.value = cause.message }
  finally { busy.value = false }
}
function edit(row) { draft.value = row ? { ...row } : { date: '', price: props.batch.price, adultPrice: props.tour.pricePerPerson, childPrice: props.tour.childPrice, stock: props.campsite ? props.batch.totalStock : props.batch.maxPeople, status: 'available', remark: '' } }
async function save() {
  if (busy.value) return
  const row = { ...draft.value }
  if (!row.date || (props.campsite ? [row.price, row.stock] : [row.adultPrice, row.childPrice, row.stock]).some(v => String(v).trim() === '')) { error.value = '请填写日期、价格和库存'; return }
  busy.value = true; error.value = ''
  try { const result = await request(path(), { method: 'PUT', data: { items: [row] } }); items.value = result.items; draft.value = null }
  catch (cause) { error.value = cause.message }
  finally { busy.value = false }
}
</script>

<style scoped src="../styles/operations-direction-b.css"></style>

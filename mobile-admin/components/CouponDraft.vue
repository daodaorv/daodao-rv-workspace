<template>
  <form class="card operation-panel" @submit="save">
    <label>优惠券名称<input v-model.trim="draft.name" maxlength="120" /></label>
    <picker :range="types" range-key="label" :value="typeIndex" @change="typeIndex = Number($event.detail.value)"><view>券类型：{{ types[typeIndex].label }}</view></picker>
    <template v-if="typeIndex !== 2"><label>面额（元）<input v-model="draft.amount" type="digit" /></label><label>最低消费（元）<input v-model="draft.minAmount" type="digit" /></label><label>单位数量<input v-model="draft.quantity" type="number" /></label></template>
    <view v-else>每张券抵扣一个租赁日</view>
    <label>库存<input v-model="draft.stock" type="number" /></label><label>每人限领<input v-model="draft.limitPerUser" type="number" /></label>
    <label>适用范围<input v-model.trim="draft.scope" maxlength="120" /></label>
    <template v-if="typeIndex !== 2"><label>品类编码<input v-model.trim="draft.categoryCode" maxlength="40" /></label><label>品类名称<input v-model.trim="draft.categoryName" maxlength="80" /></label></template>
    <textarea v-model.trim="draft.products" placeholder="适用商品类型，每行一个" /><textarea v-model.trim="draft.description" maxlength="300" placeholder="使用说明" />
    <view v-for="item in dates" :key="item.key"><picker mode="date" :value="draft[item.key]" @change="draft[item.key] = $event.detail.value"><view>{{ item.label }}：{{ draft[item.key] || '不限' }}</view></picker><picker v-if="draft[item.key]" mode="time" :value="draft[item.time]" @change="draft[item.time] = $event.detail.value"><view>{{ draft[item.time] }}（北京时间）</view></picker><button class="action" v-if="draft[item.key]" size="mini" @tap="draft[item.key] = ''">清除日期</button></view>
    <view v-if="error" class="error">{{ error }}</view><button class="action action-primary" size="mini" :disabled="busy" form-type="submit">保存草稿</button><button class="action" size="mini" :disabled="busy" @tap="$emit('cancel')">取消</button>
  </form>
</template>
<script setup>
import { reactive, ref } from 'vue'
import { request } from '../utils/api.js'
const emit = defineEmits(['saved','cancel'])
const types = [{ code: 'discount', label: '满减券' }, { code: 'membership', label: '会员券' }, { code: 'daily_rental_day', label: '日租抵用券' }]
const dates = [{ key: 'from', time: 'startTime', label: '开始日期' }, { key: 'to', time: 'endTime', label: '结束日期' }]
const draft = reactive({ name: '', amount: '0', minAmount: '0', quantity: '1', stock: '0', limitPerUser: '1', scope: '全品类', categoryCode: 'discount', categoryName: '满减券', products: '', description: '', from: '', to: '', startTime: '00:00', endTime: '23:59' })
const typeIndex = ref(0), busy = ref(false), error = ref('')
async function save() {
  if (busy.value) return
  error.value = ''
  const daily = typeIndex.value === 2
  if (!draft.name || !draft.scope || (!daily && (!draft.categoryCode || !draft.categoryName))) { error.value = '请补全名称、适用范围和品类'; return }
  if (!daily && [draft.amount,draft.minAmount].some(v => !/^\d+(\.\d{1,2})?$/.test(v))) { error.value = '金额应为非负数，最多两位小数'; return }
  const body = { name: draft.name, type: types[typeIndex.value].code, couponKind: daily ? 'daily_rental_day' : 'amount_discount', unit: daily ? 'day' : 'amount', quantity: daily ? 1 : Number(draft.quantity), amount: daily ? 0 : Math.round(Number(draft.amount) * 100), minAmount: daily ? 0 : Math.round(Number(draft.minAmount) * 100), stock: Number(draft.stock), limitPerUser: Number(draft.limitPerUser), scope: draft.scope, categoryCode: daily ? 'daily' : draft.categoryCode, categoryName: daily ? '日租抵扣' : draft.categoryName, applicableProducts: draft.products.split(/\r?\n/).map(v => v.trim()).filter(Boolean), description: draft.description }
  if (draft.from) body.validFrom = new Date(`${draft.from}T${draft.startTime}:00+08:00`).toISOString()
  if (draft.to) body.validTo = new Date(`${draft.to}T${draft.endTime}:59.999+08:00`).toISOString()
  busy.value = true
  try { await request('/ops/v1/coupons', { method: 'POST', data: body }); emit('saved') } catch (cause) { error.value = cause.message } finally { busy.value = false }
}
</script>

<style scoped src="../styles/operations-direction-b.css"></style>

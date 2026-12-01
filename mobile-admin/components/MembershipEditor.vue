<template>
  <form class="card operation-panel" @submit="save">
    <view class="section-title">{{ record.id ? '修改' : '新增' }}{{ benefit ? '会员权益' : '会员套餐' }}</view>
    <label>名称<input v-model.trim="form.name" maxlength="40" /></label>
    <template v-if="benefit">
      <label>权益说明<input v-model.trim="form.description" maxlength="120" /></label>
      <label>图标名称<input v-model.trim="form.icon" maxlength="40" /></label>
      <picker :range="types" range-key="label" :value="typeIndex" @change="form.type = types[Number($event.detail.value)].code"><view>类型：{{ types[typeIndex].label }}</view></picker>
      <label>权益值<input v-model.trim="form.value" maxlength="120" /></label>
    </template>
    <template v-else>
      <label>推荐套餐<switch :checked="form.isRecommended" @change="form.isRecommended = $event.detail.value" /></label>
      <label>自动续费<switch :checked="form.autoRenewEnabled" @change="form.autoRenewEnabled = $event.detail.value" /></label>
      <label>续费说明<input v-model.trim="form.autoRenewDescription" maxlength="120" /></label>
      <view>套餐包含的权益</view>
      <checkbox-group @change="form.benefitIds = $event.detail.value"><label v-for="item in benefits" :key="item.id"><checkbox :value="item.id" :checked="form.benefitIds.includes(item.id)" />{{ item.name }}{{ item.active ? '' : '（已停用）' }}</label></checkbox-group>
      <button class="action" v-if="!ready" :disabled="busy" size="mini" @tap="loadBenefits">重新读取权益</button>
    </template>
    <label v-for="field in numbers" :key="field.key">{{ field.label }}<input v-model="form[field.key]" type="number" /></label>
    <label>启用<switch :checked="form.active" @change="form.active = $event.detail.value" /></label>
    <view v-if="error" class="error">{{ error }}</view>
    <button class="action action-primary" form-type="submit" :disabled="busy || !ready" size="mini">保存</button><button class="action" size="mini" :disabled="busy" @tap="$emit('cancel')">取消</button>
  </form>
</template>
<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { request } from '../utils/api.js'
const props = defineProps({ record: { type: Object, required: true }, benefit: Boolean })
const emit = defineEmits(['cancel', 'saved'])
const types = [ { code: 'DISCOUNT', label: '折扣' }, { code: 'COUPON', label: '优惠券' }, { code: 'FREE_SERVICE', label: '免费服务' }, { code: 'PRIORITY_BOOKING', label: '优先预订' }, { code: 'DEDICATED_SUPPORT', label: '专属客服' } ]
const defaults = props.benefit ? { name: '', description: '', icon: '', type: 'DISCOUNT', value: '', grantQuantity: 1, validityDays: '', sort: 0, active: true } : { name: '', price: 0, originalPrice: 0, durationMonths: 1, sort: 0, active: true, isRecommended: false, autoRenewEnabled: false, autoRenewDescription: '', benefitIds: [] }
const form = reactive(Object.fromEntries(Object.entries(defaults).map(([key, initial]) => [key, props.record[key] ?? initial])))
const typeIndex = computed(() => Math.max(0, types.findIndex(item => item.code === form.type)))
const numbers = (props.benefit ? [['grantQuantity', '发放数量'], ['validityDays', '有效天数（可留空）']] : [['price', '售价（元）'], ['originalPrice', '原价（元）'], ['durationMonths', '有效月数']]).concat([['sort', '排序']]).map(([key, label]) => ({ key, label }))
const benefits = ref([]), ready = ref(props.benefit), busy = ref(false), error = ref('')
async function loadBenefits() {
  busy.value = true; error.value = ''
  try { benefits.value = (await request('/ops/v1/membership/benefits')).benefits; ready.value = true }
  catch (cause) { error.value = cause.message }
  finally { busy.value = false }
}
async function save() {
  if (!ready.value || busy.value) return
  const data = { ...form }
  for (const { key, label } of numbers) {
    if (key === 'validityDays' && data[key] === '') { delete data[key]; continue }
    if (String(data[key]).trim() === '' || !Number.isSafeInteger(Number(data[key]))) { error.value = '请填写有效的' + label; return }
    data[key] = Number(data[key])
  }
  if (props.record.id) {
    for (const key of Object.keys(data)) if (JSON.stringify(data[key]) === JSON.stringify(props.record[key] ?? defaults[key])) delete data[key]
    if (!Object.keys(data).length) { emit('cancel'); return }
  }
  busy.value = true; error.value = ''
  const resource = props.benefit ? 'benefits' : 'packages'
  const suffix = props.record.id ? '/' + encodeURIComponent(props.record.id) : ''
  try { await request('/ops/v1/membership/' + resource + suffix, { method: props.record.id ? 'PATCH' : 'POST', data }); emit('saved') }
  catch (cause) { error.value = cause.message }
  finally { busy.value = false }
}
onMounted(() => { if (!props.benefit) loadBenefits() })
</script>

<style scoped src="../styles/operations-direction-b.css"></style>

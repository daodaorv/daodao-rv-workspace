<template>
  <view class="fee-editor">
    <view class="title">{{ row ? '编辑费用' : '新增费用' }}</view>
    <view v-if="row">费用编码：{{ row.code }}</view>
    <label>费用名称<input v-model="draft.name" maxlength="100" placeholder="填写费用名称" /></label>
    <picker v-for="field in fields" :key="field.key" :range="field.options" range-key="label" :value="selected(field)" @change="draft[field.key] = field.options[Number($event.detail.value)].value">
      <view>{{ field.label }}：{{ field.options[selected(field)]?.label || '请选择' }}</view>
    </picker>
    <label>金额（元）<input v-model="draft.priceYuan" type="digit" placeholder="最多两位小数" /></label>
    <label v-if="draft.pricingUnit === 'per_day'">收费封顶天数<input v-model="draft.maxDays" type="number" placeholder="不填则不封顶" /></label>
    <label v-if="draft.businessLine === 'rental' && draft.quantityUnit && draft.pricingUnit !== 'per_order'">单笔数量上限<input v-model="draft.maxQuantity" type="number" placeholder="不填则不限制数量" /></label>
    <view v-if="storeId">适用范围：本店</view>
    <label v-else-if="draft.scopeType === 'store'">适用门店编号<input v-model="draft.storeIds" placeholder="多个门店编号用逗号分隔" /></label>
    <template v-if="draft.scopeType === 'resource'">
      <label>资源类型<input v-model="draft.resourceType" placeholder="填写资源类型" /></label>
      <label>适用资源编号<input v-model="draft.resourceIds" placeholder="多个资源编号用逗号分隔" /></label>
    </template>
    <label v-if="draft.businessLine === 'rental'">不参与分润和优惠<switch :checked="draft.excludeFromCommission" @change="draft.excludeFromCommission = $event.detail.value" /></label>
    <label>必选<switch :checked="draft.required" @change="draft.required = $event.detail.value" /></label>
    <label>默认选中<switch :checked="draft.defaultSelected" @change="draft.defaultSelected = $event.detail.value" /></label>
    <view v-if="row?.descriptionContent" class="rich-description">
      <view>费用说明</view>
      <view v-if="row.description">{{ row.description }}</view>
      <view>请在 PC 管理端编辑富文本说明。</view>
    </view>
    <label v-else>费用说明<textarea v-model="draft.description" maxlength="1000" /></label>
    <view v-if="error" class="error">{{ error }}</view>
    <button v-if="conflict" size="mini" :disabled="busy" @tap="refresh">读取最新配置</button>
    <button class="fee-action fee-action--primary" :disabled="busy || conflict" :loading="busy" @tap="save">保存配置</button>
    <button class="fee-action" size="mini" :disabled="busy" @tap="$emit('close')">取消编辑</button>
  </view>
</template>
<script setup>
import { computed, ref } from 'vue'
import { request } from '../utils/api.js'
import { businessLabels, types, units, scopeLabels, quantityLabels, feeDraft, feePayload } from '../utils/value-fee-form.mjs'

const props = defineProps({ initial: { type: Object, default: null }, storeId: { type: String, default: '' } })
const emit = defineEmits(['close', 'saved', 'denied'])
const row = ref(props.initial)
const draft = ref(feeDraft(row.value, props.storeId))
const error = ref('')
const busy = ref(false)
const conflict = ref(false)
function field(key, label, labels) {
  return { key, label, options: Object.entries(labels).map(([value, text]) => ({ value, label: text })) }
}
const fields = computed(() => {
  const feeTypes = { ...types }
  if (!feeTypes[draft.value.feeType]) feeTypes[draft.value.feeType] = draft.value.feeType ? '原有费用类型' : '请选择'
  const result = [field('businessLine', '业务线', businessLabels), field('feeType', '费用类型', feeTypes), field('pricingUnit', '计价单位', units)]
  if (!props.storeId) result.push(field('scopeType', '适用范围', scopeLabels))
  if (draft.value.businessLine === 'rental') result.push(field('quantityUnit', '数量单位', quantityLabels))
  return result
})
function selected(item) { return item.options.findIndex(option => option.value === draft.value[item.key]) }
async function refresh() {
  if (busy.value || !row.value) return
  busy.value = true
  try {
    row.value = await request('/ops/v1/value-fees/' + encodeURIComponent(row.value.id))
    draft.value = feeDraft(row.value, props.storeId)
    error.value = ''
    conflict.value = false
  } catch (cause) {
    error.value = cause.message
    if ([403, 404].includes(cause.statusCode)) emit('denied', cause.message)
  } finally { busy.value = false }
}
async function save() {
  if (busy.value || conflict.value) return
  busy.value = true
  error.value = ''
  try {
    const data = feePayload(draft.value, row.value)
    const path = row.value ? '/ops/v1/value-fees/' + encodeURIComponent(row.value.id) : '/ops/v1/value-fees'
    await request(path, { method: row.value ? 'PATCH' : 'POST', data })
    emit('saved')
  } catch (cause) {
    conflict.value = Boolean(row.value && cause.statusCode === 409)
    error.value = cause.message
    if ([403, 404].includes(cause.statusCode)) emit('denied', cause.message)
  } finally { busy.value = false }
}
</script>
<style scoped>
.fee-editor {
  padding: 24rpx;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius-lg);
  background: var(--dd-surface);
}

label, picker {
  display: block;
  margin: 24rpx 0;
}

input, textarea, picker {
  box-sizing: border-box;
  min-height: 88rpx;
  padding: 16rpx 0;
  border-bottom: 1px solid var(--dd-line);
}

switch { margin-left: 18rpx; }

.fee-action {
  min-height: 88rpx;
  margin: 8rpx 12rpx 8rpx 0;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
  color: var(--dd-nav);
}

.fee-action::after { border: 0; }

.fee-action--primary {
  display: flex;
  align-items: center;
  justify-content: center;
  border-color: var(--dd-action-primary);
  background: var(--dd-action-primary);
  color: var(--dd-action-primary-text);
  font-size: var(--dd-mobile-button);
}
.fee-action--primary:not([disabled]):hover,
.fee-action--primary:not([disabled]):active,
.fee-action--primary.button-hover:not([disabled]) {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}

.fee-action[disabled] {
  border-color: var(--dd-line);
  background: var(--dd-line-soft);
  color: var(--dd-text-secondary);
}
</style>

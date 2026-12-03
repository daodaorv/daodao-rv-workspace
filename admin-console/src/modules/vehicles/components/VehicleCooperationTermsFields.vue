<template>
  <div class="terms">
    <label>合作方式
      <el-select v-model="mode" placeholder="待填写" clearable @change="changeMode">
        <el-option label="按订单分润点" value="points" />
        <el-option label="按天底价" value="floor" />
      </el-select>
    </label>
    <label v-if="mode">
      {{ mode === 'points' ? '平台分润点（%）' : '每天底价（元）' }}
      <el-input-number v-model="amount" :min="0" :max="mode === 'points' ? 100 : 1000000" :precision="2" @change="emitValue" />
      <small v-if="mode === 'points'">请自行填写。举例，非默认：一单可分润 1000 元，平台 35%，合作商 650 元，平台剩余 350 元。</small>
      <small v-else>请自行填写。举例，非默认：每天底价 400 元。</small>
    </label>
    <template v-if="mode">
      <label>生效起日 <el-date-picker v-model="startsAt" type="date" value-format="YYYY-MM-DD" @change="emitValue" /></label>
      <label>生效止日 <el-date-picker v-model="endsAt" type="date" value-format="YYYY-MM-DD" @change="emitValue" /></label>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import type { VehicleCooperationTerms } from '@/api/types/vehicles'

const value = defineModel<VehicleCooperationTerms | null>()
const emit = defineEmits<{ validity: [valid: boolean] }>()
const mode = ref<'points' | 'floor' | ''>('')
const amount = ref<number>()
const startsAt = ref('')
const endsAt = ref('')

watch(value, terms => {
  if (!terms) return
  mode.value = terms.mode
  amount.value = (terms.mode === 'points' ? terms.platformBasisPoints : terms.dailyCents) / 100
  startsAt.value = terms.startsAt ? terms.startsAt.slice(0, 10) : ''
  endsAt.value = terms.endsAt ? terms.endsAt.slice(0, 10) : ''
}, { immediate: true })

function changeMode() {
  amount.value = undefined
  emitValue()
}

function emitValue() {
  const selectedMode = mode.value
  const selectedAmount = amount.value
  const valid = !selectedMode || Boolean(typeof selectedAmount === 'number' && startsAt.value && endsAt.value && startsAt.value <= endsAt.value)
  emit('validity', valid)
  if (!selectedMode || !valid || typeof selectedAmount !== 'number') {
    value.value = null
    return
  }

  const dates = {
    startsAt: startsAt.value,
    endsAt: endsAt.value,
  }
  const scaledAmount = Math.round(selectedAmount * 100)
  value.value = selectedMode === 'points'
    ? { mode: selectedMode, platformBasisPoints: scaledAmount, ...dates }
    : { mode: selectedMode, dailyCents: scaledAmount, ...dates }
}
</script>

<style scoped>
.terms { display: grid; gap: 12px; }
label { display: grid; gap: 6px; }
small { color: #055e6b; }
</style>

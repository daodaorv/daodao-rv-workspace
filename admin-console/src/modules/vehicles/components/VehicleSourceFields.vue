<template>
  <label data-testid="vehicle-source-type">车辆来源
    <el-select :model-value="sourceType" @update:model-value="form.sourceType = $event" @change="form.sourceOwnerId = ''">
      <el-option v-for="option in options" :key="option.value" :label="option.label" :value="option.value" />
    </el-select>
    <small>平台统一录车，一车唯一来源；经营分配不改变车辆来源。</small>
  </label>
  <label v-if="sourceType !== 'self_operated'" data-testid="vehicle-source-owner">来源主体
    <el-select v-model="form.sourceOwnerId" filterable clearable :placeholder="placeholder" no-data-text="暂无符合来源资格的主体">
      <el-option v-for="owner in filteredOwners" :key="owner.id" :label="owner.label" :value="owner.id" />
    </el-select>
    <small>{{ qualificationHint }}</small>
  </label>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { VEHICLE_SOURCE_TYPE_OPTIONS } from '../admin-vehicles-page-logic'

const props = withDefaults(defineProps<{
  form: { sourceType?: string; sourceOwnerId?: string }
  owners?: Array<{ id: string; type: string; label: string }>
  options?: readonly { value: string; label: string }[]
}>(), { owners: () => [], options: () => VEHICLE_SOURCE_TYPE_OPTIONS })

// 候选资格由来源候选接口校验；客户端只使用对应来源类型，不从分销渠道推导代理商。
const sourceType = computed(() => props.form.sourceType || 'self_operated')
const filteredOwners = computed(() => props.owners.filter(owner => owner.type === sourceType.value && ['agency', 'partner', 'hosting'].includes(owner.type)))
const placeholder = computed(() => sourceType.value === 'agency' ? '选择具备供车资格的代理商' : sourceType.value === 'hosting' ? '选择托管车主' : '选择合作商')
const qualificationHint = computed(() => sourceType.value === 'agency'
  ? '供车主体须同时具备代理商和车辆来源方两种有效资格；分销商身份仅用于渠道。'
  : sourceType.value === 'hosting' ? '托管车主账号须有效，由平台统一录车并绑定。'
    : '供车主体须具备车辆来源方有效资格。')
</script>

<style scoped>
label { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
small { color: #637087; line-height: 1.6; }
</style>

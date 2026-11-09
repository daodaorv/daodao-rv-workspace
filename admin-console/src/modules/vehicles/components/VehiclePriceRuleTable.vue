<template>
  <el-table v-loading="loading" :data="items" row-key="id" empty-text="暂无策略，请先录入对应价格参数">
    <el-table-column type="expand" width="48">
      <template #default="{ row }">
        <div class="targets-panel">
          <div class="targets-heading"><strong>适用对象 · {{ row.targets.length }}</strong><el-input v-if="row.targets.length > 8" v-model="filters[row.id]" clearable placeholder="搜索城市、门店、车型或车辆" aria-label="搜索适用对象" class="target-search" /></div>
          <p v-if="!row.targets.length" class="muted">全国统一，不指定适用对象。</p>
          <div v-else class="target-list">
            <div v-for="target in visibleTargets(row)" :key="targetKey(target)" class="target-item">
              <span>{{ targetLabel(target) }}</span>
              <el-button link type="danger" :disabled="row.targets.length <= 1" :aria-label="`从${row.name}移除${targetLabel(target)}`" @click="emit('removeTarget', row, target)">移除</el-button>
            </div>
            <p v-if="!visibleTargets(row).length" class="muted">没有匹配的适用对象</p>
          </div>
        </div>
      </template>
    </el-table-column>
    <el-table-column prop="name" label="策略名称" min-width="150" />
    <el-table-column label="适用对象" min-width="130"><template #default="{ row }">{{ row.kind === 'time_factor' ? '全国统一' : `${row.targets.length} 个对象` }}</template></el-table-column>
    <el-table-column label="日期范围" min-width="190"><template #default="{ row }">{{ row.startDate ? `${row.startDate} 至 ${row.endDate}` : '长期固定' }}</template></el-table-column>
    <el-table-column label="参数值" min-width="100"><template #default="{ row }">{{ value(row) }}</template></el-table-column>
    <el-table-column label="状态" width="85"><template #default="{ row }"><el-tag :type="row.active ? 'success' : 'info'">{{ row.active ? '启用' : '停用' }}</el-tag></template></el-table-column>
    <el-table-column label="操作" width="140" fixed="right"><template #default="{ row }"><el-button link @click="emit('edit', row)">编辑</el-button><el-button link type="danger" @click="emit('remove', row)">删除</el-button></template></el-table-column>
  </el-table>
</template>

<script setup lang="ts">
import { reactive } from 'vue'
import type { PriceRuleTarget, VehiclePriceRule } from '@/api/vehicle-pricing'

const props = defineProps<{
  items: VehiclePriceRule[]
  loading: boolean
  cities: Array<{ id: string; name: string }>
  stores: Array<{ id: string; name: string }>
  profiles: Array<{ id: string; brand: string; model: string }>
  vehicles: Array<{ id: string; name: string }>
  targetLabels: import('@/api/vehicle-pricing').PriceRuleTargetLabels
}>()
const emit = defineEmits<{ edit: [rule: VehiclePriceRule]; remove: [rule: VehiclePriceRule]; removeTarget: [rule: VehiclePriceRule, target: PriceRuleTarget] }>()
const filters = reactive<Record<string, string>>({})

function targetKey(target: PriceRuleTarget) { return ['cityId', 'storeId', 'brandModelProfileId', 'vehicleId'].map(key => key in target ? String(target[key as keyof PriceRuleTarget]) : '').join('|') }
function targetLabel(target: PriceRuleTarget) {
  const city = 'cityId' in target ? props.targetLabels.city[target.cityId] || props.cities.find(item => item.id === target.cityId)?.name || target.cityId : ''
  const store = 'storeId' in target ? props.targetLabels.store[target.storeId] || props.stores.find(item => item.id === target.storeId)?.name || target.storeId : ''
  const vehicle = 'vehicleId' in target ? props.targetLabels.vehicle[target.vehicleId] || props.vehicles.find(item => item.id === target.vehicleId)?.name || target.vehicleId : ''
  const profile = 'brandModelProfileId' in target ? props.profiles.find(item => item.id === target.brandModelProfileId) : null
  const profileName = 'brandModelProfileId' in target ? props.targetLabels.brandModelProfile[target.brandModelProfileId] || (profile ? `${profile.brand} ${profile.model}` : target.brandModelProfileId) : ''
  return [city && `城市：${city}`, store && `门店：${store}`, vehicle && `车辆：${vehicle}`, profileName && `型号：${profileName}`].filter(Boolean).join(' · ')
}
function visibleTargets(rule: VehiclePriceRule) {
  const keyword = filters[rule.id]?.trim().toLowerCase()
  return keyword ? rule.targets.filter(target => targetLabel(target).toLowerCase().includes(keyword)) : rule.targets
}
function value(rule: VehiclePriceRule) {
  if (rule.kind === 'city_factor' || rule.kind === 'time_factor') return `${((rule.factorBasisPoints || 0) / 10000).toFixed(2)} 倍`
  return `${(rule.amountCents || 0) / 100} 元`
}
</script>

<style scoped>
.targets-panel{padding:12px 20px}.targets-heading{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:12px}.target-search{max-width:290px}.target-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:8px}.target-item{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 10px;border:1px solid #e4e7ec;border-radius:6px}.target-item span{overflow-wrap:anywhere}.muted{color:#667085;margin:6px 0}@media(max-width:600px){.targets-panel{padding:8px}.targets-heading{align-items:stretch;flex-direction:column}.target-search{max-width:none}}
</style>

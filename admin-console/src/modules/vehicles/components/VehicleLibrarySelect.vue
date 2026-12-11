<template>
  <div class="vehicle-library-select">
    <el-alert v-if="error" :title="error" type="error" :closable="false"><el-button @click="load">重试</el-button></el-alert>
    <el-select v-model="storeId" :disabled="disabled || loading" filterable clearable placeholder="请选择门店" @change="changeStore">
      <el-option v-for="item in stores" :key="item.id" :label="item.name" :value="item.id" />
    </el-select>
    <el-select :model-value="modelValue || undefined" :disabled="disabled || !storeId || loading" :loading="loading" filterable clearable placeholder="请选择车辆（车牌 / 名称）" @update:model-value="selectVehicle">
      <el-option v-for="item in options" :key="item.id" :value="item.id" :label="`${item.licensePlate || '未上牌'} · ${item.name}`" />
    </el-select>
    <small v-if="!loading && !error && storeId && !options.length">该门店下暂无可选车辆，请先在车辆库入库。</small>
  </div>
</template>
<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { fetchAdminVehicles } from '@/api/vehicles'
import type { AdminVehicleRecord } from '@/api/types/vehicles'
const props = withDefaults(defineProps<{ modelValue?: string; disabled?: boolean; store?: string; businessForm?: string; allowedIds?: string[]; allowedSourceTypes?: string[] }>(), { modelValue: '', disabled: false, store: '' })
const emit = defineEmits<{ 'update:modelValue': [value: string]; change: [vehicle: AdminVehicleRecord | undefined]; restored: [vehicle: AdminVehicleRecord] }>()
const vehicles = ref<AdminVehicleRecord[]>([])
const storeId = ref(props.store), loading = ref(false), error = ref('')
const stores = computed(() => [...new Map(vehicles.value.filter(v => !props.store || v.storeId === props.store).map(v => [v.storeId, { id: v.storeId, name: v.store?.name || v.storeId }])).values()])
const options = computed(() => vehicles.value.filter(v => v.storeId === storeId.value && (!props.allowedIds || props.allowedIds.includes(v.id)) && (!props.allowedSourceTypes || props.allowedSourceTypes.includes(v.sourceType || ''))))
function clearVehicle() { emit('update:modelValue', ''); emit('change', undefined) }
function changeStore() { clearVehicle() }
function selectVehicle(value: string | undefined) { emit('update:modelValue', value || ''); emit('change', vehicles.value.find(v => v.id === value)) }
function restore() { const vehicle = vehicles.value.find(v => v.id === props.modelValue); if (vehicle) { storeId.value = vehicle.storeId; emit('restored', vehicle) } }
let requestVersion = 0
async function load() {
  const version = ++requestVersion
  loading.value = true; error.value = ''
  try {
    const allVehicles: AdminVehicleRecord[] = []
    for (let page = 1; ; page++) { const data = await fetchAdminVehicles({page, pageSize: 50, storeId: props.store || undefined, businessForm: props.businessForm || undefined}); if (version !== requestVersion) return; allVehicles.push(...data.vehicles); if (!data.vehicles.length || page * 50 >= data.pagination.total) break }
    vehicles.value = allVehicles; restore()
  } catch (e) { if (version !== requestVersion) return; error.value = e instanceof Error ? e.message : '车辆库加载失败' }
  finally { if (version === requestVersion) loading.value = false }
}
watch(() => props.modelValue, restore)
watch(() => props.store, value => { storeId.value = value; changeStore(); void load() })
watch(() => props.businessForm, () => { clearVehicle(); void load() })
onMounted(load)
</script>
<style scoped>.vehicle-library-select{display:grid;gap:8px;width:100%;min-width:0}.vehicle-library-select :deep(.el-select){width:100%}small{color:#667085}</style>

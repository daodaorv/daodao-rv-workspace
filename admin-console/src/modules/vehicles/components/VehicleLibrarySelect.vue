<template>
  <div class="vehicle-library-select">
    <el-alert v-if="error" :title="error" type="error" :closable="false"><el-button @click="load">重试</el-button></el-alert>
    <el-select v-model="storeId" :disabled="disabled || loading" filterable clearable placeholder="请选择门店" @change="changeStore">
      <el-option v-for="item in stores" :key="item.id" :label="item.name" :value="item.id" />
    </el-select>
    <el-select v-model="modelId" :disabled="disabled || !storeId || loading" filterable clearable placeholder="请选择车型库车型" @change="clearVehicle">
      <el-option v-for="item in models" :key="item.id" :label="item.name" :value="item.id" />
    </el-select>
    <el-select :model-value="modelValue || undefined" :disabled="disabled || !storeId || !modelId || loading" :loading="loading" filterable clearable placeholder="请选择车辆（车牌 / VIN）" @update:model-value="selectVehicle">
      <el-option v-for="item in options" :key="item.id" :value="item.id" :label="`${item.licensePlate || '未上牌'} · ${item.name} · ${item.vin || item.id}`" />
    </el-select>
    <small v-if="!loading && !error && storeId && modelId && !options.length">该门店车型下暂无车辆，请先在车辆库入库。</small>
  </div>
</template>
<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { fetchAdminVehicles, fetchAdminVehicleModels } from '@/api/vehicles'
import type { AdminVehicleRecord, AdminVehicleModelRecord } from '@/api/types'
const props = withDefaults(defineProps<{ modelValue?: string; disabled?: boolean; store?: string; allowedIds?: string[] }>(), { modelValue: '', disabled: false, store: '' })
const emit = defineEmits<{ 'update:modelValue': [value: string]; change: [vehicle: AdminVehicleRecord | undefined] }>()
const vehicles = ref<AdminVehicleRecord[]>([]), catalog = ref<AdminVehicleModelRecord[]>([])
const storeId = ref(props.store), modelId = ref(''), loading = ref(false), error = ref('')
const stores = computed(() => [...new Map(vehicles.value.filter(v => !props.store || v.storeId === props.store).map(v => [v.storeId, { id: v.storeId, name: v.store?.name || v.storeId }])).values()])
const models = computed(() => catalog.value.filter(m => vehicles.value.some(v => v.storeId === storeId.value && v.modelCatalogId === m.id)))
const options = computed(() => vehicles.value.filter(v => v.storeId === storeId.value && v.modelCatalogId === modelId.value && (!props.allowedIds || props.allowedIds.includes(v.id))))
function clearVehicle() { emit('update:modelValue', ''); emit('change', undefined) }
function changeStore() { modelId.value = ''; clearVehicle() }
function selectVehicle(value: string | undefined) { emit('update:modelValue', value || ''); emit('change', vehicles.value.find(v => v.id === value)) }
function restore() { const vehicle = vehicles.value.find(v => v.id === props.modelValue); if (vehicle) { storeId.value = vehicle.storeId; modelId.value = vehicle.modelCatalogId || '' } }
async function load() {
  loading.value = true; error.value = ''
  try {
    const allVehicles: AdminVehicleRecord[] = [], allModels: AdminVehicleModelRecord[] = []
    for (let page = 1; ; page++) { const data = await fetchAdminVehicles({page, pageSize: 50, storeId: props.store || undefined}); allVehicles.push(...data.vehicles); if (!data.vehicles.length || page * 50 >= data.pagination.total) break }
    for (let page = 1; ; page++) { const data = await fetchAdminVehicleModels({page, pageSize: 50}); allModels.push(...data.models); if (!data.models.length || page * 50 >= data.pagination.total) break }
    vehicles.value = allVehicles; catalog.value = allModels; restore()
  } catch (e) { error.value = e instanceof Error ? e.message : '车辆库加载失败' }
  finally { loading.value = false }
}
watch(() => props.modelValue, restore)
watch(() => props.store, value => { storeId.value = value; changeStore(); void load() })
onMounted(load)
</script>
<style scoped>.vehicle-library-select{display:grid;gap:8px;width:100%;min-width:0}.vehicle-library-select :deep(.el-select){width:100%}small{color:#667085}</style>

<template>
  <section class="grants" aria-label="员工工作范围与职能">
    <strong>平台职能</strong>
    <small>角色仅在平台工作范围生效；无需平台权限时留空。</small>
    <el-select :model-value="modelValue.headquartersRoleCodes" multiple filterable clearable placeholder="选择平台职能或自定义角色" @update:model-value="setPlatform">
      <el-option v-for="r in headquartersRoles" :key="r.code" :value="r.code" :label="r.name" />
    </el-select>
    <strong>门店职能</strong>
    <small>可为多个门店统一设置，再单独调整。批量应用将替换所选门店的角色，不影响其他门店。</small>
    <el-select v-model="bulkStores" multiple filterable placeholder="选择要统一配置的门店"><el-option v-for="s in stores" :key="s.id" :value="s.id" :label="s.name" /></el-select>
    <el-select v-model="bulkRoles" multiple filterable placeholder="选择门店职能或自定义角色"><el-option v-for="r in storeRoles" :key="r.code" :value="r.code" :label="r.name" /></el-select>
    <el-button :disabled="!bulkStores.length || !bulkRoles.length" @click="applyBulk">应用到所选 {{ bulkStores.length }} 家门店</el-button>
    <div v-for="row in modelValue.stores" :key="row.storeId" class="store-row">
      <strong>{{ stores.find(s => s.id === row.storeId)?.name || row.storeId }}</strong>
      <el-button link type="danger" @click="remove(row.storeId)">移除该店授权</el-button>
      <el-select :model-value="row.roleCodes" multiple filterable :aria-label="'调整门店职能：' + row.storeId" placeholder="选择该店职能" @update:model-value="(codes: string[]) => setStore(row.storeId, codes)"><el-option v-for="r in storeRoles" :key="r.code" :value="r.code" :label="r.name" /></el-select>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElButton, ElOption, ElSelect } from 'element-plus'
import type { ScopedStaffAssignments, SystemRoleRecord } from '@/api/types/system'
import { applyStoreRoles } from './scoped-staff-assignments'
const props = defineProps<{modelValue: ScopedStaffAssignments; roles: SystemRoleRecord[]; stores: {id: string; name: string}[]}>()
const emit = defineEmits<{ 'update:modelValue': [value: ScopedStaffAssignments] }>()
const employeeRoles = computed(() => props.roles.filter(r => r.type === 'admin'))
const headquartersRoles = computed(() => employeeRoles.value.filter(r => r.assignmentScopes?.includes('headquarters')))
const storeRoles = computed(() => employeeRoles.value.filter(r => r.assignmentScopes?.includes('store')))
const bulkStores = ref<string[]>([]), bulkRoles = ref<string[]>([])
function setPlatform(codes: string[]) { emit('update:modelValue', { ...props.modelValue, headquartersRoleCodes: codes }) }
function setStore(id: string, codes: string[]) { emit('update:modelValue', applyStoreRoles(props.modelValue, [id], codes)) }
function remove(id: string) { emit('update:modelValue', { ...props.modelValue, stores: props.modelValue.stores.filter(s => s.storeId !== id) }) }
function applyBulk() { emit('update:modelValue', applyStoreRoles(props.modelValue, bulkStores.value, bulkRoles.value)); bulkStores.value = []; bulkRoles.value = [] }
</script>
<style scoped>
.grants { display: grid; gap: 10px; } small { color: var(--dd-text-secondary); } .store-row { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 5px; } .store-row .el-select { grid-column: 1 / -1; }
</style>

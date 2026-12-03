<template>
  <section class="cost-operations">
    <form v-if="mode === 'bindings'" class="cost-toolbar" @submit.prevent="load(1)">
      <el-input v-model="keyword" clearable placeholder="按车牌或车辆名称查找" />
      <el-button type="primary" plain native-type="submit" :loading="busy">查询</el-button>
    </form>
    <el-button v-else type="primary" plain :loading="busy" @click="load(1)">刷新成本服务</el-button>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-table v-if="mode === 'bindings'" :data="bindings" empty-text="暂无可开单托管绑定">
      <el-table-column prop="plateNumber" label="车牌" />
      <el-table-column prop="vehicle.name" label="车辆" />
      <el-table-column prop="vehicle.store.name" label="所属门店" />
      <el-table-column label="操作">
        <template #default="{ row }">
          <el-button link type="primary" @click="selected = row">查看绑定并开成本单</el-button>
        </template>
      </el-table-column>
    </el-table>
    <p v-else-if="hasStore === false">请使用车辆所属门店的员工账号办理成本服务。</p>
    <el-table v-else :data="services" empty-text="本店暂无已支付成本单">
      <el-table-column prop="vehicleName" label="车辆" />
      <el-table-column prop="plateNumber" label="车牌" />
      <el-table-column prop="costType" label="成本类型" />
      <el-table-column label="金额（元）">
        <template #default="{ row }">{{ row.amount.toFixed(2) }}</template>
      </el-table-column>
      <el-table-column prop="reason" label="原因" />
      <el-table-column label="服务状态">
        <template #default="{ row }">{{ serviceLabel(row.serviceStatus) }}</template>
      </el-table-column>
      <el-table-column prop="serviceNote" label="最新进展" />
      <el-table-column label="操作">
        <template #default="{ row }">
          <el-button v-if="row.serviceStatus !== 'completed'" link type="primary" @click="editProgress(row)">
            {{ row.serviceStatus === 'pending' ? '安排服务' : '记录进展' }}
          </el-button>
        </template>
      </el-table-column>
    </el-table>
    <div v-if="page > 1 || hasMore" class="cost-toolbar">
      <el-button :disabled="busy || page === 1" @click="load(page - 1)">上一页</el-button>
      <span>第 {{ page }} 页</span>
      <el-button :disabled="busy || !hasMore" @click="load(page + 1)">下一页</el-button>
    </div>
    <el-dialog :model-value="Boolean(selected)" title="托管绑定详情 · 开成本单" @close="selected = null">
      <HostingCostChargeForm v-if="selected" :key="selected.id" :binding-id="selected.id" :vehicle="selected.vehicle.name" :store="selected.vehicle.store.name" @saved="selected = null" />
    </el-dialog>
    <el-dialog :model-value="Boolean(progress)" title="安排服务与记录进展" @close="progress = null">
      <el-form v-if="progress" label-position="top" @submit.prevent="saveProgress">
        <p>{{ progress.vehicleName }} · {{ progress.plateNumber }}</p>
        <el-form-item v-if="progress.serviceStatus === 'arranged'" label="服务状态">
          <el-select v-model="nextStatus">
            <el-option label="已安排" value="arranged" />
            <el-option label="已完成" value="completed" />
          </el-select>
        </el-form-item>
        <el-form-item label="服务进展">
          <el-input v-model="progressNote" type="textarea" maxlength="1000" show-word-limit />
        </el-form-item>
        <el-alert v-if="progressError" :title="progressError" type="error" :closable="false" />
        <el-button type="primary" native-type="submit" :loading="busy" :disabled="!progressNote.trim()">保存进展</el-button>
      </el-form>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElAlert, ElButton, ElDialog, ElForm, ElFormItem, ElInput, ElOption, ElSelect, ElTable, ElTableColumn } from 'element-plus'
import {
  fetchHostingCostBindings, fetchHostingPaidCostServices, saveHostingCostServiceProgress,
  type HostingCostBindingOption, type HostingPaidCostService
} from '@/api/hosting'
import HostingCostChargeForm from './HostingCostChargeForm.vue'

const props = defineProps<{ mode: 'bindings' | 'services' }>()
const keyword = ref('')
const error = ref('')
const busy = ref(false)
const page = ref(1)
const hasMore = ref(false)
const hasStore = ref<boolean>()
const bindings = ref<HostingCostBindingOption[]>([])
const services = ref<HostingPaidCostService[]>([])
const selected = ref<HostingCostBindingOption | null>(null)
const progress = ref<HostingPaidCostService | null>(null)
const progressNote = ref('')
const progressError = ref('')
const nextStatus = ref<'arranged' | 'completed'>('arranged')
function serviceLabel(status: HostingPaidCostService['serviceStatus']) {
  return { pending: '已支付，待安排', arranged: '已安排', completed: '服务已完成' }[status]
}

async function load(nextPage: number) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    if (props.mode === 'bindings') {
      const result = await fetchHostingCostBindings(keyword.value.trim(), nextPage)
      bindings.value = result.items
      hasMore.value = result.hasMore
    } else {
      const result = await fetchHostingPaidCostServices(nextPage)
      services.value = result.items
      hasMore.value = result.hasMore
      hasStore.value = result.hasStore
    }
    page.value = nextPage
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '托管成本业务加载失败'
  } finally {
    busy.value = false
  }
}

function editProgress(row: HostingPaidCostService) {
  progress.value = row
  progressNote.value = ''
  progressError.value = ''
  nextStatus.value = 'arranged'
}

async function saveProgress() {
  if (!progress.value || !progressNote.value.trim() || busy.value) return
  busy.value = true
  progressError.value = ''
  try {
    const updated = await saveHostingCostServiceProgress(progress.value.id, {
      status: nextStatus.value, note: progressNote.value.trim(), expectedUpdatedAt: progress.value.updatedAt
    })
    services.value = services.value.map(row => row.id === updated.id ? updated : row)
    progress.value = null
  } catch (cause) {
    progressError.value = cause instanceof Error ? cause.message : '服务进展保存失败'
  } finally {
    busy.value = false
  }
}

onMounted(() => void load(1))
</script>

<style scoped>
.cost-operations { display: grid; gap: 12px; justify-items: start; }
.cost-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
}

.cost-toolbar :deep(.el-input) {
  width: 220px;
}
</style>

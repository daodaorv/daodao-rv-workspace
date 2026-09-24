<template>
  <section v-if="auth.permissionSet.has('finance.view')">
    <h4>车辆成本</h4>
    <p>租赁按日均成本记录，寄售按车主结算基准记录。未录入不等于零成本。</p>
    <el-button @click="edit()">录入成本</el-button>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-table v-loading="loading" :data="records" empty-text="暂无成本记录，请补录">
      <el-table-column label="成本类别"><template #default="{ row }">{{ labels[row.costType] }}</template></el-table-column>
      <el-table-column label="金额（元）"><template #default="{ row }">{{ (row.amountCents / 100).toFixed(2) }}</template></el-table-column>
      <el-table-column label="生效时间"><template #default="{ row }">{{ formatTime(row.effectiveFrom) }}</template></el-table-column>
      <el-table-column label="截止时间"><template #default="{ row }">{{ row.effectiveTo ? formatTime(row.effectiveTo) : '持续有效' }}</template></el-table-column>
      <el-table-column prop="source" label="成本依据" /><el-table-column prop="remark" label="说明" />
      <el-table-column label="操作"><template #default="{ row }"><el-button v-if="!row.effectiveTo" link @click="edit(row)">调整成本</el-button></template></el-table-column>
    </el-table>
    <el-dialog v-model="visible" title="车辆成本录入" width="520px" append-to-body>
      <el-form label-position="top">
        <el-form-item label="成本类别"><el-select v-model="draft.costType" :disabled="Boolean(previousId)"><el-option v-for="(label, code) in labels" :key="code" :label="label" :value="code" /></el-select></el-form-item>
        <el-form-item label="金额（元）"><el-input-number v-model="draft.amount" :min="0" :precision="2" :max="21474836.47" /></el-form-item>
        <el-form-item label="生效时间"><el-date-picker v-model="draft.effectiveFrom" type="datetime" /></el-form-item>
        <el-form-item label="成本依据"><el-input v-model="draft.source" maxlength="200" /></el-form-item>
        <el-form-item label="调整说明"><el-input v-model="draft.remark" type="textarea" maxlength="1000" /></el-form-item>
      </el-form>
      <el-alert v-if="formError" :title="formError" type="error" :closable="false" />
      <template #footer><el-button @click="visible=false">取消</el-button><el-button type="primary" :loading="saving" @click="save">保存</el-button></template>
    </el-dialog>
  </section>
</template>
<script setup lang="ts">
import { ref, watch } from 'vue'
import { request } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
const props = defineProps<{ vehicleId: string }>()
const auth = useAuthStore()
const labels: Record<string, string> = { new_vehicle_sale: '新车销售成本', used_vehicle_sale: '二手车销售成本', consignment_settlement: '寄售车主结算基准', rental_daily: '租赁日均成本' }
interface Cost { id: string; costType: string; amountCents: number; effectiveFrom: string; effectiveTo: string | null; source: string; remark: string }
const records = ref<Cost[]>([]), loading = ref(false), saving = ref(false), visible = ref(false), error = ref(''), formError = ref(''), previousId = ref('')
const draft = ref({ costType: 'rental_daily', amount: undefined as number | undefined, effectiveFrom: new Date(), source: '', remark: '' })
const base = () => `/admin/v1/vehicles/${encodeURIComponent(props.vehicleId)}/costs`
const formatTime = (value: string) => new Date(value).toLocaleString('zh-CN')
async function load() {
  if (!props.vehicleId || !auth.permissionSet.has('finance.view')) return
  loading.value = true; error.value = ''
  try { records.value = (await request<{ records: Cost[] }>(base())).records }
  catch(e) { error.value = e instanceof Error ? e.message : '成本加载失败' } finally { loading.value = false }
}
function edit(row?: Cost) {
  previousId.value = row?.id ?? ''; formError.value = ''
  draft.value = { costType: row?.costType ?? 'rental_daily', amount: row ? row.amountCents / 100 : undefined, effectiveFrom: new Date(), source: '', remark: '' }; visible.value = true
}
async function save() {
  const value = draft.value
  if (value.amount === undefined || !Number.isFinite(value.amount) || !value.effectiveFrom || !value.source.trim() || !value.remark.trim()) { formError.value = '请完整填写成本、时间、依据和说明'; return }
  saving.value = true; formError.value = ''
  try {
    await request(`${base()}${previousId.value ? `/${encodeURIComponent(previousId.value)}/revisions` : ''}`, { method: 'POST', body: JSON.stringify({ costType: value.costType, amountCents: Math.round(value.amount * 100), effectiveFrom: new Date(value.effectiveFrom).toISOString(), effectiveTo: null, source: value.source, remark: value.remark }) })
    visible.value = false; await load()
  } catch(e) { formError.value = e instanceof Error ? e.message : '成本保存失败' } finally { saving.value = false }
}
watch(() => props.vehicleId, () => { records.value = []; visible.value = false; void load() }, { immediate: true })
</script>

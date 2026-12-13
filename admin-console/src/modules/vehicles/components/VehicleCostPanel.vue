<template>
  <section v-if="auth.permissionSet.has('finance.view')">
    <h4>车辆成本</h4>
    <p v-if="sourceType === 'partner'">合作车辆按交车或换车时生效的租赁成本结算。比例表示合作方所得，固定日额按实际履约时长折算。</p>
    <p v-else>车辆成本供平台内部经营与结算使用。</p>
    <el-button @click="edit()">录入成本</el-button>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-table v-loading="loading" :data="records" empty-text="暂无成本记录，请补录">
      <el-table-column label="成本类别"><template #default="{ row }">{{ labels[row.costType] }}</template></el-table-column>
      <el-table-column label="结算方式"><template #default="{ row }">{{ row.pricingMode === 'percentage' ? `按比例 ${((row.rateBps || 0) / 100).toFixed(2)}%` : `固定 ${(row.amountCents / 100).toFixed(2)} 元` }}</template></el-table-column>
      <el-table-column label="生效时间"><template #default="{ row }">{{ formatTime(row.effectiveFrom) }}</template></el-table-column>
      <el-table-column label="截止时间"><template #default="{ row }">{{ row.effectiveTo ? formatTime(row.effectiveTo) : '持续有效' }}</template></el-table-column>
      <el-table-column prop="source" label="成本依据" /><el-table-column prop="remark" label="说明" />
      <el-table-column label="操作"><template #default="{ row }"><el-button v-if="!row.effectiveTo" link @click="edit(row)">调整成本</el-button></template></el-table-column>
    </el-table>
    <el-dialog v-model="visible" title="车辆成本录入" width="520px" append-to-body>
      <el-form label-position="top">
        <el-form-item label="成本类别"><el-select v-model="draft.costType" :disabled="Boolean(previousId)"><el-option v-for="(label, code) in labels" :key="code" :label="label" :value="code" /></el-select></el-form-item>
        <el-form-item label="结算方式"><el-radio-group v-model="draft.pricingMode"><el-radio value="fixed">固定金额</el-radio><el-radio value="percentage">按可分配金额比例</el-radio></el-radio-group></el-form-item>
        <el-form-item v-if="draft.pricingMode === 'fixed'" :label="draft.costType === 'rental_daily' ? '固定日额（元／天）' : '固定金额（元）'"><el-input-number v-model="draft.amount" :min="0" :precision="2" :max="21474836.47" /></el-form-item>
        <el-form-item v-else :label="sourceType === 'partner' && draft.costType === 'rental_daily' ? '合作方分润比例（%）' : '结算比例（%）'"><el-input-number v-model="draft.ratePercent" :min="0" :max="100" :precision="2" /></el-form-item>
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
const props = defineProps<{ vehicleId: string; sourceType?: string | null }>()
const auth = useAuthStore()
const labels: Record<string, string> = { new_vehicle_sale: '新车销售成本', used_vehicle_sale: '二手车销售成本', consignment_settlement: '寄售车主结算基准', rental_daily: '租赁日均成本' }
interface Cost { id: string; costType: string; pricingMode?: 'fixed' | 'percentage'; amountCents: number; rateBps?: number | null; effectiveFrom: string; effectiveTo: string | null; source: string; remark: string }
const records = ref<Cost[]>([]), loading = ref(false), saving = ref(false), visible = ref(false), error = ref(''), formError = ref(''), previousId = ref('')
const draft = ref({ costType: 'rental_daily', pricingMode: 'fixed' as 'fixed' | 'percentage', amount: undefined as number | undefined, ratePercent: undefined as number | undefined, effectiveFrom: new Date(), source: '', remark: '' })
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
  draft.value = { costType: row?.costType ?? 'rental_daily', pricingMode: row?.pricingMode ?? 'fixed', amount: row ? row.amountCents / 100 : undefined, ratePercent: row?.rateBps == null ? undefined : row.rateBps / 100, effectiveFrom: new Date(), source: row?.source ?? '', remark: '', }; visible.value = true
}
async function save() {
  const value = draft.value
  if ((value.pricingMode === 'fixed' && (value.amount === undefined || !Number.isFinite(value.amount))) || (value.pricingMode === 'percentage' && (value.ratePercent === undefined || !Number.isFinite(value.ratePercent))) || !value.effectiveFrom || !value.source.trim() || !value.remark.trim()) { formError.value = '请完整填写结算方式、金额/比例、时间、依据和说明'; return }
  saving.value = true; formError.value = ''
  try {
    await request(`${base()}${previousId.value ? `/${encodeURIComponent(previousId.value)}/revisions` : ''}`, { method: 'POST', body: JSON.stringify({ costType: value.costType, pricingMode: value.pricingMode, amountCents: value.pricingMode === 'fixed' ? Math.round((value.amount || 0) * 100) : 0, rateBps: value.pricingMode === 'percentage' ? Math.round((value.ratePercent || 0) * 100) : null, priority: 0, effectiveFrom: new Date(value.effectiveFrom).toISOString(), effectiveTo: null, source: value.source, remark: value.remark }) })
    visible.value = false; await load()
  } catch(e) { formError.value = e instanceof Error ? e.message : '成本保存失败' } finally { saving.value = false }
}
watch(() => props.vehicleId, () => { records.value = []; visible.value = false; void load() }, { immediate: true })
</script>

<template>
  <el-dialog v-model="editVisible" title="编辑供应商底价" width="min(480px, 95vw)" :close-on-click-modal="false">
    <el-form v-if="editing" label-position="top">
      <el-form-item label="收费项"><el-input :model-value="editing.feeType" disabled /></el-form-item>
      <el-form-item label="底价（分）"><el-input-number v-model="editAmount" :min="0" :max="2147483647" :precision="0" :disabled="saving" /></el-form-item>
    </el-form>
    <el-alert v-if="editError" type="error" :title="editError" :closable="false" />
    <template #footer><el-button :disabled="saving" @click="editVisible = false">取消</el-button><el-button type="primary" :loading="saving" @click="updateRule">保存修改</el-button></template>
  </el-dialog>
  <div class="rule-editor"><el-select v-model="editingId" placeholder="选择需要编辑的底价规则" filterable><el-option v-for="rule in rules" :key="rule.id" :value="rule.id" :label="`${rule.feeType} · ${rule.supplierId} · 版本${rule.version}`" /></el-select><el-button :disabled="!editingId" @click="openEdit">编辑底价</el-button></div>
  <section class="page"><h1>供应商底价规则</h1><el-alert title="底价仅用于平台内部应付，不会展示给客户、分销商或公开分润详情。" :closable="false" /><div class="toolbar"><el-select v-model="resourceType"><el-option label="营地" value="campsite" /><el-option label="旅游产品" value="tour" /></el-select><el-select v-model="resourceId" filterable clearable placeholder="选择产品"><el-option v-for="item in products" :key="item.id" :label="item.label" :value="item.id" /></el-select><el-select v-model="supplierId" filterable remote :remote-method="loadSuppliers" clearable placeholder="搜索有效供应商"><el-option v-for="item in partners" :key="item.id" :label="item.name + '（' + item.partnerNo + '）'" :value="item.id" /></el-select><el-select v-model="feeType" filterable clearable placeholder="选择收费项"><el-option v-for="item in feeCatalog" :key="item.feeType" :value="item.feeType" :label="`${item.name}（${item.feeType}）`"><template #default><span>{{ item.name }}（{{ item.feeType }}）</span><small class="fee-catalog-help">{{ item.description }}</small></template></el-option></el-select><el-input-number v-model="quotedCents" :min="0" placeholder="底价（分）" /><el-button type="primary" @click="saveRule">保存底价</el-button><el-button @click="loadRules">查询</el-button></div><el-table :data="rules" empty-text="暂无底价规则"><el-table-column prop="resourceType" label="资源类型" /><el-table-column prop="resourceId" label="产品编号" /><el-table-column prop="supplierId" label="供应商" /><el-table-column prop="feeType" label="收费项" /><el-table-column label="内部底价"><template #default="scope">¥{{ (scope.row.quotedCents / 100).toFixed(2) }}</template></el-table-column><el-table-column prop="version" label="版本" /><el-table-column label="操作" width="80"><template #default="{row}"><el-button link type="primary" @click="editingId=row.id;openEdit()">编辑</el-button></template></el-table-column><el-table-column prop="status" label="状态" /></el-table><el-alert v-if="error" type="error" :title="error" :closable="false" /></section>
</template>
<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { fetchAdminCampsites } from '../../api/campsite'
import { fetchAdminTours } from '../../api/tour'
import { listCommissionFeeCatalog, type CommissionFeeCatalogItem } from '../../api/commission'
import { listCostRuleSuppliers, listSupplierCostRules, saveSupplierCostRule, type SupplierCostRule } from '../../api/supplier-settlements'
const resourceType = ref<'campsite' | 'tour'>('campsite'), resourceId = ref(''), supplierId = ref(''), feeType = ref(''), quotedCents = ref(0), partners = ref<Array<{id:string;name:string;partnerNo:string}>>([]), rules = ref<SupplierCostRule[]>([]), error = ref('')
const editingId = ref(''), editing = ref<SupplierCostRule | null>(null), editVisible = ref(false), editAmount = ref(0), saving = ref(false), editError = ref('')
const products = ref<Array<{ id: string; label: string }>>([])
const feeCatalog = ref<CommissionFeeCatalogItem[]>([])
let productRequest = 0, ruleRequest = 0
watch(resourceType, async () => {
  const request = ++productRequest
  ++ruleRequest
  resourceId.value = ''
  rules.value = []
  products.value = []
  feeCatalog.value = []
  feeType.value = ''
  editingId.value = ''
  error.value = ''
  try {
    const catalog = await listCommissionFeeCatalog(resourceType.value)
    if (request === productRequest) feeCatalog.value = catalog
    const result = resourceType.value === 'campsite'
      ? (await fetchAdminCampsites({})).map(item => ({ id: item.id, label: item.name || item.id }))
      : (await fetchAdminTours({})).map(item => ({ id: item.id, label: item.title || item.id }))
    if (request === productRequest) products.value = result
  } catch (e) { if (request === productRequest) error.value = e instanceof Error ? e.message : '产品加载失败' }
}, { immediate: true })
function openEdit() {
  const row = rules.value.find(rule => rule.id === editingId.value)
  if (!row) return
  editing.value = { ...row }
  editAmount.value = row.quotedCents
  editError.value = ''
  editVisible.value = true
}
async function updateRule() {
  if (!editing.value || saving.value) return
  if (!Number.isSafeInteger(editAmount.value) || editAmount.value < 0) { editError.value = '请输入非负整数金额'; return }
  saving.value = true
  editError.value = ''
  const row = editing.value
  try {
    const saved = await saveSupplierCostRule({ resourceType: row.resourceType, resourceId: row.resourceId, supplierId: row.supplierId, feeType: row.feeType, quotedCents: editAmount.value, expectedVersion: row.version })
    rules.value = rules.value.map(item => item.id === saved.id ? saved : item)
    editVisible.value = false
  } catch (e) { editError.value = e instanceof Error ? e.message : '底价修改失败' }
  finally { saving.value = false }
}
const loadRules = async () => {
  const request = ++ruleRequest
  rules.value = []
  editingId.value = ''
  error.value = ''
  if (!resourceId.value) return
  try {
    const result = await listSupplierCostRules(resourceType.value, resourceId.value)
    if (request === ruleRequest) rules.value = result
  } catch (e) { if (request === ruleRequest) error.value = e instanceof Error ? e.message : '底价规则加载失败' }
}
const saveRule = async () => { if (!resourceId.value.trim() || !supplierId.value || !feeType.value.trim()) { error.value = '请完整填写资源、供应商和收费项'; return }; try { await saveSupplierCostRule({ resourceType: resourceType.value, resourceId: resourceId.value.trim(), supplierId: supplierId.value, feeType: feeType.value.trim(), quotedCents: quotedCents.value }); await loadRules() } catch (e) { error.value = e instanceof Error ? e.message : '底价规则保存失败' } }
let supplierRequest = 0
async function loadSuppliers(keyword = '') {
  const request = ++supplierRequest
  try {
    const result = await listCostRuleSuppliers(keyword)
    if (request === supplierRequest) partners.value = result.items
  } catch (e) { if (request === supplierRequest) error.value = e instanceof Error ? e.message : '供应商加载失败' }
}
onMounted(() => loadSuppliers())
</script>
<style scoped>.page{padding:24px}.toolbar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:20px 0}.toolbar .el-input,.toolbar .el-select{width:210px}.fee-catalog-help{display:block;color:#909399;font-size:12px}</style>

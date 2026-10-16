<template>
  <section class="page">
    <div class="toolbar"><h1>供应商采购询价</h1><el-button type="primary" @click="openCreate">发起询价</el-button></div>
    <el-alert title="适用于维修维保、营地和旅游路线采购。整备使用固定价套餐任务，不参与询报价。选定报价不会直接付款。" type="info" :closable="false" />
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <div class="toolbar">
      <el-select v-model="status" clearable placeholder="全部状态" @change="changeFilter"><el-option v-for="(label, value) in statuses" :key="value" :label="label" :value="value" /></el-select>
      <el-button :disabled="loading" @click="load">刷新</el-button>
    </div>
    <el-table :data="items" v-loading="loading" empty-text="暂无采购询价">
      <el-table-column prop="inquiryNo" label="询价单号" min-width="220" />
      <el-table-column prop="serviceName" label="采购事项" min-width="180" />
      <el-table-column label="类别" width="120"><template #default="{ row }">{{ services[row.serviceType as InquiryServiceType] }}</template></el-table-column>
      <el-table-column label="状态" width="120"><template #default="{ row }">{{ statuses[row.status as keyof typeof statuses] }}</template></el-table-column>
      <el-table-column label="报价进度" width="130"><template #default="{ row }">{{ row.responses.filter((quote: InquiryResponse) => quote.submittedAt).length }} / {{ row.responses.length }}</template></el-table-column>
      <el-table-column label="回复截止时间" min-width="170"><template #default="{ row }">{{ formatTime(row.responseDueAt) }}</template></el-table-column>
      <el-table-column label="操作" width="160"><template #default="{ row }"><el-button link @click="selected = row">查看报价</el-button><el-button v-if="row.status === 'published'" link type="danger" :disabled="busy" @click="cancel(row)">取消</el-button></template></el-table-column>
    </el-table>
    <el-pagination v-model:current-page="page" :page-size="20" :total="total" layout="prev, pager, next, total" @current-change="load" />

    <div class="toolbar"><h2>采购履约</h2><el-select v-model="procurementStatus" clearable placeholder="全部履约状态" @change="loadProcurements"><el-option v-for="(label, value) in procurementStatuses" :key="value" :label="label" :value="value" /></el-select></div>
    <el-table :data="procurements" v-loading="procurementLoading" empty-text="暂无采购履约单">
      <el-table-column prop="procurementNo" label="采购单号" min-width="245" />
      <el-table-column label="供应商" min-width="150"><template #default="{ row }">{{ row.partner?.name || row.partnerId }}</template></el-table-column>
      <el-table-column prop="serviceName" label="采购事项" min-width="180" />
      <el-table-column label="报价" width="120"><template #default="{ row }">¥{{ (row.quotedCents / 100).toFixed(2) }} / {{ units[row.pricingUnit] || row.pricingUnit }}</template></el-table-column>
      <el-table-column label="状态" width="120"><template #default="{ row }">{{ procurementStatuses[row.status] || row.status }}</template></el-table-column>
      <el-table-column label="证据" width="80"><template #default="{ row }">{{ row.evidenceAssetIds?.length || 0 }} 项</template></el-table-column>
      <el-table-column label="操作" width="150"><template #default="{ row }"><el-button link @click="openProcurement(row)">查看</el-button><el-button v-if="row.status === 'pending_acceptance'" link type="primary" :disabled="busy" @click="accept(row)">验收通过</el-button></template></el-table-column>
    </el-table>

    <el-dialog v-model="procurementVisible" title="采购履约详情" width="720px">
      <template v-if="selectedProcurement"><el-descriptions :column="2" border><el-descriptions-item label="采购单号">{{ selectedProcurement.procurementNo }}</el-descriptions-item><el-descriptions-item label="服务商">{{ selectedProcurement.partner?.name || selectedProcurement.partnerId }}</el-descriptions-item><el-descriptions-item label="采购事项">{{ selectedProcurement.serviceName }}</el-descriptions-item><el-descriptions-item label="报价">¥{{ (selectedProcurement.quotedCents / 100).toFixed(2) }} / {{ units[selectedProcurement.pricingUnit] || selectedProcurement.pricingUnit }}</el-descriptions-item><el-descriptions-item label="完工说明" :span="2">{{ selectedProcurement.completionNote || '供应商尚未提交完工' }}</el-descriptions-item><el-descriptions-item label="证据数量" :span="2">{{ selectedProcurement.evidenceAssetIds?.length || 0 }} 项私有证据</el-descriptions-item></el-descriptions></template>
    </el-dialog>

    <el-dialog v-model="creating" title="发起采购询价" width="680px" top="4vh" :close-on-click-modal="false">
      <el-form label-position="top" class="inquiry-form">
        <el-form-item label="采购类别"><el-select v-model="form.serviceType" @change="refreshSuppliers"><el-option v-for="(label, value) in services" :key="value" :label="label" :value="value" /></el-select></el-form-item>
        <el-form-item label="采购事项"><el-input v-model="form.serviceName" maxlength="160" /></el-form-item>
        <el-form-item label="适用门店"><el-select v-model="form.storeIds" multiple filterable @change="refreshSuppliers"><el-option v-for="store in stores" :key="store.id" :label="store.name" :value="store.id" /></el-select></el-form-item>
        <el-form-item label="定向邀请供应商"><el-select v-model="form.partnerIds" multiple filterable :loading="suppliersLoading" placeholder="先选择门店，列表仅显示具备对应合作能力的供应商"><el-option v-for="partner in suppliers" :key="partner.id" :label="`${partner.name}（${partner.partnerNo}）`" :value="partner.id" /></el-select></el-form-item>
        <el-form-item label="服务需求"><el-input v-model="form.description" type="textarea" :rows="5" maxlength="5000" show-word-limit /></el-form-item>
        <el-form-item label="回复截止时间"><el-date-picker v-model="form.responseDueAt" type="datetime" placeholder="可选，不填则不限制回复时间" /></el-form-item>
      </el-form>
      <template #footer><el-button :disabled="busy" @click="creating = false">返回</el-button><el-button type="primary" :loading="busy" @click="publish">发布询价</el-button></template>
    </el-dialog>

    <el-dialog :model-value="Boolean(selected)" title="询价详情与供应商回复" width="880px" @close="selected = null">
      <template v-if="selected">
        <h3>{{ selected.serviceName }}</h3><p class="requirement">{{ selected.requirement.description }}</p>
        <p>状态：{{ statuses[selected.status] }}；回复截止：{{ formatTime(selected.responseDueAt) }}</p>
        <el-table :data="selected.responses" empty-text="暂无供应商回复">
          <el-table-column label="供应商" min-width="150"><template #default="{ row }">{{ row.partner?.name || row.partnerId }}</template></el-table-column>
          <el-table-column label="报价" min-width="140"><template #default="{ row }">{{ row.priceCents === null ? '尚未报价' : `¥${(row.priceCents / 100).toFixed(2)} / ${units[row.pricingUnit] || row.pricingUnit}` }}</template></el-table-column>
          <el-table-column prop="note" label="报价说明" min-width="200" />
          <el-table-column label="状态" width="100"><template #default="{ row }">{{ responseStatuses[row.status] || row.status }}</template></el-table-column>
          <el-table-column label="操作" width="100"><template #default="{ row }"><el-button v-if="selected.status === 'published' && row.status === 'submitted'" link type="primary" :disabled="busy" @click="choose(row)">选定报价</el-button></template></el-table-column>
        </el-table>
        <el-alert v-if="selected.status === 'awarded'" title="报价已冻结；后续需按采购履约及验收流程生成应付，不能以报价选定代替服务完成。" type="success" :closable="false" />
      </template>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { fetchStores } from '../../api/store'
import { acceptProcurementOrder, cancelServiceInquiry, createServiceInquiry, getInquirySupplierOptions, listProcurementOrders, listServiceInquiries, selectInquiryResponse, type InquiryResponse, type InquiryServiceType, type ProcurementOrder, type ServiceInquiry } from '../../api/cooperation-inquiries'

const services = { repair: '车辆维修', maintenance: '车辆维保', campsite: '营地服务', tour: '旅游路线' }
const statuses = { published: '询价中', awarded: '已选定报价', cancelled: '已取消' }
const responseStatuses: Record<string, string> = { invited: '待回复', submitted: '已报价', selected: '已选定', not_selected: '未选定' }
const procurementStatuses: Record<string, string> = { pending_fulfillment: '待履约', in_progress: '履约中', pending_acceptance: '待验收', completed: '已完成', cancelled: '已取消' }
const units: Record<string, string> = { fixed: '整单', per_service: '次', per_day: '天', per_hour: '小时', per_item: '件', per_person: '人', per_group: '团' }
const items = ref<ServiceInquiry[]>([]), total = ref(0), page = ref(1), status = ref(''), error = ref(''), loading = ref(false), busy = ref(false), creating = ref(false), selected = ref<ServiceInquiry | null>(null)
const stores = ref<Array<{ id: string; name: string }>>([]), suppliers = ref<Array<{ id: string; name: string; partnerNo: string }>>([]), suppliersLoading = ref(false)
const procurements = ref<ProcurementOrder[]>([]), procurementStatus = ref(''), procurementLoading = ref(false), selectedProcurement = ref<ProcurementOrder | null>(null), procurementVisible = ref(false)
const emptyForm = () => ({ serviceType: 'repair' as InquiryServiceType, serviceName: '', storeIds: [] as string[], partnerIds: [] as string[], description: '', responseDueAt: null as Date | null })
const form = ref(emptyForm())
let optionsRequest = 0
const formatTime = (value: string | null) => value ? new Date(value).toLocaleString('zh-CN') : '不限'
async function load() {
  loading.value = true; error.value = ''
  try { const result = await listServiceInquiries(page.value, status.value); items.value = result.items; total.value = result.total }
  catch (e) { error.value = e instanceof Error ? e.message : '采购询价加载失败' }
  finally { loading.value = false }
}
async function loadProcurements() {
  procurementLoading.value = true
  try { procurements.value = (await listProcurementOrders(1, procurementStatus.value)).items } catch (e) { ElMessage.error(e instanceof Error ? e.message : '采购履约加载失败') } finally { procurementLoading.value = false }
}
function openProcurement(order: ProcurementOrder) { selectedProcurement.value = order; procurementVisible.value = true }
async function accept(order: ProcurementOrder) {
  try { const note = (await ElMessageBox.prompt('请填写验收意见', '验收采购履约', { inputValue: '已核验服务完成及证据', inputValidator: value => Boolean(value && value.trim().length >= 2) || '请至少填写两个字' })).value.trim(); busy.value = true; await acceptProcurementOrder(order.id, note); ElMessage.success('采购履约已验收，应付已生成'); await loadProcurements() } catch (e) { if (e !== 'cancel') ElMessage.error(e instanceof Error ? e.message : '验收失败') } finally { busy.value = false }
}
function changeFilter() { page.value = 1; void load() }
async function openCreate() {
  form.value = emptyForm(); suppliers.value = []; creating.value = true
  try { stores.value = await fetchStores() } catch (e) { ElMessage.error(e instanceof Error ? e.message : '门店加载失败') }
}
async function refreshSuppliers() {
  const requestId = ++optionsRequest
  form.value.partnerIds = []; suppliers.value = []
  if (!form.value.storeIds.length) { suppliersLoading.value = false; return }
  suppliersLoading.value = true
  try { const result = await getInquirySupplierOptions(form.value.serviceType, form.value.storeIds); if (requestId === optionsRequest) suppliers.value = result.partners }
  catch (e) { if (requestId === optionsRequest) ElMessage.error(e instanceof Error ? e.message : '供应商加载失败') }
  finally { if (requestId === optionsRequest) suppliersLoading.value = false }
}
async function publish() {
  if (busy.value) return
  if (form.value.serviceName.trim().length < 2 || form.value.description.trim().length < 2 || !form.value.storeIds.length || !form.value.partnerIds.length) { ElMessage.warning('请填写采购事项、服务需求、门店和供应商'); return }
  busy.value = true
  try {
    const serviceType = form.value.serviceType
    await createServiceInquiry({ serviceType, businessType: serviceType === 'campsite' || serviceType === 'tour' ? serviceType : 'service', serviceName: form.value.serviceName.trim(), storeIds: form.value.storeIds, partnerIds: form.value.partnerIds, requirement: { description: form.value.description.trim() }, responseDueAt: form.value.responseDueAt?.toISOString() })
    creating.value = false; page.value = 1; ElMessage.success('询价已发布'); await load()
  } catch (e) { ElMessage.error(e instanceof Error ? e.message : '询价发布失败') }
  finally { busy.value = false }
}
async function choose(response: InquiryResponse) {
  if (!selected.value || busy.value) return
  const inquiryId = selected.value.id
  let reason: string
  try { reason = (await ElMessageBox.prompt('请说明选定理由，确认报价包含的服务内容和计价单位', '选定供应商报价', { inputValidator: value => Boolean(value && value.trim().length >= 2) || '请至少填写两个字' })).value.trim() } catch { return }
  busy.value = true
  try { await selectInquiryResponse(inquiryId, response.id, reason); await load(); selected.value = items.value.find(row => row.id === inquiryId) || null; ElMessage.success('报价已选定并冻结') }
  catch (e) { ElMessage.error(e instanceof Error ? e.message : '选定报价失败') }
  finally { busy.value = false }
}
async function cancel(inquiry: ServiceInquiry) {
  let reason: string
  try { reason = (await ElMessageBox.prompt('请输入取消原因', '取消采购询价', { inputValidator: value => Boolean(value && value.trim().length >= 2) || '请至少填写两个字' })).value.trim() } catch { return }
  busy.value = true
  try { await cancelServiceInquiry(inquiry.id, reason); await load(); ElMessage.success('询价已取消') }
  catch (e) { ElMessage.error(e instanceof Error ? e.message : '取消失败') }
  finally { busy.value = false }
}
onMounted(() => { void load(); void loadProcurements() })
</script>
<style scoped>
.page { padding: 24px; display: grid; gap: 16px; }
.toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.toolbar .el-select { width: 180px; }
.el-form .el-select, .el-form .el-date-editor { width: 100%; }
.requirement { white-space: pre-wrap; overflow-wrap: anywhere; }
.inquiry-form { max-height: calc(100vh - 190px); overflow-y: auto; padding-right: 8px; }
</style>

<template>
  <section class="panel">
    <el-alert title="采购验收生成供应商应付；不通过关联工单重复计费。付款与结算请前往财务模块。" type="info" :closable="false" />
    <div class="filters"><el-select v-model="status" clearable placeholder="全部履约状态" @change="search"><el-option v-for="(label, value) in statuses" :key="value" :value="value" :label="label" /></el-select><el-input v-model="storeId" placeholder="门店编号" @keyup.enter="search" /><el-input v-model="sourceNo" placeholder="采购或询价单号" @keyup.enter="search" /><el-button @click="search">查询</el-button><el-button :disabled="loading" @click="load">{{ error ? '重试' : '刷新' }}</el-button></div>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-table :data="items" v-loading="loading"><el-table-column prop="procurementNo" label="采购单号" /><el-table-column prop="serviceName" label="采购事项" /><el-table-column label="供应商"><template #default="{ row }">{{ row.partner?.name || row.partnerId }}</template></el-table-column><el-table-column label="状态"><template #default="{ row }">{{ statuses[row.status] || row.status }}</template></el-table-column><el-table-column label="操作"><template #default="{ row }"><el-button link @click="open(row)">查看</el-button></template></el-table-column></el-table>
    <el-pagination v-model:current-page="page" :page-size="20" :total="total" layout="prev, pager, next, total" @current-change="load" />
    <el-dialog v-model="visible" title="采购履约详情与验收" width="720px" @closed="clearPreview">
      <template v-if="selected"><p>{{ selected.procurementNo }} · {{ selected.serviceName }}</p><p>冻结采购价：¥{{ (selected.quotedCents / 100).toFixed(2) }} / {{ units[selected.pricingUnit] || selected.pricingUnit }}</p><p>完工说明：{{ selected.completionNote || '尚未提交完工' }}</p><p>询价关联：{{ selected.inquiryId }}</p>
        <div class="filters"><el-button v-if="selected.inquiryNo" @click="viewInquiry">查看采购询价</el-button><el-button v-if="auth.hasPermission('fulfillment.dispatch')" @click="viewWorkOrders">查看履约工单</el-button></div>
        <el-button v-for="(assetId, index) in selected.evidenceAssetIds || []" :key="assetId" :loading="evidenceLoading" @click="viewEvidence(assetId)">查看证据 {{ index + 1 }}</el-button>
        <el-alert v-if="evidenceError" :title="evidenceError" type="error" :closable="false" />
        <img v-if="preview && previewType.startsWith('image/')" :src="preview" alt="采购完工证据" class="evidence" /><video v-else-if="preview" :src="preview" controls class="evidence" />
        <el-input v-if="selected.status === 'pending_acceptance'" v-model="note" type="textarea" placeholder="填写验收意见" />
        <el-button v-if="selected.status === 'pending_acceptance'" type="primary" :loading="busy" :disabled="note.trim().length < 2" @click="accept">验收通过</el-button>
      </template>
    </el-dialog>
  </section>
</template>
<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { useRoute,useRouter } from 'vue-router'
import { useAuthStore } from '../../../stores/auth'
import { acceptProcurementOrder, listProcurementOrders, type ProcurementOrder } from '../../../api/cooperation-inquiries'
import { requestBlob } from '../../../api/http'
const statuses: Record<string, string> = { pending_fulfillment: '待履约', in_progress: '履约中', pending_acceptance: '待验收', completed: '已完成', cancelled: '已取消' }
const units: Record<string, string> = { fixed: '整单', per_service: '次', per_day: '天', per_hour: '小时', per_item: '件', per_person: '人', per_group: '团' }
const route=useRoute(),router=useRouter(),auth=useAuthStore()
function viewWorkOrders(){if(selected.value)void router.push({query:{...route.query,tab:'work-orders',sourceNo:selected.value.procurementNo}})}
function viewInquiry(){if(selected.value?.inquiryNo)void router.push({query:{...route.query,tab:'inquiries',sourceNo:selected.value.inquiryNo}})}
const items = ref<ProcurementOrder[]>([]), selected = ref<ProcurementOrder>(), page = ref(1), total = ref(0), status = ref(''), storeId = ref(''), sourceNo = ref(typeof route.query.sourceNo==='string'?route.query.sourceNo:''), loading = ref(false), busy = ref(false), error = ref(''), visible = ref(false), note = ref(''), preview = ref(''), previewType = ref(''), evidenceError = ref(''), evidenceLoading = ref(false)
async function load() {
  loading.value = true; error.value = ''
  try { const result = await listProcurementOrders(page.value, status.value, storeId.value, sourceNo.value); items.value = result.items; total.value = result.total }
  catch (e) { error.value = e instanceof Error ? e.message : '采购履约加载失败' }
  finally { loading.value = false }
}
function search() { page.value = 1; void load() }
function clearPreview() { if (preview.value) URL.revokeObjectURL(preview.value); preview.value = ''; evidenceError.value = '' }
function open(order: ProcurementOrder) { clearPreview(); selected.value = order; note.value = ''; visible.value = true }
async function viewEvidence(id: string) {
  evidenceLoading.value = true; clearPreview()
  try { const blob = await requestBlob('/v1/media-assets/' + encodeURIComponent(id) + '/content'); previewType.value = blob.type; preview.value = URL.createObjectURL(blob) }
  catch (e) { evidenceError.value = e instanceof Error ? e.message : '证据加载失败，请重试' }
  finally { evidenceLoading.value = false }
}
async function accept() {
  if (!selected.value || busy.value || note.value.trim().length < 2) return
  busy.value = true
  try { selected.value = await acceptProcurementOrder(selected.value.id, note.value.trim()); await load() }
  catch (e) { error.value = e instanceof Error ? e.message : '验收失败，当前资料已保留' }
  finally { busy.value = false }
}
onMounted(load); onBeforeUnmount(clearPreview)
</script>
<style scoped>.panel{display:grid;gap:16px}.filters{display:flex;gap:12px}.filters .el-input,.filters .el-select{width:200px}.evidence{display:block;max-width:100%;max-height:480px;margin:16px 0}</style>

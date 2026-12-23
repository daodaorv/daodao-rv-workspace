<template>
  <section>
    <h2 v-if="rentalCommissionEnabled">结算明细与导出</h2>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <div class="toolbar">
      <el-input v-model="keyword" clearable :placeholder="cooperationServiceEnabled ? '对账单号、服务单号或订单号' : '对账单号或订单号'" @keyup.enter="search" />
      <el-select v-model="subject" clearable placeholder="全部科目" @change="search">
        <el-option v-for="(label, key) in subjects" :key="key" :value="key" :label="label" />
      </el-select>
      <el-button @click="search">查询</el-button>
      <el-button type="primary" :loading="exporting" @click="download">导出结算总表</el-button>
      <el-button v-if="rentalCommissionEnabled" @click="showPayout()">登记打款与上传凭证</el-button>
      <el-button v-if="canViewCollection" @click="openBill()">服务费对账与收款凭证</el-button>
    </div>
    <p class="export-hint">导出包含当前关键词下全部可见科目，不受科目筛选限制。</p>
    <el-table v-loading="loading" :data="rows">
      <el-table-column prop="referenceNo" :label="cooperationServiceEnabled ? '对账单号或服务单号' : '对账单号'" min-width="170" />
      <el-table-column prop="partyName" label="结算主体" min-width="156" />
      <el-table-column prop="vehicleName" label="车辆" min-width="110" />
      <el-table-column prop="orderNo" label="关联订单" min-width="140" />
      <el-table-column prop="subjectLabel" label="科目" min-width="140" />
      <el-table-column label="分润基数" min-width="110"><template #default="{ row }">{{ row.basisCents == null ? '—' : (row.basisCents / 100).toFixed(2) + ' 元' }}</template></el-table-column>
      <el-table-column label="金额" min-width="100"><template #default="{ row }">{{ (row.amountCents / 100).toFixed(2) }} 元</template></el-table-column>
      <el-table-column prop="direction" label="方向" />
      <el-table-column label="进租金分润池" min-width="110"><template #default="{ row }">{{ row.inPool ? '是' : '否' }}</template></el-table-column>
      <el-table-column prop="statusLabel" label="状态" min-width="110" />
      <el-table-column label="操作" min-width="140"><template #default="{ row }">
        <el-button v-if="row.billId && canViewCollection" type="primary" link @click="openBill(row.billId)">查看收款凭证</el-button>
        <router-link v-if="row.serviceId && canViewService" :to="'/cooperation-services/orders/' + row.serviceId">打开服务单</router-link>
        <el-button v-if="row.settlementBatchId" type="primary" link @click="openBatch(row.settlementBatchId)">{{ rentalCommissionEnabled ? '查看打款单' : '查看结算批次' }}</el-button>
        <el-button v-else-if="canPrepare(row)" type="primary" link :disabled="saving" @click="prepare(row)">生成打款单</el-button>
      </template></el-table-column>
    </el-table>
    <el-pagination v-model:current-page="page" :page-size="20" :total="total" layout="prev,pager,next,total" @current-change="load" />
    <el-dialog v-if="rentalCommissionEnabled" v-model="payout" title="分润打款与凭证" width="90%" destroy-on-close @closed="load">
      <CommissionSettlementBatchesPage :initial-batch-id="batchId" />
    </el-dialog>
    <el-dialog v-if="canViewCollection" v-model="collection" title="服务费对账与收款凭证" width="92%" destroy-on-close @closed="load">
      <CooperationFinancePage :initial-bill-id="billId" />
    </el-dialog>
    <el-dialog v-if="!rentalCommissionEnabled" v-model="batchOpen" title="租赁结算批次" width="min(760px, 92vw)" @close="clearBatch">
      <el-alert v-if="batchError" :title="batchError" type="error" :closable="false" />
      <p v-if="batchLoading" role="status">正在读取结算批次</p>
      <template v-if="batch">
        <dl class="batch-summary">
          <dt>结算单号</dt><dd>{{ batch.statementNo }}</dd>
          <dt>收款主体</dt><dd>{{ batch.partyId }}</dd>
          <dt>状态</dt><dd>{{ batchStatuses[batch.status] || '待核对' }}</dd>
          <dt>批次金额</dt><dd>{{ money(batch.totalCents) }}</dd>
          <dt>创建时间</dt><dd>{{ formatDate(batch.createdAt) }}</dd>
          <dt>预计结算日</dt><dd>{{ formatDate(batch.settlementDueAt) }}</dd>
          <dt>付款时间</dt><dd>{{ formatDate(batch.paidAt) }}</dd>
        </dl>
        <el-table :data="batch.allocations">
          <el-table-column label="关联订单"><template #default="{ row }">{{ row.orderNo || row.orderId }}</template></el-table-column>
          <el-table-column label="分润金额"><template #default="{ row }">{{ money(row.amountCents) }}</template></el-table-column>
          <el-table-column label="退款冲减"><template #default="{ row }">{{ money(row.adjustmentCents) }}</template></el-table-column>
          <el-table-column label="状态"><template #default="{ row }">{{ allocationStatuses[row.status] || '待核对' }}</template></el-table-column>
        </el-table>
      </template>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAuthStore } from '@/stores/auth'
import { cooperationServiceEnabled, rentalCommissionEnabled } from '@/config/business-features'
import { approveCommissionAllocation, createCommissionSettlementBatch } from '@/api/commission'
import { exportRentalReconciliation, getRentalReconciliationBatch, listRentalReconciliation, type RentalReconciliationBatch, type RentalReconciliationRow } from '@/api/rental-settlements'

const CommissionSettlementBatchesPage = defineAsyncComponent(() => import('./CommissionSettlementBatchesPage.vue'))
const CooperationFinancePage = defineAsyncComponent(() => import('./CooperationFinancePage.vue'))
const subjects = {
  hosting: '托管应付', promotion: '订单推广分润', store_commission: '履约门店分润', platform: '平台最终所得',
  ...(rentalCommissionEnabled ? { partner_points: '合作商分润应付', partner_floor: '底价应付', channel: '渠道剩余分润', operator: '经营方剩余分润' } : {}),
  ...(cooperationServiceEnabled ? { handover: '取还服务费', parking: '停车费' } : {}),
  excluded_basic_service: '基础服务费（对照）',
  excluded_store_service_fee: '门店服务费（对照）', excluded_cross_store_return_fee: '异地还车费（对照）', excluded_insurance_fee: '保险费（对照）',
}
const route = useRoute()
const auth = useAuthStore()
const canViewCollection = computed(() => cooperationServiceEnabled && auth.hasPermission('cooperation.finance.view'))
const canViewService = computed(() => cooperationServiceEnabled && auth.hasPermission('cooperation.partners.manage'))
const keyword = ref(String(route.query.keyword || ''))
const subject = ref('')
const page = ref(1)
const total = ref(0)
const error = ref('')
const loading = ref(false)
const exporting = ref(false)
const saving = ref(false)
const payout = ref(false)
const batchId = ref('')
const collection = ref(false)
const billId = ref('')
function openBill(id = '') {
  if (!canViewCollection.value) return
  billId.value = id
  collection.value = true
}
const rows = ref<RentalReconciliationRow[]>([])
const canPrepare = (row: RentalReconciliationRow) =>
  rentalCommissionEnabled && !row.internal && !row.settlementBatchId && ['partner_points', 'partner_floor', 'promotion', 'channel', 'store_commission', 'operator'].includes(row.subject)
    && ['pending_review', 'approved'].includes(row.status) && row.amountCents > 0

const batchOpen = ref(false)
const batchLoading = ref(false)
const batchError = ref('')
const batch = ref<RentalReconciliationBatch | null>(null)
const batchStatuses: Record<string, string> = { draft: '草稿', approved: '待付款', paid: '已付款' }
const allocationStatuses: Record<string, string> = { pending_review: '待复核', approved: '已复核', settled: '已结算', adjusted: '已调整' }
let batchRequest = 0

function money(cents: number) { return `${(cents / 100).toFixed(2)} 元` }
function formatDate(value: string | null) { return value ? new Date(value).toLocaleString('zh-CN') : '—' }
function clearBatch() {
  batchRequest++
  batch.value = null
  batchError.value = ''
  batchLoading.value = false
}
async function openBatch(id: string) {
  if (rentalCommissionEnabled) {
    showPayout(id)
    return
  }
  clearBatch()
  const request = batchRequest
  batchOpen.value = true
  batchLoading.value = true
  try {
    const detail = await getRentalReconciliationBatch(id)
    if (request === batchRequest) batch.value = detail
  } catch {
    if (request === batchRequest) batchError.value = '该批次暂不可用'
  } finally {
    if (request === batchRequest) batchLoading.value = false
  }
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const result = await listRentalReconciliation({ keyword: keyword.value, subject: subject.value, page: page.value, pageSize: 20 })
    rows.value = result.items
    total.value = result.total
  } catch (cause) { error.value = cause instanceof Error ? cause.message : '结算总表加载失败' }
  finally { loading.value = false }
}
function search() { page.value = 1; void load() }
async function download() {
  exporting.value = true
  error.value = ''
  try {
    const response = await exportRentalReconciliation(keyword.value)
    const objectUrl = URL.createObjectURL(await response.blob())
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = '结算总表.csv'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
  } catch (cause) { error.value = cause instanceof Error ? cause.message : '结算总表导出失败' }
  finally { exporting.value = false }
}
function showPayout(id = '') {
  batchId.value = id
  payout.value = true
}
async function prepare(row: RentalReconciliationRow) {
  if (!canPrepare(row)) return
  saving.value = true
  error.value = ''
  try {
    await ElMessageBox.confirm('请核对合作方、科目和退款冲减后的金额。生成结算单后须另行复核与登记。', '核对分润结算', { confirmButtonText: '生成结算单', cancelButtonText: '取消' })
    if (row.status === 'pending_review') await approveCommissionAllocation(row.id)
    const result = await createCommissionSettlementBatch({ allocationIds: [row.id] })
    ElMessage.success('结算单已生成')
    showPayout(result.id)
  } catch (cause) {
    if (cause !== 'cancel' && cause !== 'close') {
      await load()
      error.value = cause instanceof Error ? cause.message : '结算单生成失败'
    }
  } finally { saving.value = false }
}
onMounted(load)
</script>

<style scoped>
.toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 14px; }
.toolbar .el-input { width: 245px; }
.toolbar .el-select { width: 180px; }
a { color: var(--dd-teal-700); }
.export-hint { color: var(--dd-text-secondary); }
.batch-summary { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 8px 16px; }
.batch-summary dd { margin: 0; overflow-wrap: anywhere; }
.el-pagination { margin-top: 16px; }
</style>

<template>
  <section>
    <h2>结算明细与导出</h2>
    <p>导出一份结算总表，各科目分列。页面可按科目筛选，下载包含当前搜索范围内的全部科目。</p>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <div class="toolbar">
      <el-input v-model="keyword" clearable placeholder="对账单号、服务单号或订单号" @keyup.enter="search" />
      <el-select v-model="subject" clearable placeholder="全部科目" @change="search">
        <el-option v-for="(label, key) in subjects" :key="key" :value="key" :label="label" />
      </el-select>
      <el-button @click="search">查询</el-button>
      <el-button type="primary" :loading="exporting" @click="download">导出结算总表</el-button>
      <el-button @click="showPayout()">登记打款与上传凭证</el-button>
      <el-button v-if="cooperationServiceEnabled && auth.hasPermission('cooperation.finance.view')" @click="openBill()">服务费对账与收款凭证</el-button>
    </div>
    <el-table v-loading="loading" :data="rows">
      <el-table-column prop="referenceNo" label="对账单号或服务单号" min-width="170" />
      <el-table-column prop="partyName" label="合作方或车主或分享人" min-width="156" />
      <el-table-column prop="vehicleName" label="车辆" min-width="110" />
      <el-table-column prop="orderNo" label="关联订单" min-width="140" />
      <el-table-column prop="subjectLabel" label="科目" min-width="140" />
      <el-table-column label="分润基数" min-width="110"><template #default="{ row }">{{ row.basisCents == null ? '—' : (row.basisCents / 100).toFixed(2) + ' 元' }}</template></el-table-column>
      <el-table-column label="金额" min-width="100"><template #default="{ row }">{{ (row.amountCents / 100).toFixed(2) }} 元</template></el-table-column>
      <el-table-column prop="direction" label="方向" />
      <el-table-column label="进租金分润池" min-width="110"><template #default="{ row }">{{ row.inPool ? '是' : '否' }}</template></el-table-column>
      <el-table-column prop="statusLabel" label="状态" min-width="110" />
      <el-table-column label="操作" min-width="140"><template #default="{ row }">
        <el-button v-if="row.billId && cooperationServiceEnabled && auth.hasPermission('cooperation.finance.view')" type="primary" link @click="openBill(row.billId)">查看收款凭证</el-button>
        <router-link v-if="row.serviceId && cooperationServiceEnabled" :to="'/cooperation-services/orders/' + row.serviceId">打开服务单</router-link>
        <el-button v-if="row.settlementBatchId" type="primary" link @click="showPayout(row.settlementBatchId)">查看打款单</el-button>
        <el-button v-else-if="canPrepare(row)" type="primary" link :disabled="saving" @click="prepare(row)">生成打款单</el-button>
      </template></el-table-column>
    </el-table>
    <el-pagination v-model:current-page="page" :page-size="20" :total="total" layout="prev,pager,next,total" @current-change="load" />
    <el-dialog v-model="payout" title="分润打款与凭证" width="90%" destroy-on-close @closed="load">
      <CommissionSettlementBatchesPage :initial-batch-id="batchId" />
    </el-dialog>
    <el-dialog v-model="collection" title="服务费对账与收款凭证" width="92%" destroy-on-close @closed="load">
      <CooperationFinancePage :initial-bill-id="billId" />
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import { defineAsyncComponent, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAuthStore } from '@/stores/auth'
import { cooperationServiceEnabled } from '@/config/business-features'
import { approveCommissionAllocation, createCommissionSettlementBatch } from '@/api/commission'
import { exportRentalReconciliation, listRentalReconciliation, type RentalReconciliationRow } from '@/api/rental-settlements'

const CommissionSettlementBatchesPage = defineAsyncComponent(() => import('./CommissionSettlementBatchesPage.vue'))
const CooperationFinancePage = defineAsyncComponent(() => import('./CooperationFinancePage.vue'))
const subjects = {
  hosting: '托管应付', partner_points: '合作商分润应付', partner_floor: '底价应付', promotion: '订单推广分润',
  channel: '渠道剩余分润', store_commission: '履约门店分润', operator: '经营方剩余分润', platform: '平台最终所得',
  handover: '取还服务费', parking: '停车费', excluded_basic_service: '基础服务费（对照）',
  excluded_store_service_fee: '门店服务费（对照）', excluded_cross_store_return_fee: '异地还车费（对照）', excluded_insurance_fee: '保险费（对照）',
}
const route = useRoute()
const auth = useAuthStore()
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
function openBill(id = '') { billId.value = id; collection.value = true }
const rows = ref<RentalReconciliationRow[]>([])
const canPrepare = (row: RentalReconciliationRow) =>
  !row.internal && !row.settlementBatchId && ['partner_points', 'partner_floor', 'promotion', 'channel', 'store_commission', 'operator'].includes(row.subject)
    && ['pending_review', 'approved'].includes(row.status) && row.amountCents > 0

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
a { color: #055e6b; }
.el-pagination { margin-top: 16px; }
</style>

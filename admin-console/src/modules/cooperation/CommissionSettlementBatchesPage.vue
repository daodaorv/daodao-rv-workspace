<template>
  <section class="settlement-page">
    <header class="page-header"><div><h2>分润结算单</h2><p>按主体和收益身份锁定已审核分润，复核后登记结算。</p></div><el-button :loading="loading" @click="load">刷新</el-button></header>
    <el-alert title="合作方分润直接通过银行转账结算，不进入登录账号钱包。请先在线下完成银行转账，再登记银行流水和付款凭证；此操作不会发起实际转账。" :closable="false" />
    <el-form inline><el-form-item label="主体编号"><el-input v-model="query.partyId" clearable aria-label="主体编号" @keyup.enter="search" /></el-form-item><el-form-item label="身份"><el-select v-model="query.partyRole" clearable placeholder="全部身份"><el-option label="分销商" value="distributor"/><el-option label="合作门店" value="store"/><el-option label="车辆来源方" value="vehicle_source"/><el-option :label="roleLabels.vehicle_source_floor" value="vehicle_source_floor"/><el-option label="合作商" value="partner"/></el-select></el-form-item><el-form-item label="状态"><el-select v-model="query.status" clearable placeholder="全部状态"><el-option v-for="(display, status) in batchStatuses" :key="status" :label="display.label" :value="status"/></el-select></el-form-item><el-form-item label="创建日期（UTC，含首尾）"><el-date-picker v-model="query.from" type="date" value-format="YYYY-MM-DD" placeholder="开始日期"/><el-date-picker v-model="query.to" type="date" value-format="YYYY-MM-DD" placeholder="结束日期"/></el-form-item><el-button type="primary" @click="search">查询</el-button></el-form>
    <el-alert v-if="error" type="error" :title="errorTitle" :closable="false"/>
    <el-alert v-if="listError" type="error" :title="listError" :closable="false" />
    <div class="recovery-summary">
      <span>筛选结果待追偿合计</span>
      <strong v-if="!loading && pendingRecoveryTotalCents !== undefined">{{ formatCents(pendingRecoveryTotalCents) }}</strong>
      <span v-else role="status">{{ loading ? '正在加载' : '暂无可用金额' }}</span>
      <small>仅展示普通及特惠租赁银行已付分润的待追偿信息</small>
    </div>
    <el-table v-loading="loading" :data="rows" :empty-text="loading ? '正在加载结算单' : listError ? '结算单暂不可用' : '暂无结算单'" @row-click="openDetail"><el-table-column prop="statementNo" label="结算单号" min-width="240"/><el-table-column label="收益身份" width="120"><template #default="{row}">{{ roleLabels[row.partyRole] || "其他收益主体" }}</template></el-table-column><el-table-column label="金额" width="140"><template #default="{row}">¥{{ (row.totalCents/100).toFixed(2) }}</template></el-table-column><el-table-column label="待追偿金额" min-width="150" align="right"><template #default="{ row }">{{ formatCents(row.pendingRecoveryCents) }}</template></el-table-column><el-table-column label="预计结算日" width="130"><template #default="{row}">{{ row.settlementDueAt ? new Date(row.settlementDueAt).toLocaleDateString('zh-CN') : '-' }}</template></el-table-column><el-table-column label="结算账户" min-width="180"><template #default="{row}">{{ row.settlementAccount ? `${row.settlementAccount.accountName}（${row.settlementAccount.accountType}）` : '历史兼容/待补录' }}</template></el-table-column><el-table-column label="状态" width="100"><template #default="{row}"><el-tag :type="statusTagType(row.status)">{{ statusLabel(row.status) }}</el-tag></template></el-table-column><el-table-column label="分录数" width="90"><template #default="{row}">{{ row._count?.allocations ?? '-' }}</template></el-table-column><el-table-column label="操作" width="220"><template #default="{row}"><el-button v-if="row.status==='draft'" link type="primary" @click.stop="review(row)">复核</el-button><el-button v-if="row.status==='approved'" link type="primary" @click.stop="openPayment(row)">登记付款</el-button><el-button link @click.stop="openDetail(row)">明细</el-button></template></el-table-column></el-table>
    <el-pagination v-if="!listError" :current-page="page" :page-size="pageSize" :total="total" :disabled="loading" layout="prev,pager,next,total" @update:current-page="changePage" />
    <el-drawer v-model="visible" title="分润结算单明细" size="70%" :before-close="closeDetail" :close-on-click-modal="!busy" :close-on-press-escape="!busy" :show-close="!busy">
      <p v-if="detailBusy" role="status">正在加载结算单明细</p>
      <el-alert v-if="detailError" type="error" :title="detailError" :closable="false" />
      <el-alert v-if="error" type="error" :title="errorTitle" :closable="false"/>
      <template v-if="selected">
        <p><b>{{ selected.statementNo }}</b> {{ roleLabels[selected.partyRole] || '其他收益主体' }} ¥{{ (selected.totalCents/100).toFixed(2) }} · 预计结算日：{{ selected.settlementDueAt ? new Date(selected.settlementDueAt).toLocaleDateString('zh-CN') : '待计算' }}</p>
        <p>银行收款账户：{{ selected.settlementAccount ? `${selected.settlementAccount.accountName} / ${selected.settlementAccount.bankName || '待核对开户行'} / ${selected.settlementAccount.accountNumber}` : '待补录收款账户，请核对合作方银行账户后再登记' }}</p>
        <div class="batch-metadata">
          <span>状态：<el-tag :type="statusTagType(selected.status)">{{ statusLabel(selected.status) }}</el-tag></span>
          <span>批次编号：{{ selected.id }}</span>
          <span>复核时间：{{ formatDateTime(selected.reviewedAt) }}</span>
          <span>复核人：{{ selected.reviewedById || '-' }}</span>
          <span>付款时间：{{ formatDateTime(selected.paidAt) }}</span>
          <span>已登记流水：{{ selected.paymentReference || '-' }}</span>
        </div>
        <div v-if="selected.status==='approved'" class="payment-form">
          <el-input v-model="paymentReference" :disabled="busy" maxlength="120" aria-label="银行流水号" placeholder="银行流水号（3至120个字符）"/>
          <input type="file" accept="image/png,image/jpeg,image/webp" :disabled="busy" aria-label="上传付款凭证" @change="uploadProof"/>
          <span>{{ uploadingProof ? '付款凭证上传中，请稍候' : `已上传 ${proofIds.length} 张付款凭证（至少1张）` }}</span>
        </div>
        <el-table :data="selected.allocations || []"><el-table-column prop="orderNo" label="订单号"/><el-table-column label="身份"><template #default="{row}">{{ roleLabels[row.partyRole] || '其他收益主体' }}</template></el-table-column><el-table-column label="分润金额"><template #default="{row}">¥{{ (row.amountCents/100).toFixed(2) }}</template></el-table-column><el-table-column label="退款调整"><template #default="{row}">¥{{ (row.adjustmentCents/100).toFixed(2) }}</template></el-table-column><el-table-column prop="status" label="状态"/></el-table>
        <section class="recovery-detail" aria-labelledby="pending-recovery-heading">
          <h3 id="pending-recovery-heading">待追偿明细</h3>
          <p>本批次待追偿金额 <strong>{{ formatCents(selected.pendingRecoveryCents) }}</strong></p>
          <el-table v-if="selected.pendingRecoveries?.length" :data="selected.pendingRecoveries" row-key="id">
            <el-table-column label="待追偿金额" min-width="130" align="right">
              <template #default="{ row }">{{ formatCents(row.amountCents) }}</template>
            </el-table-column>
            <el-table-column label="原付款批次" min-width="150">
              <template #default>{{ selected.statementNo }}</template>
            </el-table-column>
            <el-table-column label="订单" min-width="145">
              <template #default="{ row }">{{ row.orderNo?.trim() || row.orderId }}</template>
            </el-table-column>
            <el-table-column label="主体" min-width="180">
              <template #default="{ row }">{{ roleLabels[row.partyRole] || '其他收益主体' }} · {{ row.partyId }}</template>
            </el-table-column>
            <el-table-column prop="refundNo" label="退款号" min-width="150" />
            <el-table-column label="创建时间" min-width="165">
              <template #default="{ row }">{{ new Date(row.createdAt).toLocaleString('zh-CN', { hour12: false }) }}</template>
            </el-table-column>
          </el-table>
          <p v-else>{{ selected.pendingRecoveries ? '暂无待追偿明细' : '待追偿明细暂不可用' }}</p>
        </section>
        <div v-if="selected.status === 'draft' || selected.status === 'approved'" class="drawer-actions">
          <el-button v-if="selected.status === 'draft'" type="primary" :loading="reviewBusy" :disabled="busy" @click="review(selected)">复核</el-button>
          <el-button v-else type="primary" :loading="paymentBusy" :disabled="busy || selectedSettlementMethod !== 'bank_transfer'" @click="paySelected">登记银行付款</el-button>
        </div>
      </template>
    </el-drawer>
  </section>
</template>
<script setup lang="ts">
import { computed, ref, reactive } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { listCommissionAllocations, listCommissionSettlementBatches, getCommissionSettlementBatch, reviewCommissionSettlementBatch, payCommissionSettlementBatch, uploadCommissionSettlementPaymentProof, type CommissionSettlementBatch, type CommissionSettlementMethod } from '../../api/commission'
const props = defineProps<{ initialBatchId?: string }>()
const submitBatchReview: (id: string, expectedTotalCents: number) => Promise<CommissionSettlementBatch> = reviewCommissionSettlementBatch
const submitBatchPayment: (
  id: string,
  paymentReference: string,
  paymentProofAssetIds: string[],
  expectedTotalCents: number,
  expectedReviewedAt: string,
) => Promise<CommissionSettlementBatch> = payCommissionSettlementBatch
const roleLabels:Record<string,string>={distributor:'分销商',store:'合作门店',vehicle_source:'车辆来源方',vehicle_source_floor:'供车合作商底价',partner:'合作商',supplier:'供应商',user:'用户',service_provider:'服务执行方'}
const batchStatuses = {
  draft: { label: '草稿', type: 'info' },
  approved: { label: '待付款', type: 'warning' },
  paid: { label: '已付款', type: 'success' },
  no_payment_required: { label: '无需付款', type: 'info' },
} as const
type BatchStatus = keyof typeof batchStatuses

function batchStatusDisplay(status: string) {
  return Object.hasOwn(batchStatuses, status) ? batchStatuses[status as BatchStatus] : undefined
}

function statusLabel(status: string) {
  return batchStatusDisplay(status)?.label ?? '待核对'
}

function statusTagType(status: string) {
  return batchStatusDisplay(status)?.type ?? 'info'
}
// 冻结基线的 API 类型尚未声明待追偿字段。
interface PendingRecovery {
  id: string
  allocationId: string
  orderId: string
  orderNo: string | null
  partyId: string
  partyRole: string
  refundId: string
  refundNo: string
  settlementBatchId: string
  createdAt: string
  amountCents: number
}

type BatchView = CommissionSettlementBatch & { pendingRecoveryCents?: number }
type DetailView = BatchView & { pendingRecoveries?: PendingRecovery[] }
type BatchListView = Awaited<ReturnType<typeof listCommissionSettlementBatches>> & {
  items: BatchView[]
  pendingRecoveryTotalCents?: number
}

const pageSize = 20
const page = ref(1)
const total = ref(0)
const rows = ref<BatchView[]>([])
const pendingRecoveryTotalCents = ref<number>()
const selected = ref<DetailView | null>(null)
const visible = ref(false)
const loading = ref(false)
const listError = ref('')
const detailError = ref('')
const errorState = ref({ message: '', needsRefresh: false })
const error = computed({
  get: () => errorState.value.message,
  set: (message: string) => { errorState.value = { message, needsRefresh: false } },
})
const errorTitle = computed(() => errorState.value.needsRefresh ? withRefreshGuidance(error.value) : error.value)
const query = reactive({ partyId: '', partyRole: '', status: '' as BatchStatus | '', from: '', to: '' })
let appliedQuery = { ...query }
let listRequest = 0
const paymentReference = ref('')
const proofIds = ref<string[]>([])

function formatCents(cents?: number) {
  if (cents === undefined || !Number.isSafeInteger(cents)) return '—'
  const amount = BigInt(cents)
  const absolute = amount < 0n ? -amount : amount
  return `${amount < 0n ? '-' : ''}¥${absolute / 100n}.${String(absolute % 100n).padStart(2, '0')}`
}

function formatDateTime(value?: string | null) {
  return value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '-'
}

function isPositiveTotal(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

function hasPaymentSnapshot(batch: DetailView | null): batch is DetailView & { reviewedAt: string } {
  return batch?.status === 'approved' && isPositiveTotal(batch.totalCents)
    && typeof batch.reviewedAt === 'string' && batch.reviewedAt.trim().length > 0
}

function withRefreshGuidance(message: string) {
  return message.includes('刷新后核对') ? message : `${message}，请刷新后核对`
}

function writeError(cause: unknown, action: string) {
  const message = cause instanceof Error ? cause.message : ''
  const status = cause && typeof cause === 'object' && 'status' in cause ? Number(cause.status) : undefined
  if (/[\u4e00-\u9fff]/.test(message)) return withRefreshGuidance(message)
  if (status === 409 || /^(?:request failed:\s*)?409$/i.test(message)) {
    return `${action}失败：结算单状态或资料已变化，请刷新后核对`
  }
  return `${action}失败，请刷新后核对`
}

function loadError(cause: unknown, context: string) {
  const message = cause instanceof Error ? cause.message : ''
  const status = cause && typeof cause === 'object' && 'status' in cause
    ? Number(cause.status)
    : Number(message.match(/^(?:request failed:\s*)?(400|401|403|404|503)$/i)?.[1])
  const fallback = `无法加载${context}`
  switch (status) {
    case 400: return `${fallback}：查询参数有误`
    case 401: return `${fallback}：请重新登录`
    case 403: return `${fallback}：没有访问权限`
    case 404: return `${fallback}：结算单不存在`
    case 503: return `${fallback}：分润结算功能暂不可用`
    default: return /[\u4e00-\u9fff]/.test(message) ? `${fallback}：${message}` : `${fallback}，请稍后重试`
  }
}

async function load() {
  const request = ++listRequest
  loading.value = true
  listError.value = ''
  rows.value = []
  pendingRecoveryTotalCents.value = undefined
  const { partyId, partyRole, status, from, to } = appliedQuery
  try {
    const result: BatchListView = await listCommissionSettlementBatches({
      partyId: partyId.trim() || undefined,
      partyRole: partyRole || undefined,
      ...(status ? { status } : {}),
      from: from || undefined,
      to: to || undefined,
      page: String(page.value),
      pageSize: String(pageSize),
    })
    if (request !== listRequest) return
    rows.value = result.items
    total.value = result.total
    pendingRecoveryTotalCents.value = result.pendingRecoveryTotalCents
  } catch (cause) {
    if (request !== listRequest) return
    listError.value = loadError(cause, '结算单列表')
    total.value = 0
  } finally {
    if (request === listRequest) loading.value = false
  }
}

function search() {
  appliedQuery = { ...query }
  page.value = 1
  void load()
}

function changePage(nextPage: number) {
  if (nextPage === page.value || loading.value || listError.value) return
  page.value = nextPage
  void load()
}

const paymentBusy=ref(false), uploadingProof=ref(false), reviewBusy=ref(false), detailBusy=ref(false)
const selectedSettlementMethod=ref<CommissionSettlementMethod|null>(null)
const busy=computed(()=>paymentBusy.value || uploadingProof.value || reviewBusy.value || detailBusy.value)
function closeDetail(done:()=>void){if(!busy.value)done()}
function openPayment(row: CommissionSettlementBatch) {
  if (row.status !== 'approved') return
  return openDetail(row)
}

async function openDetail(row:Pick<CommissionSettlementBatch, 'id'>){
  if(busy.value)return
  detailBusy.value = true
  detailError.value = ''
  error.value = ''
  selected.value = null
  selectedSettlementMethod.value = null
  paymentReference.value = ''
  proofIds.value = []
  visible.value = true
  try {
    const detail: DetailView = await getCommissionSettlementBatch(row.id)
    if (detail.status === 'approved') {
      // 付款登记沿用分录返回的结算方式。
      const allocations = await listCommissionAllocations({ partyId: detail.partyId, pageSize: '1' })
      selectedSettlementMethod.value = allocations.items.find(item => item.partyId === detail.partyId)?.settlementMethod || null
      if (selectedSettlementMethod.value !== 'bank_transfer') error.value = '合作方结算必须使用银行转账，请核对结算账户'
    }
    selected.value = detail
    paymentReference.value = detail.paymentReference || ''
  } catch (cause) {
    detailError.value = loadError(cause, '结算单明细')
  } finally {
    detailBusy.value = false
  }
}
async function review(row:CommissionSettlementBatch){
  if(busy.value || row.status!=='draft')return
  const { id, totalCents } = row
  if (!isPositiveTotal(totalCents)) {
    error.value = '结算单金额无效，请刷新后核对'
    return
  }
  reviewBusy.value = true
  error.value = ''
  let refreshDetail = false
  try {
    await ElMessageBox.confirm('复核后可登记结算；合作方须先完成线下银行转账，再登记流水及凭证，是否继续？', '复核分润结算单')
    await submitBatchReview(id, totalCents)
    refreshDetail = visible.value && selected.value?.id === id
    ElMessage.success('已复核')
    await load()
  } catch (cause) {
    if (cause !== 'cancel' && cause !== 'close') error.value = writeError(cause, '复核')
  } finally {
    reviewBusy.value = false
  }
  if (refreshDetail) await openDetail({ id })
}
async function uploadProof(event:Event){
  const input=event.target as HTMLInputElement
  const file=input.files?.[0]
  if (!file) return
  const batch = selected.value
  if (!hasPaymentSnapshot(batch)) {
    error.value = '结算单当前无法上传付款凭证，请刷新后核对'
    input.value = ''
    return
  }
  if (busy.value) {
    input.value = ''
    return
  }
  const { id, totalCents, reviewedAt } = batch
  uploadingProof.value=true;error.value=''
  try{
    if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw new Error('付款凭证仅支持PNG、JPEG或WebP图片')
    if(file.size>10*1024*1024)throw new Error('凭证不能超过10MB')
    if(proofIds.value.length>=10)throw new Error('最多上传10张付款凭证')
    const proof = await uploadCommissionSettlementPaymentProof(id, file)
    const current = selected.value
    if (!hasPaymentSnapshot(current) || current.id !== id || current.totalCents !== totalCents || current.reviewedAt !== reviewedAt) {
      error.value = '结算单状态或金额已变化，请刷新后核对'
      return
    }
    proofIds.value.push(proof.id)
    ElMessage.success('银行付款凭证已上传')
  }catch(e){error.value=writeError(e,'凭证上传')}
  finally{uploadingProof.value=false;input.value=''}
}
async function paySelected(){
  if (busy.value) return
  const batch = selected.value
  error.value=''
  if (!hasPaymentSnapshot(batch)) {
    error.value = '结算单当前无法登记付款，请刷新后核对'
    return
  }
  if(selectedSettlementMethod.value !== 'bank_transfer'){error.value='合作方结算必须使用银行转账';return}
  const reference=paymentReference.value.trim()
  if(reference.length<3 || reference.length>120){error.value='请填写3至120个字符的银行流水号';return}
  if(!proofIds.value.length){error.value='请至少上传1张银行付款凭证';return}
  paymentBusy.value=true
  try{await submitBatchPayment(batch.id,reference,[...proofIds.value],batch.totalCents,batch.reviewedAt);ElMessage.success('已登记付款');visible.value=false;await load()}
  catch (cause) {
    const message = cause instanceof Error ? cause.message : ''
    if (/[\u4e00-\u9fff]/.test(message)) errorState.value = { message, needsRefresh: true }
    else error.value = writeError(cause, '付款登记')
  }
  finally{paymentBusy.value=false}
}

void load()
if (props.initialBatchId) void openDetail({ id: props.initialBatchId })
</script>
<style scoped>.settlement-page{display:grid;gap:18px;padding:24px}.page-header{display:flex;justify-content:space-between;align-items:flex-start}.page-header h2,.page-header p{margin:0}.page-header p{margin-top:8px;color:var(--dd-muted)}.el-select{width:180px}.payment-form{display:flex;gap:12px;align-items:center;margin:16px 0}.drawer-actions{display:flex;justify-content:flex-end;margin-top:16px}
.recovery-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  align-items: baseline;
  padding: 12px 16px;
  border-radius: var(--dd-radius);
  background: var(--dd-teal-50);
  color: var(--dd-teal-800);
}
.recovery-summary small { color: var(--dd-text-secondary); }
.recovery-summary strong, .recovery-detail strong { font-variant-numeric: tabular-nums; }
.recovery-detail { margin-top: 24px; border-top: 1px solid var(--dd-line); }
.recovery-detail h3 { font-size: var(--dd-pc-section); }
.recovery-detail strong { color: var(--dd-teal-800); }
.batch-metadata { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
</style>



<template>
  <section class="receipt-page">
    <header>
      <h1>工单客户银行退款回单（补证）</h1>
      <p>按工单号查询客户退款。此处处理客户银行退款回单（非分润付款凭证）。</p>
    </header>

    <template v-if="canRead">
      <form class="receipt-search" @submit.prevent="search">
        <label for="refund-work-order-no">工单号</label>
        <input id="refund-work-order-no" v-model="workOrderNo" placeholder="请输入完整工单号" />
        <el-button native-type="submit" type="primary" :disabled="saving">查询</el-button>
      </form>
      <p v-if="error" role="alert" class="receipt-error">{{ error }}</p>
      <p v-if="notice" role="status" class="receipt-notice">{{ notice }}</p>
      <p v-if="loading" role="status">正在查询退款记录…</p>
      <p v-else-if="searched && !rows.length">该工单暂无客户退款记录</p>
      <p v-else-if="!searched && !error">输入工单号后查询退款记录</p>
      <div v-if="rows.length" class="receipt-results">
        <table aria-label="客户退款记录">
          <thead>
            <tr>
              <th scope="col">工单号／退款记录</th><th scope="col">客户退款总额</th>
              <th scope="col">待追偿金额</th><th scope="col">回单状态</th>
              <th scope="col">银行流水号</th><th scope="col">录入时间</th>
              <th scope="col">核验时间</th><th scope="col">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.refundId">
              <td>{{ row.workOrderNo }}<small>{{ row.refundId }}</small></td>
              <td>{{ yuan(row.refundCents) }} 元<small>{{ row.refundCents }} 分</small></td>
              <td>{{ row.receipt ? `${row.receipt.pendingRecoveryCents} 分` : '—' }}</td>
              <td><span class="receipt-status" :class="row.receipt?.status">{{ statusLabel(row) }}</span></td>
              <td>{{ row.receipt?.bankReference ?? '—' }}</td>
              <td>{{ displayTime(row.receipt?.recordedAt) }}</td>
              <td>{{ displayTime(row.receipt?.verifiedAt) }}</td>
              <td class="receipt-actions">
                <el-button v-if="row.receipt" link type="primary" @click="preview(row)">预览回单</el-button>
                <el-button v-if="canRecord && !row.receipt" link type="primary" :disabled="saving" @click="openAction('record', row)">录入回单</el-button>
                <template v-if="canVerify && row.receipt?.status === 'pending'">
                  <el-button link type="primary" :disabled="saving || !!verificationBlock(row)" @click="openAction('verify', row)">核验回单</el-button>
                  <small v-if="verificationBlock(row)" class="receipt-verification-note">{{ verificationBlock(row) }}</small>
                </template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
    <p v-else role="alert">当前账号没有工单退款回单查看权限</p>

    <el-dialog v-if="action" :model-value="true" :title="action.mode === 'record' ? '录入客户退款回单' : '确认核验客户退款回单'"
      width="min(560px, 92vw)" :close-on-click-modal="!saving" :close-on-press-escape="!saving" :show-close="!saving"
      @update:model-value="closeAction">
      <dl class="receipt-details">
        <dt>工单号</dt><dd>{{ action.row.workOrderNo }}</dd>
        <dt>工单标识</dt><dd>{{ action.row.workOrderId }}</dd>
        <dt>退款记录标识</dt><dd>{{ action.row.refundId }}</dd>
        <dt>客户退款总额</dt><dd>{{ yuan(action.row.refundCents) }} 元（{{ action.row.refundCents }} 分）</dd>
        <template v-if="action.mode === 'verify'">
          <dt>已录入银行流水号</dt><dd>{{ action.row.receipt?.bankReference }}</dd>
        </template>
      </dl>
      <form class="receipt-fields" @submit.prevent="submit">
        <label for="refund-confirm-amount">核对退款金额（元）</label>
        <input id="refund-confirm-amount" v-model="amount" inputmode="decimal" placeholder="请输入回单退款金额" :disabled="saving" />
        <label for="refund-bank-reference">{{ action.mode === 'record' ? '银行流水号' : '核对银行流水号' }}</label>
        <input id="refund-bank-reference" v-model="bankReference" placeholder="请输入回单银行流水号" :disabled="saving" />
        <template v-if="action.mode === 'record'">
          <label for="refund-receipt-file">客户银行退款回单（PNG 或 JPEG，最多 5 MiB）</label>
          <input id="refund-receipt-file" type="file" accept="image/png,image/jpeg" :disabled="saving" @change="selectFile" />
        </template>
        <p v-if="actionError || verificationFormBlock" role="alert" class="receipt-error">{{ actionError || verificationFormBlock }}</p>
        <div class="receipt-dialog-buttons">
          <el-button :disabled="saving" @click="closeAction">取消</el-button>
          <el-button native-type="submit" type="primary" :loading="saving" :disabled="saving || !!verificationFormBlock">{{ action.mode === 'record' ? '确认录入' : '确认核验' }}</el-button>
        </div>
      </form>
    </el-dialog>

    <el-dialog v-if="previewing" :model-value="true" title="客户银行退款回单（非分润付款凭证）"
      width="min(760px, 92vw)" @update:model-value="clearPreview">
      <p v-if="previewError" role="alert" class="receipt-error">{{ previewError }}</p>
      <img v-else-if="previewUrl" :src="previewUrl" alt="客户银行退款回单" class="receipt-image" @error="previewImageError" />
      <p v-else role="status">正在读取回单图片…</p>
      <template #footer><el-button @click="clearPreview">关闭预览</el-button></template>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import {
  getServiceRefundReceiptBlob,
  listServiceRefundReceipts,
  recordServiceRefundReceipt,
  verifyServiceRefundReceipt,
  type ServiceRefundRow
} from '@/api/service-refund-receipts'

const auth = useAuthStore()
const canRecord = computed(() => auth.hasPermission('finance.service_refunds.record'))
const canVerify = computed(() => auth.hasPermission('finance.service_refunds.verify'))
const canRead = computed(() => canRecord.value || canVerify.value)
const workOrderNo = ref('')
const rows = ref<ServiceRefundRow[]>([])
const loading = ref(false)
const searched = ref(false)
const error = ref('')
const notice = ref('')
let searchRequest = 0

const action = ref<{ mode: 'record' | 'verify'; row: ServiceRefundRow } | null>(null)
const amount = ref('')
const bankReference = ref('')
const file = ref<File | null>(null)
const saving = ref(false)
const actionError = ref('')
const verificationFormBlock = computed(() => action.value?.mode === 'verify' ? verificationBlock(action.value.row) : '')

const previewing = ref(false)
const previewUrl = ref('')
const previewError = ref('')
let previewRequest = 0
let active = true

function yuan(cents: number) {
  if (!Number.isSafeInteger(cents) || cents < 0) return '—'
  const digits = String(cents).padStart(3, '0')
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`
}

function displayTime(value?: string | null) {
  if (!value) return '—'
  const time = new Date(value)
  return Number.isNaN(time.getTime()) ? '—' : time.toLocaleString('zh-CN', { hour12: false })
}

function statusLabel(row: ServiceRefundRow) {
  if (!row.receipt) return '未录入'
  return row.receipt.status === 'verified' ? '已核验' : '待核验'
}

function failure(reason: unknown, fallback: string) {
  const details = reason && typeof reason === 'object' ? reason as { status?: unknown; message?: unknown } : {}
  const message = typeof details.message === 'string' ? details.message.trim() : ''
  const status = Number(details.status ?? /^request failed:\s*(\d{3})$/i.exec(message)?.[1])
  const explanations: Record<number, string> = {
    400: '提交的信息、退款金额或回单文件不匹配',
    403: '当前账号权限不足或未在总部工作范围',
    404: '工单、退款记录或回单不存在',
    409: '回单凭据冲突或退款状态已变更'
  }
  const description = /\p{Script=Han}/u.test(message) ? message : explanations[status] || fallback
  return /刷新|核对最新状态/.test(description) ? description : `${description.replace(/[。！；]$/, '')}。请刷新核对最新状态。`
}

async function search() {
  if (!canRead.value || saving.value) return
  const request = ++searchRequest
  const query = workOrderNo.value.trim()
  clearPreview()
  closeAction()
  rows.value = []
  error.value = ''
  notice.value = ''
  searched.value = false
  loading.value = Boolean(query)
  if (!query) {
    error.value = '请输入工单号'
    return
  }
  try {
    const result = await listServiceRefundReceipts(query)
    if (request !== searchRequest || !canRead.value) return
    rows.value = result
    searched.value = true
  } catch (reason) {
    if (request === searchRequest) error.value = failure(reason, '查询客户退款记录失败')
  } finally {
    if (request === searchRequest) loading.value = false
  }
}

function releasePreviewUrl() {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  previewUrl.value = ''
}

function clearPreview() {
  previewRequest++
  releasePreviewUrl()
  previewing.value = false
  previewError.value = ''
}

function previewImageError() {
  releasePreviewUrl()
  previewError.value = failure(null, '回单图片无法显示')
}

async function preview(row: ServiceRefundRow) {
  if (!canRead.value || !row.receipt) return
  clearPreview()
  const request = previewRequest
  previewing.value = true
  try {
    const blob = await getServiceRefundReceiptBlob(row.receipt.id)
    if (request === previewRequest && canRead.value) previewUrl.value = URL.createObjectURL(blob)
  } catch (reason) {
    if (request === previewRequest) previewError.value = failure(reason, '回单图片读取失败')
  }
}

function openAction(mode: 'record' | 'verify', row: ServiceRefundRow) {
  if (saving.value) return
  const blocked = actionBlock(mode, row)
  if (blocked) {
    error.value = blocked
    return
  }
  clearPreview()
  actionError.value = ''
  notice.value = ''
  amount.value = ''
  bankReference.value = ''
  file.value = null
  action.value = { mode, row }
}

function closeAction() {
  if (saving.value) return
  action.value = null
  file.value = null
}

function verificationBlock(row: ServiceRefundRow) {
  if (!canVerify.value) return '当前账号没有核验权限，请刷新核对最新状态。'
  if (row.receipt?.status !== 'pending') return '回单已不处于待核验状态，请刷新核对最新状态。'
  if (row.receipt.recordedByMe === true) return '不能核验本人录入的回单，请由另一名有核验权限的财务人员核验'
  if (row.receipt.recordedByMe !== false) return '缺少录入人身份判定，暂不可核验，请刷新核对'
  return ''
}

function actionBlock(mode: 'record' | 'verify', row: ServiceRefundRow) {
  if (mode === 'verify') return verificationBlock(row)
  return canRecord.value && row.receipt === null ? '' : '当前回单不可录入，请刷新核对最新状态。'
}

function fileError(selected: File | null) {
  if (!selected) return '请选择客户银行退款回单图片'
  if (!['image/png', 'image/jpeg'].includes(selected.type)) return '请选择 PNG 或 JPEG 格式的图片'
  if (!selected.size || selected.size > 5 * 1024 * 1024) return '回单图片不能为空或超过 5 MiB'
  return ''
}

function selectFile(event: Event) {
  const input = event.target as HTMLInputElement
  const selected = input.files?.length === 1 ? input.files[0] : null
  actionError.value = fileError(selected)
  file.value = actionError.value ? null : selected
  if (actionError.value) input.value = ''
}

function amountMatches(value: string, cents: number) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim())
  return Boolean(match && BigInt(`${match[1]}${(match[2] ?? '').padEnd(2, '0')}`) === BigInt(cents))
}

async function submit() {
  if (saving.value || !action.value) return
  const { mode, row } = action.value
  actionError.value = actionBlock(mode, row)
  if (actionError.value) return
  const { workOrderId, refundId, refundCents, receipt } = row
  const reference = bankReference.value.trim()
  const referenceLength = Array.from(reference).length
  if (!workOrderId.trim() || !refundId.trim() || !Number.isSafeInteger(refundCents) || refundCents <= 0 || !amountMatches(amount.value, refundCents)) {
    actionError.value = '退款金额或记录标识与当前退款数据不匹配，请核对工单、退款记录和金额。'
    return
  }
  if (!referenceLength || referenceLength > 120) {
    actionError.value = '银行流水号须为 1 至 120 字符'
    return
  }
  if (mode === 'verify' && reference !== receipt?.bankReference) {
    actionError.value = '银行流水号与已录入回单不匹配，请核对后再确认。'
    return
  }
  const selected = file.value
  if (mode === 'record') {
    actionError.value = fileError(selected)
    if (actionError.value) return
  }
  const fields = { refundId, refundCents, bankReference: reference }
  saving.value = true
  try {
    const updated = mode === 'record'
      ? await recordServiceRefundReceipt(workOrderId, { ...fields, file: selected! })
      : await verifyServiceRefundReceipt(receipt!.id, { ...fields, workOrderId })
    if (!active || !canRead.value) return
    row.receipt = updated
    action.value = null
    file.value = null
    notice.value = mode === 'record' ? '回单已录入，待另一名有核验权限的财务人员核验。' : '回单已核验'
  } catch (reason) {
    if (active) actionError.value = failure(reason, mode === 'record' ? '回单录入失败' : '回单核验失败')
  } finally {
    saving.value = false
  }
}

watch(canRead, (allowed) => {
  if (allowed) return
  searchRequest++
  loading.value = false
  searched.value = false
  rows.value = []
  action.value = null
  file.value = null
  clearPreview()
})

onBeforeUnmount(() => {
  active = false
  searchRequest++
  clearPreview()
})
</script>

<style scoped>
.receipt-page { display: grid; gap: 16px; color: var(--dd-ink); }
.receipt-page h1 { margin: 0; font-size: var(--dd-pc-title); }
.receipt-page p { margin: 0; }
.receipt-page header p { margin-top: 8px; color: var(--dd-text-secondary); }
.receipt-search { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; }
.receipt-page input { padding: 8px 12px; border: 1px solid var(--dd-line); border-radius: var(--dd-radius-sm); font: inherit; }
.receipt-page input:focus-visible { outline: 2px solid var(--dd-link); outline-offset: 2px; }
.receipt-results { overflow-x: auto; background: var(--dd-surface); border: 1px solid var(--dd-line); border-radius: var(--dd-radius); }
.receipt-results table { border-collapse: collapse; width: 100%; text-align: left; }
.receipt-results th, .receipt-results td { padding: 12px; border-bottom: 1px solid var(--dd-line-soft); overflow-wrap: anywhere; }
.receipt-results th { background: var(--dd-orange-50); white-space: nowrap; }
.receipt-results small { display: block; margin-top: 4px; color: var(--dd-text-secondary); }
.receipt-actions { white-space: nowrap; }
.receipt-actions .receipt-verification-note { max-width: 18em; white-space: normal; }
.receipt-status { display: inline-block; padding: 2px 8px; border-radius: var(--dd-radius-sm); white-space: nowrap; background: var(--dd-line-soft); }
.receipt-status.pending { color: var(--dd-warning); background: var(--dd-warning-soft); }
.receipt-status.verified { color: var(--dd-success); background: var(--dd-success-soft); }
.receipt-details { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 8px 16px; margin: 0 0 20px; }
.receipt-details dd { margin: 0; overflow-wrap: anywhere; }
.receipt-fields { display: grid; gap: 8px; }
.receipt-dialog-buttons { display: flex; justify-content: flex-end; margin-top: 12px; }
.receipt-image { display: block; max-width: 100%; max-height: 65vh; margin: auto; object-fit: contain; }
.receipt-error { color: var(--dd-danger); }
.receipt-notice { color: var(--dd-success); }
</style>

<template>
  <section class="review" aria-label="企业对公凭证审核">
    <h3>企业对公凭证审核</h3>
    <p v-if="!actions">企业对公凭证审核暂不可用</p>
    <template v-else>
      <label>审核状态
        <select v-model="reviewStatus" :disabled="busy" @change="load(1)">
          <option v-for="option in reviewOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
      </label>
      <button type="button" :disabled="busy" @click="load(page)">刷新</button>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-if="!busy && !error && !rows.length">暂无凭证记录</p>
      <article v-for="row in rows" :key="row.id" class="record">
        <strong>{{ row.masterOrderNo }}</strong>
        <p>锁定应付 {{ money(row.amount) }} · {{ reviewOptions.find(option => option.value === row.reviewStatus)?.label || '状态待核查' }}</p>
        <p v-if="row.remark">客户备注：{{ row.remark }}</p>
        <p v-if="row.reviewRemark">审核备注：{{ row.reviewRemark }}</p>
        <p v-if="row.createdAt">提交时间：{{ formatDateTime(row.createdAt) }}</p>
        <p v-if="row.reviewedAt">审核时间：{{ formatDateTime(row.reviewedAt) }}</p>
        <button v-for="(assetId, index) in row.assetIds" :key="assetId" type="button" :disabled="busy" @click="openImage(row.id, assetId)">查看凭证 {{ index + 1 }}</button>
        <div v-if="row.reviewStatus === 'pending'" class="fields">
          <label>银行实收（元）<input v-model="received[row.id]" inputmode="decimal" :disabled="busy" /></label>
          <label>审核备注<input v-model="remarks[row.id]" maxlength="200" :disabled="busy" /></label>
          <p v-if="received[row.id] && !canApprove(row, received[row.id])" role="status">银行实收须与锁定应付完全一致</p>
          <button type="button" :disabled="busy || !remarks[row.id]?.trim() || !canApprove(row, received[row.id] || '')" @click="review(row, 'approve')">审核通过</button>
          <button type="button" :disabled="busy || !remarks[row.id]?.trim()" @click="review(row, 'reject')">驳回凭证</button>
        </div>
      </article>
      <div v-if="total > pageSize || page > 1" class="fields">
        <button type="button" :disabled="busy || page <= 1" @click="load(page - 1)">上一页</button>
        <span>第 {{ page }} 页 · 共 {{ total }} 条</span>
        <button type="button" :disabled="busy || page * pageSize >= total" @click="load(page + 1)">下一页</button>
      </div>
      <div v-if="imageUrl">
        <button type="button" @click="closeImage">关闭凭证</button>
        <img :src="imageUrl" alt="企业对公转账凭证" />
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import { formatDateTime } from '@/modules/orders/order-utils'
import { enterpriseProofReviewOptions as reviewOptions, canApproveEnterpriseProof as canApprove, proofReviewError, receivedAmountCents, type EnterpriseProofReviewActions, type EnterpriseProofReviewPayload, type EnterpriseProofReviewRow, type EnterpriseProofReviewStatus } from '../../../../../shared/ui/enterprise-proof-review'

const props = defineProps<{ actions?: EnterpriseProofReviewActions<Blob> }>()
const rows = ref<EnterpriseProofReviewRow[]>([])
const page = ref(1), pageSize = ref(20), total = ref(0)
const reviewStatus = ref<EnterpriseProofReviewStatus>('pending')
const error = ref(''), imageUrl = ref('')
const busy = ref(false)
const received = ref<Record<string, string>>({})
const remarks = ref<Record<string, string>>({})
let active = true
const money = (cents: number) => Number.isSafeInteger(cents) ? `¥${(cents / 100).toFixed(2)}` : '待核查'

async function run(operation: () => Promise<void>) {
  if (busy.value || !props.actions) return
  busy.value = true
  error.value = ''
  try { await operation() }
  catch (cause) { if (active) error.value = proofReviewError(cause) }
  finally { if (active) busy.value = false }
}

async function read(nextPage: number) {
  closeImage()
  rows.value = []
  const result = await props.actions?.list({ reviewStatus: reviewStatus.value, page: nextPage, pageSize: pageSize.value })
  if (!active || !result) return
  rows.value = result.items
  page.value = result.page
  total.value = result.total
  pageSize.value = result.pageSize
  received.value = {}
  remarks.value = {}
}

const load = (nextPage: number) => run(() => read(nextPage))
function closeImage() {
  if (imageUrl.value) URL.revokeObjectURL(imageUrl.value)
  imageUrl.value = ''
}
function openImage(id: string, assetId: string) {
  return run(async () => {
    const image = await props.actions?.image(id, assetId)
    if (!active || !image) return
    closeImage()
    imageUrl.value = URL.createObjectURL(image)
  })
}

function review(row: EnterpriseProofReviewRow, action: EnterpriseProofReviewPayload['action']) {
  return run(async () => {
    if (!rows.value.includes(row) || row.reviewStatus !== 'pending') return
    const remark = remarks.value[row.id]?.trim() || ''
    const receivedAmount = receivedAmountCents(received.value[row.id] || '')
    if (action === 'approve' && (receivedAmount === null || receivedAmount !== row.amount)) return
    if (!remark) return
    const message = action === 'approve' ? `确认银行已到账 ${money(row.amount)}？` : '确认驳回该凭证？'
    try { await ElMessageBox.confirm(message, row.masterOrderNo, { confirmButtonText: '确认', cancelButtonText: '取消' }) }
    catch { return }
    if (!active) return
    const payload: EnterpriseProofReviewPayload = action === 'approve'
      ? { action, remark, receivedAmount: row.amount }
      : { action, remark }
    await props.actions?.review(row.id, payload)
    rows.value = []
    closeImage()
    await read(1)
  })
}

onMounted(() => { void load(1) })
onBeforeUnmount(() => { active = false; closeImage() })
</script>

<style scoped>
.review, .record { padding: 16px; border: 1px solid var(--dd-line); border-radius: var(--dd-radius); background: var(--dd-surface); }
.record, .fields { margin-top: 12px; }
.fields { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.fields label { display: grid; gap: 4px; }
.review h3 { color: var(--dd-nav); }
.review button, .review select { margin-inline-end: 8px; }
.review img { display: block; max-width: 100%; max-height: 65vh; object-fit: contain; }
</style>

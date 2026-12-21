<template>
  <view class="card">
    <view class="section-title">企业对公凭证审核</view>
    <view v-if="!actions">企业对公凭证审核暂不可用</view>
    <template v-else>
      <picker :range="reviewOptions" range-key="label" :value="filter" :disabled="busy" @change="filter = Number($event.detail.value); load(1)">
        <view>审核状态：{{ reviewOptions[filter].label }}</view>
      </picker>
      <button class="action" :disabled="busy" @tap="load(page)">刷新</button>
      <view v-if="error" class="error" role="alert">{{ error }}</view>
      <view v-if="!busy && !error && !rows.length">暂无凭证记录</view>
      <view v-for="row in rows" :key="row.id" class="record">
        <view class="section-title">{{ row.masterOrderNo }}</view>
        <view>锁定应付 {{ money(row.amount) }} · {{ reviewOptions.find(option => option.value === row.reviewStatus)?.label || '状态待核查' }}</view>
        <view v-if="row.remark">客户备注：{{ row.remark }}</view>
        <view v-if="row.reviewRemark">审核备注：{{ row.reviewRemark }}</view>
        <view v-if="row.createdAt">提交时间：{{ dateLabel(row.createdAt) }}</view>
        <view v-if="row.reviewedAt">审核时间：{{ dateLabel(row.reviewedAt) }}</view>
        <button v-for="(assetId, index) in row.assetIds" :key="assetId" class="action" :disabled="busy" @tap="preview(row.id, assetId)">查看凭证 {{ index + 1 }}</button>
        <template v-if="row.reviewStatus === 'pending'">
          <input v-model="received[row.id]" type="digit" placeholder="银行实收（元）" :disabled="busy" />
          <input v-model="remarks[row.id]" maxlength="200" placeholder="审核备注（必填）" :disabled="busy" />
          <view v-if="received[row.id] && !canApprove(row, received[row.id])">银行实收须与锁定应付完全一致</view>
          <view class="fields">
            <button class="action action-primary" :disabled="busy || !remarks[row.id]?.trim() || !canApprove(row, received[row.id] || '')" @tap="review(row, 'approve')">审核通过</button>
            <button class="action" :disabled="busy || !remarks[row.id]?.trim()" @tap="review(row, 'reject')">驳回凭证</button>
          </view>
        </template>
      </view>
      <view v-if="total > pageSize || page > 1" class="fields">
        <button class="action" :disabled="busy || page <= 1" @tap="load(page - 1)">上一页</button>
        <text>第 {{ page }} 页 · 共 {{ total }} 条</text>
        <button class="action" :disabled="busy || page * pageSize >= total" @tap="load(page + 1)">下一页</button>
      </view>
    </template>
  </view>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { getSessionAccountId } from '../../utils/api.js'
import { enterpriseProofReviewOptions as reviewOptions, canApproveEnterpriseProof as canApprove, proofReviewError, receivedAmountCents, type EnterpriseProofReviewActions, type EnterpriseProofReviewPayload, type EnterpriseProofReviewRow } from '../../../shared/ui/enterprise-proof-review.ts'

const props = defineProps<{ actions?: EnterpriseProofReviewActions<string> }>()
const rows = ref<EnterpriseProofReviewRow[]>([])
const page = ref(1), pageSize = ref(20), total = ref(0), filter = ref(0)
const error = ref(''), busy = ref(false)
const received = ref<Record<string, string>>({})
const remarks = ref<Record<string, string>>({})
const actor = getSessionAccountId()
let mounted = true
const active = () => mounted && actor === getSessionAccountId()
const money = (cents: number) => Number.isSafeInteger(cents) ? `¥${(cents / 100).toFixed(2)}` : '待核查'
const dateLabel = (value: string) => new Date(value).toLocaleString()

async function run(operation: () => Promise<void>) {
  if (!active() || busy.value || !props.actions) return
  busy.value = true
  error.value = ''
  try { await operation() }
  catch (cause) { if (active()) error.value = proofReviewError(cause) }
  finally { if (active()) busy.value = false }
}

async function read(nextPage: number) {
  const result = await props.actions?.list({ reviewStatus: reviewOptions[filter.value].value, page: nextPage, pageSize: pageSize.value })
  if (!active() || !result) return
  rows.value = result.items
  page.value = result.page
  total.value = result.total
  pageSize.value = result.pageSize
  received.value = {}
  remarks.value = {}
}

const load = (nextPage: number) => run(() => read(nextPage))
function preview(id: string, assetId: string) {
  return run(async () => {
    const file = await props.actions?.image(id, assetId)
    if (active() && file) uni.previewImage({ urls: [file] })
  })
}

function review(row: EnterpriseProofReviewRow, action: EnterpriseProofReviewPayload['action']) {
  return run(async () => {
    if (!rows.value.includes(row) || row.reviewStatus !== 'pending') return
    const remark = remarks.value[row.id]?.trim() || ''
    const receivedAmount = receivedAmountCents(received.value[row.id] || '')
    if (action === 'approve' && (receivedAmount === null || receivedAmount !== row.amount)) return
    if (!remark) return
    const confirmed = await new Promise<boolean>(resolve => uni.showModal({
      title: action === 'approve' ? '确认审核通过' : '确认驳回凭证',
      content: action === 'approve' ? `${row.masterOrderNo} · 银行到账 ${money(row.amount)}` : row.masterOrderNo,
      success: result => resolve(result.confirm),
      fail: () => resolve(false)
    }))
    if (!confirmed || !active()) return
    const payload: EnterpriseProofReviewPayload = action === 'approve'
      ? { action, remark, receivedAmount: row.amount }
      : { action, remark }
    await props.actions?.review(row.id, payload)
    if (!active()) return
    rows.value = []
    await read(1)
  })
}

onMounted(() => { void load(1) })
onBeforeUnmount(() => { mounted = false })
</script>

<style scoped>
.record { margin-top: 16rpx; padding: 16rpx 0; border-top: 1rpx solid var(--dd-line); }
.fields { display: flex; flex-wrap: wrap; align-items: center; gap: 12rpx; }
</style>

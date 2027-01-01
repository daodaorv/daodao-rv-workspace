<template>
  <view class="proof-flow">
    <view class="title">对公转账凭证</view>
    <view v-for="proof in proofs" :key="proof.id" class="status">
      <text>{{ proofReviewStatusLabel(proof.reviewStatus) }}</text>
      <view v-if="proof.remark">提交备注：{{ proof.remark }}</view>
      <view v-if="proof.reviewRemark">审核意见：{{ proof.reviewRemark }}</view>
    </view>
    <template v-if="canSubmit && uploadProof && submitProof">
      <view v-if="assetIds.length" role="status">图片已上传，尚未提交审核</view>
      <view>已上传 {{ assetIds.length }} 张，可提交 1 至 9 张图片</view>
      <view v-for="(id, index) in assetIds" :key="id">
        图片 {{ index + 1 }}
        <button :disabled="submitting" @tap="assetIds.splice(index, 1)">移除</button>
      </view>
      <EnterpriseTransferProofPicker v-if="assetIds.length < 9 && !submitting" :key="pickerVersion" :order-id="orderId" :upload-enterprise-transfer-proof="uploadProof" @asset="addAsset" />
      <textarea v-model="remark" maxlength="200" placeholder="转账备注（选填）" :disabled="submitting" />
      <button class="action" :disabled="!assetIds.length || submitting" :loading="submitting" @tap="submit">提交审核</button>
    </template>
    <view v-else-if="!uploadProof || !submitProof">凭证上传与送审暂不可用</view>
    <view v-if="error" class="error" role="alert">{{ error }}</view>
  </view>
</template>

<script setup lang="ts">
import { onUnmounted, ref } from 'vue'
import EnterpriseTransferProofPicker from './EnterpriseTransferProofPicker.vue'
import { proofReviewStatusLabel } from '../../../../shared/ui/enterprise-proof-review'

const props = defineProps<{
  orderId: string
  actualAmount: number
  canSubmit: boolean
  proofs: { id: string; reviewStatus: string; remark?: string | null; reviewRemark?: string | null }[]
  uploadProof?: (id: string, filePath: string) => Promise<string>
  submitProof?: (id: string, assetIds: string[], confirmedAmount: number, remark?: string) => Promise<unknown>
}>()
const emit = defineEmits<{ refresh: [id: string, quoteChanged: boolean] }>()
const assetIds = ref<string[]>([])
const remark = ref('')
const error = ref('')
const submitting = ref(false)
const pickerVersion = ref(0)
let active = true
onUnmounted(() => { active = false })

function addAsset(id: string | null) {
  if (!id || submitting.value || assetIds.value.length >= 9 || assetIds.value.includes(id)) return
  assetIds.value.push(id)
  pickerVersion.value++
}

async function submit() {
  if (!props.canSubmit || !props.uploadProof || !props.submitProof || !assetIds.value.length || submitting.value) return
  error.value = ''
  const { orderId, actualAmount: confirmedAmount, submitProof } = props
  if (!Number.isSafeInteger(confirmedAmount) || confirmedAmount <= 0) {
    error.value = '订单金额异常，请刷新后重新确认金额'
    return
  }
  submitting.value = true
  try {
    const confirmed = await new Promise<boolean>(resolve => uni.showModal({
      title: '确认提交审核',
      content: `请核对本单应付金额 ¥${(confirmedAmount / 100).toFixed(2)}`,
      success: result => resolve(result.confirm),
      fail: () => resolve(false)
    }))
    if (!confirmed || !active || !props.canSubmit || props.orderId !== orderId) return
    const note = remark.value.trim()
    await submitProof(orderId, [...assetIds.value], confirmedAmount, note || undefined)
    if (!active) return
    pickerVersion.value++
    assetIds.value = []
    remark.value = ''
    emit('refresh', orderId, false)
  } catch (cause) {
    if (!active) return
    const failure = cause as { statusCode?: number; raw?: { errorCode?: string } } | null
    const code = failure?.statusCode
    if (code === 409 && failure?.raw?.errorCode === 'ENTERPRISE_QUOTE_CHANGED') {
      error.value = '报价已变更，请刷新后重新确认金额'
      emit('refresh', orderId, true)
      return
    }
    const messages: Partial<Record<number, string>> = {
      400: '凭证资料有误，请核对后重试',
      403: '您无权提交该企业订单的凭证',
      404: '订单或凭证不存在',
      409: '订单状态已变化，请刷新后核对',
      503: '凭证送审服务暂不可用，请稍后重试'
    }
    error.value = (code && messages[code]) || '提交审核失败，请重试'
    if (code === 409) emit('refresh', orderId, false)
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.proof-flow { display: grid; gap: 16rpx; }
.title { color: var(--dd-nav); font-weight: 700; }
.status { padding: 12rpx 0; border-bottom: 1rpx solid var(--dd-line-soft); }
.proof-flow textarea { width: 100%; min-height: 96rpx; }
.action { color: var(--dd-ink); background: var(--dd-action-primary); }
.error { color: var(--dd-danger); }
.action:not([disabled]):hover,
.action:not([disabled]):active,
.action.button-hover:not([disabled]) {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}
</style>

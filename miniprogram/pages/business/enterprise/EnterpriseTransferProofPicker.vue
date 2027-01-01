<template>
  <view class="proof">
    <view class="title">对公转账凭证</view>
    <text>请选择一张 JPG、PNG 或 WebP 图片，最大 10 MiB。</text>
    <view class="actions">
      <button class="action" :disabled="busy" @tap="choose">{{ selection ? '更换图片' : '选择图片' }}</button>
      <button v-if="selection && !uploaded" class="action primary" :disabled="busy" :loading="uploading" @tap="upload">上传图片</button>
    </view>
    <view v-if="selection">已选图片 · {{ sizeLabel }}</view>
    <view v-if="uploaded" role="status">图片已上传，尚未提交审核</view>
    <view v-if="error" class="error" role="alert">{{ error }}</view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'

const maxBytes = 10 * 1024 * 1024
const props = defineProps<{
  orderId: string
  uploadEnterpriseTransferProof: (id: string, filePath: string) => Promise<string>
}>()
const emit = defineEmits<{ asset: [assetId: string | null] }>()
const selection = ref<{ path: string; size: number } | null>(null)
const choosing = ref(false)
const uploading = ref(false)
const uploaded = ref(false)
const error = ref('')
const busy = computed(() => choosing.value || uploading.value)
const sizeLabel = computed(() => {
  const bytes = selection.value?.size ?? 0
  return bytes < 1024 ? `${bytes} 字节` : `${(bytes / (1024 * 1024)).toFixed(2)} MiB`
})

function choose() {
  if (busy.value) return
  error.value = ''
  choosing.value = true
  uni.chooseImage({
    count: 1,
    sizeType: ['original'],
    success(result) {
      const file = result.tempFiles[0]
      selection.value = null
      uploaded.value = false
      emit('asset', null)
      const name = file && 'name' in file && typeof file.name === 'string' ? file.name : file?.path
      if (!file?.path || !name || !/\.(jpe?g|png|webp)(?:[?#].*)?$/i.test(name)) {
        error.value = '图片格式不支持，请选择 JPG、PNG 或 WebP'
        return
      }
      if (!Number.isSafeInteger(file.size) || file.size <= 0) {
        error.value = '无法读取图片大小，请重新选择'
        return
      }
      if (file.size > maxBytes) {
        error.value = '图片超过 10 MiB，请重新选择'
        return
      }
      selection.value = { path: file.path, size: file.size }
    },
    fail(cause) {
      if (!cause.errMsg.includes('cancel')) error.value = '选图失败，请重试'
    },
    complete() { choosing.value = false }
  })
}

async function upload() {
  if (!selection.value || busy.value || uploaded.value) return
  if (!props.orderId) {
    error.value = '缺少企业订单编号'
    return
  }
  const id = props.orderId
  uploading.value = true
  error.value = ''
  try {
    const assetId = await props.uploadEnterpriseTransferProof(id, selection.value.path)
    if (props.orderId !== id) return
    if (!assetId.trim()) throw new Error('上传响应缺少图片编号')
    uploaded.value = true
    emit('asset', assetId)
  } catch (cause) {
    if (props.orderId !== id) return
    const status = (cause as { statusCode?: number } | null)?.statusCode
    const messages: Partial<Record<number, string>> = {
      403: '您无权为该企业订单上传凭证',
      404: '企业订单或凭证上传入口不可用',
      409: '订单状态已变化，请刷新订单后重试',
      503: '图片上传服务暂不可用，请稍后重试'
    }
    const detail = cause instanceof Error && /[\u3400-\u9fff]/.test(cause.message) ? cause.message : ''
    error.value = (status && messages[status]) || detail || '图片上传失败，请重试'
  } finally {
    uploading.value = false
  }
}
</script>

<style scoped>
.proof { display: grid; gap: 16rpx; padding: 24rpx; border: 1rpx solid var(--dd-line); border-radius: var(--dd-radius-lg); background: var(--dd-surface); color: var(--dd-ink); }
.title { font-weight: 700; color: var(--dd-nav); }
.actions { display: flex; flex-wrap: wrap; gap: 16rpx; }
.action { min-height: 80rpx; margin: 0; background: var(--dd-surface); color: var(--dd-nav); font-size: var(--dd-mini-body); }
.primary { background: var(--dd-action-primary); color: var(--dd-ink); }
.error { color: var(--dd-danger); }
.primary:not([disabled]):hover,
.primary:not([disabled]):active,
.primary.button-hover:not([disabled]) {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}
</style>

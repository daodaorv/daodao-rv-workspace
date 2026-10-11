<template>
  <div class="private-proof-image" :aria-busy="loading">
    <img v-if="previewUrl" :src="previewUrl" :alt="alt" class="private-proof-image__img" />
    <span v-else-if="loading" class="private-proof-image__status">正在加载凭证…</span>
    <span v-else class="private-proof-image__status private-proof-image__error">{{ errorMessage || '凭证暂不可用' }}</span>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { requestBlob } from '@/api/http'

const props = withDefaults(defineProps<{ assetId: string; alt?: string }>(), { alt: '转账凭证' })
const previewUrl = ref('')
const errorMessage = ref('')
const loading = ref(false)
let requestSerial = 0

function clearPreview() {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  previewUrl.value = ''
}

async function loadPreview(assetId: string) {
  const serial = ++requestSerial
  clearPreview()
  errorMessage.value = ''
  if (!assetId.trim()) {
    errorMessage.value = '凭证标识缺失'
    return
  }
  loading.value = true
  try {
    const blob = await requestBlob(`/v1/payments/transfer-proof-assets/${encodeURIComponent(assetId)}/content`)
    if (serial !== requestSerial) return
    previewUrl.value = URL.createObjectURL(blob)
  } catch (error) {
    if (serial !== requestSerial) return
    errorMessage.value = error instanceof Error && error.message ? error.message : '凭证加载失败，请稍后重试'
  } finally {
    if (serial === requestSerial) loading.value = false
  }
}

watch(() => props.assetId, loadPreview, { immediate: true })
onBeforeUnmount(() => {
  requestSerial += 1
  clearPreview()
})
</script>

<style scoped>
.private-proof-image { min-height: 120px; display: flex; align-items: center; justify-content: center; background: var(--el-fill-color-light); border-radius: 6px; overflow: hidden; }
.private-proof-image__img { display: block; width: 100%; max-height: 240px; object-fit: contain; }
.private-proof-image__status { padding: 16px; color: var(--el-text-color-secondary); font-size: 13px; }
.private-proof-image__error { color: var(--el-color-danger); }
</style>

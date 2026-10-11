<template>
  <div class="private-asset-image" :class="{ 'private-asset-image--compact': compact }" :aria-busy="loading">
    <el-image
      v-if="previewUrl"
      :src="previewUrl"
      :alt="alt"
      :preview-src-list="[previewUrl]"
      fit="cover"
      preview-teleported
      class="private-asset-image__image"
    />
    <span v-else-if="loading" class="private-asset-image__status">正在加载媒体…</span>
    <span v-else class="private-asset-image__status private-asset-image__error">{{ errorMessage || '媒体暂不可用' }}</span>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { ElImage } from 'element-plus'
import { requestBlob } from '@/api/http'

const props = withDefaults(defineProps<{
  assetId: string
  alt?: string
  compact?: boolean
}>(), {
  alt: '私有媒体资产',
  compact: false
})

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
  const normalizedAssetId = assetId.trim()
  if (!normalizedAssetId) {
    errorMessage.value = '媒体资产编号缺失'
    return
  }

  loading.value = true
  try {
    const blob = await requestBlob(`/v1/media-assets/${encodeURIComponent(normalizedAssetId)}/content`)
    if (serial !== requestSerial) return
    previewUrl.value = URL.createObjectURL(blob)
  } catch (error) {
    if (serial !== requestSerial) return
    errorMessage.value = error instanceof Error && error.message ? error.message : '媒体加载失败，请稍后重试'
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
.private-asset-image {
  min-height: 96px;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border: 1px solid var(--dd-line);
  border-radius: 12px;
  background: rgba(22, 33, 47, 0.04);
}

.private-asset-image--compact {
  width: 64px;
  height: 64px;
  min-height: 64px;
}

.private-asset-image__image {
  width: 100%;
  height: 100%;
  min-height: 96px;
}

.private-asset-image--compact .private-asset-image__image {
  min-height: 64px;
}

.private-asset-image__status {
  padding: 12px;
  color: rgba(22, 33, 47, 0.64);
  font-size: 12px;
  text-align: center;
}

.private-asset-image__error {
  color: var(--el-color-danger);
}
</style>

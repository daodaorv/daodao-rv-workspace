<template>
  <el-button link type="primary" :loading="loading" @click="openAsset">
    {{ label }}
  </el-button>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { ElButton, ElMessage } from 'element-plus'
import { requestBlob } from '@/api/http'

const props = withDefaults(defineProps<{
  assetId: string
  label?: string
}>(), {
  label: '查看媒体'
})

const loading = ref(false)

async function openAsset() {
  const assetId = props.assetId.trim()
  if (!assetId || loading.value) {
    return
  }

  loading.value = true
  try {
    const blob = await requestBlob(`/v1/media-assets/${encodeURIComponent(assetId)}/content`)
    const url = URL.createObjectURL(blob)
    const opened = window.open(url, '_blank', 'noopener,noreferrer')
    if (!opened) {
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.target = '_blank'
      anchor.rel = 'noreferrer'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
    }
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (error) {
    ElMessage.error(error instanceof Error && error.message ? error.message : '媒体加载失败，请稍后重试')
  } finally {
    loading.value = false
  }
}
</script>

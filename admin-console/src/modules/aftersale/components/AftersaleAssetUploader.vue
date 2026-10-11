<template>
  <section class="asset-uploader" :aria-busy="uploading">
    <label class="asset-uploader__picker">
      <span>{{ label }}</span>
      <input
        type="file"
        :accept="pdfOnly ? 'application/pdf,.pdf' : accept"
        :multiple="multiple"
        :disabled="disabled || uploading || (!deferUpload && !upload)"
        @change="handleChange"
      />
    </label>

    <p class="asset-uploader__hint">
      {{ deferUpload ? '提交业务单后上传并绑定，文件只会保存为受控媒体资产。' : '上传后仅保存媒体资产 ID，预览会通过登录态读取。' }}
    </p>
    <p v-if="uploading" class="asset-uploader__status" role="status">正在上传媒体文件…</p>
    <p v-if="errorMessage" class="asset-uploader__error" role="alert">{{ errorMessage }}</p>

    <ul v-if="assetIds.length || queuedFiles.length" class="asset-uploader__list">
      <li v-for="assetId in assetIds" :key="assetId" class="asset-uploader__item">
        <code>{{ assetId }}</code>
        <span class="asset-uploader__actions">
          <button type="button" :disabled="uploading" @click="previewAsset(assetId)">预览</button>
          <button type="button" :disabled="uploading" @click="removeAsset(assetId)">移除</button>
        </span>
      </li>
      <li v-for="file in queuedFiles" :key="`${file.name}:${file.lastModified}`" class="asset-uploader__item asset-uploader__item--pending">
        <span>{{ file.name }}</span>
        <span>待提交上传</span>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { readAdminAftersaleAsset, type AdminAftersaleAssetUploadPayload } from '@/api/aftersale'

const props = withDefaults(defineProps<{
  modelValue?: string[]
  label?: string
  accept?: string
  multiple?: boolean
  max?: number
  disabled?: boolean
  deferUpload?: boolean
  pdfOnly?: boolean
  upload?: (file: File) => Promise<AdminAftersaleAssetUploadPayload>
}>(), {
  modelValue: () => [],
  label: '上传附件',
  accept: 'image/jpeg,image/png,image/webp,video/mp4,video/quicktime',
  multiple: true,
  max: 20,
  disabled: false,
  deferUpload: false,
  pdfOnly: false
})

const emit = defineEmits<{
  'update:modelValue': [value: string[]]
  'deferred-files-change': [files: File[]]
}>()

const uploading = ref(false)
const errorMessage = ref('')
const queuedFiles = ref<File[]>([])
const previewUrls = new Set<string>()

const assetIds = computed(() => [...new Set(props.modelValue.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim()))])

function setAssetIds(value: string[]) {
  emit('update:modelValue', [...new Set(value.map((item) => item.trim()).filter(Boolean))])
}

async function handleChange(event: Event) {
  const input = event.target as HTMLInputElement
  const remaining = Math.max(0, props.max - assetIds.value.length - (props.deferUpload ? queuedFiles.value.length : 0))
  const files = Array.from(input.files ?? []).slice(0, remaining)
  input.value = ''
  if (!files.length) return
  errorMessage.value = ''

  if (props.pdfOnly) {
    try {
      for (const file of files) await validatePdfFile(file)
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : '费用凭证只支持有效 PDF 文件'
      return
    }
  }

  if (props.deferUpload) {
    queuedFiles.value = [...queuedFiles.value, ...files].slice(0, props.max)
    emit('deferred-files-change', [...queuedFiles.value])
    return
  }

  if (!props.upload) {
    errorMessage.value = '当前业务尚未准备好上传目标'
    return
  }

  void uploadFiles(files)
}

async function validatePdfFile(file: File) {
  if (file.type !== 'application/pdf') {
    throw new Error('费用凭证只支持 PDF 文件')
  }
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer())
  const magic = String.fromCharCode(...head)
  if (magic !== '%PDF-') {
    throw new Error('费用凭证内容不是有效 PDF')
  }
}

async function uploadFiles(files: File[]) {
  uploading.value = true
  try {
    for (const file of files) {
      const result = await props.upload!(file)
      const id = typeof result.id === 'string' && result.id.trim()
        ? result.id.trim()
        : typeof result.assetId === 'string' && result.assetId.trim()
          ? result.assetId.trim()
          : ''
      if (!id) throw new Error('上传接口未返回媒体资产 ID')
      setAssetIds([...assetIds.value, id])
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '媒体文件上传失败'
  } finally {
    uploading.value = false
  }
}

function removeAsset(assetId: string) {
  setAssetIds(assetIds.value.filter((item) => item !== assetId))
}

async function previewAsset(assetId: string) {
  errorMessage.value = ''
  try {
    const blob = await readAdminAftersaleAsset(assetId)
    const url = URL.createObjectURL(blob)
    previewUrls.add(url)
    window.open(url, '_blank', 'noopener,noreferrer')
    window.setTimeout(() => {
      URL.revokeObjectURL(url)
      previewUrls.delete(url)
    }, 60_000)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '媒体预览失败'
  }
}

onBeforeUnmount(() => {
  for (const url of previewUrls) URL.revokeObjectURL(url)
  previewUrls.clear()
})
</script>

<style scoped>
.asset-uploader {
  display: grid;
  gap: 8px;
}

.asset-uploader__picker {
  display: inline-flex;
  width: fit-content;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border: 1px dashed var(--dd-line);
  border-radius: 6px;
  color: var(--dd-primary, #2563eb);
  cursor: pointer;
}

.asset-uploader__picker input {
  max-width: 220px;
}

.asset-uploader__hint,
.asset-uploader__status,
.asset-uploader__error {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
}

.asset-uploader__hint,
.asset-uploader__status {
  color: rgba(22, 33, 47, 0.62);
}

.asset-uploader__error {
  color: #b42318;
}

.asset-uploader__list {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.asset-uploader__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  border: 1px solid var(--dd-line);
  border-radius: 4px;
  font-size: 12px;
}

.asset-uploader__item code,
.asset-uploader__item > span:first-child {
  min-width: 0;
  overflow-wrap: anywhere;
}

.asset-uploader__item--pending {
  color: rgba(22, 33, 47, 0.62);
}

.asset-uploader__actions {
  display: inline-flex;
  flex: 0 0 auto;
  gap: 6px;
}

.asset-uploader__actions button {
  border: 0;
  background: transparent;
  color: var(--dd-primary, #2563eb);
  cursor: pointer;
}

.asset-uploader__actions button:disabled {
  cursor: wait;
  opacity: 0.5;
}
</style>

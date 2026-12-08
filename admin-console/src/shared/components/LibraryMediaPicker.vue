<template>
  <el-button type="primary" plain :disabled="disabled || limit < 1" @mousedown.prevent @click="open">{{
    label
  }}</el-button>
  <el-dialog
    v-model="visible"
    append-to-body
    width="min(760px, 95vw)"
    :title="kind === 'video' ? '选择视频' : '选择图片'"
    @closed="invalidate"
  >
    <div class="picker-controls">
      <el-select v-model="folderId" aria-label="素材目录" placeholder="全部目录" clearable @change="refresh"
        ><el-option v-for="folder in folders" :key="folder.id" :label="folder.name" :value="folder.id"
      /></el-select>
      <el-input
        v-model="keyword"
        clearable
        placeholder="搜索素材名称"
        @clear="refresh"
        @keyup.enter="refresh"
      />
      <el-button @click="refresh">搜索</el-button>
      <el-button v-if="withUpload" @click="uploadLocal">从电脑上传</el-button>
    </div>
    <el-alert v-if="error" type="error" :title="error" :closable="false" />
    <div v-loading="loading" class="picker-grid" aria-label="可选素材">
      <button
        v-for="asset in assets"
        :key="asset.id"
        type="button"
        class="picker-item"
        :aria-pressed="selected.has(asset.id)"
        @click="toggle(asset)"
      >
        <img v-if="kind === 'image'" :src="asset.url" alt="" loading="lazy" /><video
          v-else
          :src="asset.url"
          preload="metadata"
          muted
        />
        <span>{{ asset.filename }}</span>
      </button>
      <p v-if="!loading && !error && !assets.length">暂无可选素材</p>
    </div>
    <el-pagination
      v-if="total > pageSize"
      v-model:current-page="page"
      :page-size="pageSize"
      :total="total"
      layout="prev, pager, next"
      @current-change="load"
    />
    <template #footer
      ><span class="picker-count">已选 {{ selected.size }} 项</span
      ><el-button @click="visible = false">取消</el-button
      ><el-button type="primary" :disabled="!selected.size || disabled" @click="confirm"
        >确认选择</el-button
      ></template
    >
  </el-dialog>
</template>
<script setup lang="ts">
import { ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  listMediaAssets,
  listMediaFolders,
  type MediaAsset,
  type MediaAssetFolder
} from '@/api/media-library'
const props = withDefaults(
  defineProps<{
    kind?: 'image' | 'video'
    label?: string
    folderName?: string
    folderDomain?: string
    ownerId?: string | null
    limit?: number
    disabled?: boolean
    withUpload?: boolean
    accept?: string[]
  }>(),
  { kind: 'image', label: '从素材库选择', limit: 1 }
)
const emit = defineEmits<{ select: [assets: MediaAsset[]]; upload: []; opening: [] }>()
const visible = ref(false),
  loading = ref(false),
  error = ref('')
const folders = ref<MediaAssetFolder[]>([]),
  assets = ref<MediaAsset[]>([])
const folderId = ref(''),
  keyword = ref(''),
  page = ref(1),
  total = ref(0)
const pageSize = 24
const selected = ref(new Map<string, MediaAsset>())
let version = 0
function invalidate() {
  version++
  selected.value.clear()
}
watch(
  () => props.disabled,
  (value) => {
    if (value) visible.value = false
  }
)
async function open() {
  emit('opening')
  invalidate()
  visible.value = true
  loading.value = true
  const request = version
  folders.value = []
  assets.value = []
  error.value = ''
  keyword.value = ''
  total.value = 0
  page.value = 1
  folderId.value = ''
  try {
    const result = await listMediaFolders(true)
    if (!visible.value || request !== version) return
    folders.value = result
    let folder = result.find(item => item.name === props.folderName)
    if (props.folderDomain && props.ownerId && globalThis.crypto?.subtle) {
      const identity = new TextEncoder().encode(JSON.stringify([props.folderDomain, props.ownerId]))
      const digest = await crypto.subtle.digest('SHA-256', identity)
      const key = 'business_' + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
      if (!visible.value || request !== version) return
      folder = result.find(item => item.id === key) ?? (folder?.id.startsWith('business_') ? undefined : folder)
    }
    folderId.value = folder?.id || ''
    await load()
  } catch (reason) {
    if (request === version) {
      loading.value = false
      error.value = reason instanceof Error ? reason.message : '目录加载失败'
    }
  }
}
async function load() {
  const request = ++version
  loading.value = true
  error.value = ''
  assets.value = []
  try {
    const result = await listMediaAssets({
      selectable: true,
      folderId: folderId.value,
      keyword: keyword.value,
      visibility: 'public',
      mediaType: props.kind,
      page: page.value,
      pageSize
    })
    if (request !== version) return
    assets.value = result.items.filter(
      (item) =>
        item.mimeType.startsWith(`${props.kind}/`) && (!props.accept || props.accept.includes(item.mimeType))
    )
    total.value = result.pagination.total
  } catch (reason) {
    if (request === version) error.value = reason instanceof Error ? reason.message : '素材加载失败'
  } finally {
    if (request === version) loading.value = false
  }
}
function refresh() {
  page.value = 1
  void load()
}
function toggle(asset: MediaAsset) {
  if (selected.value.delete(asset.id)) return
  if (props.limit === 1) selected.value.clear()
  if (selected.value.size >= props.limit) {
    ElMessage.warning(`最多选择 ${props.limit} 项`)
    return
  }
  selected.value.set(asset.id, asset)
}
function confirm() {
  if (props.disabled) return
  emit('select', [...selected.value.values()].slice(0, props.limit))
  visible.value = false
}
function uploadLocal() {
  visible.value = false
  emit('upload')
}
</script>
<style scoped>
.picker-controls {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.picker-controls .el-select,
.picker-controls .el-input {
  width: 180px;
}
.picker-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  gap: 10px;
  min-height: 90px;
  max-height: 50vh;
  overflow: auto;
  margin: 12px 0;
}
.picker-item {
  display: grid;
  gap: 6px;
  align-content: start;
  border: 1px solid var(--dd-line);
  border-radius: 6px;
  padding: 6px;
  background: var(--dd-surface);
  text-align: left;
  cursor: pointer;
  color: inherit;
}
.picker-item[aria-pressed='true'] {
  outline: 2px solid var(--el-color-primary);
  outline-offset: -2px;
}
.picker-item img,
.picker-item video {
  width: 100%;
  height: 84px;
  object-fit: contain;
}
.picker-item span {
  overflow-wrap: anywhere;
}
.picker-count {
  margin-right: 12px;
}
</style>

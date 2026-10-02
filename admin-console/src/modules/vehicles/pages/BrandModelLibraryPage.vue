<template>
  <section class="brand-page">
    <h2>品牌库</h2>
    <p>维护品牌型号的通用资料，供录入车辆时调用。已录入车辆的资料独立保存。</p>
    <div class="toolbar"><el-input v-model="keyword" clearable placeholder="品牌或型号" @keyup.enter="load(1)" /><el-button @click="load(1)">查询</el-button><el-button type="primary" @click="edit()">新增品牌型号</el-button><label class="import-button"><el-button>批量导入 CSV/XLSX</el-button><input type="file" accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" @change="importCsv" /></label></div>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-table v-loading="loading" :data="items" row-key="id">
      <el-table-column prop="brand" label="品牌" /><el-table-column prop="model" label="型号" />
      <el-table-column label="车型"><template #default="{ row }">{{ typeLabels[row.vehicleType] || row.vehicleType }}</template></el-table-column>
      <el-table-column prop="seats" label="座位" /><el-table-column prop="beds" label="卧位" />
      <el-table-column label="状态"><template #default="{ row }">{{ row.status === 'active' ? '启用' : '停用' }}</template></el-table-column>
      <el-table-column label="操作"><template #default="{ row }"><el-button link @click="edit(row)">编辑</el-button></template></el-table-column>
    </el-table>
    <el-pagination :current-page="page" :page-size="20" :total="total" layout="prev, pager, next, total" @current-change="load" />
    <el-dialog v-model="visible" title="品牌型号资料" width="720px" @open="onDialogOpen">
      <el-form label-position="top" class="fields">
        <el-form-item label="品牌"><el-input v-model="draft.brand" /></el-form-item>
        <el-form-item label="型号"><el-input v-model="draft.model" /></el-form-item>
        <el-form-item label="车型"><el-select v-model="draft.vehicleType"><el-option v-for="(label, code) in typeLabels" :key="code" :label="label" :value="code" /></el-select></el-form-item>
        <el-form-item label="状态"><el-select v-model="draft.status"><el-option label="启用" value="active" /><el-option label="停用" value="disabled" /></el-select></el-form-item>
        <el-form-item label="座位数"><el-input-number v-model="draft.seats" :min="0" :precision="0" /></el-form-item>
        <el-form-item label="卧位数"><el-input-number v-model="draft.beds" :min="0" :precision="0" /></el-form-item>
        <el-form-item label="燃料类型"><el-input v-model="draft.fuelType" /></el-form-item>
        <el-form-item label="变速箱"><el-input v-model="draft.transmission" /></el-form-item>
        <el-form-item v-for="dimension in dimensions" :key="dimension.key" :label="dimension.label"><el-input-number v-model="draft.dimensions[dimension.key]" :min="1" :precision="0" /></el-form-item>
        <el-form-item label="配置"><el-select v-model="draft.features" multiple filterable allow-create default-first-option placeholder="选择或输入配置" /></el-form-item>
      </el-form>
      <el-form-item label="说明">
        <div class="rich-editor">
          <div class="rich-editor__toolbar">
            <small>图片可多选上传，插入后可拖动调整位置。</small>
            <el-button size="small" @mousedown.prevent @click="applyRichText('bold')">B</el-button>
            <el-button size="small" @mousedown.prevent @click="applyRichText('italic')">I</el-button>
            <el-button size="small" @mousedown.prevent @click="applyRichText('insertUnorderedList')">• 列表</el-button>
            <el-button size="small" @mousedown.prevent @click="triggerEditorUpload('image')">图片</el-button>
            <el-button size="small" @mousedown.prevent @click="triggerEditorUpload('video')">视频</el-button>
            <el-button size="small" @mousedown.prevent @click="clearDescription">清空</el-button>
          </div>
          <div
            ref="descriptionEditor"
            class="rich-editor__content"
            contenteditable="true"
            @dragstart="richImageDrag.start" @dragover="richImageDrag.over" @drop="richImageDrag.drop($event, syncDescription)" @dragend="richImageDrag.end"
            @input="syncDescription"
            @blur="syncDescription"
            @keyup="saveDescriptionSelection"
            @mouseup="saveDescriptionSelection"
            @focus="saveDescriptionSelection"
          ></div>
          <input ref="editorImageInput" class="hidden-file-input" type="file" accept="image/*" multiple @change="handleEditorUpload" />
          <input ref="editorVideoInput" class="hidden-file-input" type="file" accept="video/*" @change="handleEditorUpload" />
        </div>
      </el-form-item>
      <label>车辆图片 <input type="file" accept="image/*" multiple :disabled="uploading || saving" @change="upload" /></label>
      <div class="images"><div v-for="(src, index) in draft.images" :key="index"><img :src="src" alt="品牌型号资料图片" /><el-button size="small" @click="draft.images.splice(index, 1)">移除</el-button></div></div>
      <el-alert v-if="formError" :title="formError" type="error" :closable="false" />
      <template #footer><el-button @click="visible = false">取消</el-button><el-button type="primary" :loading="saving" :disabled="uploading" @click="save">保存</el-button></template>
    </el-dialog>
  </section>
</template>
<script setup lang="ts">
import { VEHICLE_TYPE_OPTIONS } from '@/shared/vehicle-types'
import { nextTick, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { request } from '@/api/http'
import { uploadAdminVehicleAsset } from '@/api/vehicles'
import { normalizeRichTextHtml } from '../admin-vehicles-page-logic'
import { createRichImageDrag } from '../rich-image-drag'

interface Profile { id?: string; brand: string; model: string; vehicleType: string; images: string[]; seats: number; beds: number; dimensions: { lengthMm?: number; widthMm?: number; heightMm?: number }; fuelType: string; transmission: string; features: string[]; configurations?: string[]; parameters?: Record<string, unknown>; description: string; status: string }
const typeLabels: Record<string, string> = Object.fromEntries(VEHICLE_TYPE_OPTIONS.map(item => [item.value, item.label]))
const dimensions = [{ key: 'lengthMm', label: '车长（毫米）' }, { key: 'widthMm', label: '车宽（毫米）' }, { key: 'heightMm', label: '车高（毫米）' }] as const
const empty = (): Profile => ({ brand: '', model: '', vehicleType: '', images: [], seats: 0, beds: 0, dimensions: {}, fuelType: '', transmission: '', features: [], configurations: [], parameters: {}, description: '', status: 'active' })
const items = ref<Profile[]>([]), draft = ref(empty()), keyword = ref(''), page = ref(1), total = ref(0)
const visible = ref(false), loading = ref(false), saving = ref(false), uploading = ref(false), error = ref(''), formError = ref('')

const descriptionEditor = ref<HTMLElement | null>(null)
const descriptionRange = ref<Range | null>(null)
const editorImageInput = ref<HTMLInputElement | null>(null)
const editorVideoInput = ref<HTMLInputElement | null>(null)
const richImageDrag = createRichImageDrag()

function onDialogOpen() {
  void nextTick(() => syncDescriptionEditor())
}

function syncDescriptionEditor() {
  if (!descriptionEditor.value) {
    return
  }
  if (descriptionEditor.value.innerHTML !== draft.value.description) {
    descriptionEditor.value.innerHTML = draft.value.description || '<p><br></p>'
  }
}

function syncDescription() {
  if (!descriptionEditor.value) {
    return
  }
  draft.value.description = normalizeRichTextHtml(descriptionEditor.value.innerHTML)
}

function saveDescriptionSelection() {
  if (!descriptionEditor.value) {
    return
  }
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) {
    return
  }
  const range = selection.getRangeAt(0)
  if (!descriptionEditor.value.contains(range.commonAncestorContainer)) {
    return
  }
  descriptionRange.value = range.cloneRange()
}

function restoreDescriptionSelection() {
  if (!descriptionEditor.value) {
    return
  }
  descriptionEditor.value.focus()
  const selection = window.getSelection()
  if (!selection) {
    return
  }
  selection.removeAllRanges()
  if (descriptionRange.value) {
    selection.addRange(descriptionRange.value)
    return
  }
  const range = document.createRange()
  range.selectNodeContents(descriptionEditor.value)
  range.collapse(false)
  selection.addRange(range)
  descriptionRange.value = range.cloneRange()
}

function applyRichText(command: string) {
  restoreDescriptionSelection()
  document.execCommand(command, false)
  saveDescriptionSelection()
  syncDescription()
}

function clearDescription() {
  draft.value.description = ''
  descriptionRange.value = null
  if (descriptionEditor.value) {
    descriptionEditor.value.innerHTML = '<p><br></p>'
  }
}

function insertHtmlAtCursor(html: string) {
  const editor = descriptionEditor.value
  if (!editor) {
    return
  }
  editor.focus()
  const selection = window.getSelection()
  if (!selection) {
    return
  }
  selection.removeAllRanges()
  if (descriptionRange.value) {
    selection.addRange(descriptionRange.value)
  } else {
    const initialRange = document.createRange()
    initialRange.selectNodeContents(editor)
    initialRange.collapse(false)
    selection.addRange(initialRange)
    descriptionRange.value = initialRange.cloneRange()
  }
  if (selection.rangeCount === 0) {
    editor.insertAdjacentHTML('beforeend', html)
    syncDescription()
    return
  }
  const range = selection.getRangeAt(0)
  range.deleteContents()
  const fragment = range.createContextualFragment(html)
  const lastNode = fragment.lastChild
  range.insertNode(fragment)
  if (lastNode) {
    const nextRange = document.createRange()
    nextRange.setStartAfter(lastNode)
    nextRange.collapse(true)
    selection.removeAllRanges()
    selection.addRange(nextRange)
    descriptionRange.value = nextRange.cloneRange()
  }
  syncDescription()
}

async function handleEditorUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  const isVideo = input.accept.includes('video')
  input.value = ''
  if (files.length === 0) {
    return
  }
  try {
    for (const file of files) {
      const uploaded = await uploadAdminVehicleAsset(file)
      insertHtmlAtCursor(
        isVideo
          ? `<p><video controls src="${uploaded.url}"></video></p>`
          : `<p><img src="${uploaded.url}" alt="" /></p>`
      )
    }
    ElMessage.success(`已插入 ${files.length} 个${isVideo ? '视频' : '图片'}`)
  } catch (e) {
    formError.value = e instanceof Error ? e.message : '素材上传失败'
  }
}

function triggerEditorUpload(kind: 'image' | 'video') {
  saveDescriptionSelection()
  if (kind === 'image') {
    editorImageInput.value?.click()
    return
  }
  editorVideoInput.value?.click()
}

async function load(next = page.value) {
  loading.value = true; error.value = ''
  try { const data = await request<{ items: Profile[]; pagination: { total: number } }>(`/admin/v1/brand-models?page=${next}&pageSize=20&keyword=${encodeURIComponent(keyword.value)}`); items.value = data.items; total.value = data.pagination.total; page.value = next }
  catch (e) { error.value = e instanceof Error ? e.message : '品牌库加载失败' } finally { loading.value = false }
}
function edit(row?: Profile) {
  draft.value = row ? { ...empty(), id: row.id, brand: row.brand, model: row.model, vehicleType: row.vehicleType, images: [...row.images], seats: row.seats, beds: row.beds, dimensions: { ...row.dimensions }, fuelType: row.fuelType, transmission: row.transmission, features: [...row.features], configurations: [...(row.configurations ?? row.features)], parameters: { ...(row.parameters ?? {}) }, description: row.description, status: row.status } : empty()
  formError.value = ''; visible.value = true
}
async function upload(event: Event) {
  const input = event.target as HTMLInputElement
  uploading.value = true; formError.value = ''
  try { for (const file of Array.from(input.files ?? [])) { const asset = await uploadAdminVehicleAsset(file); draft.value.images.push(asset.url) } }
  catch (e) { formError.value = e instanceof Error ? e.message : '图片上传失败' } finally { uploading.value = false; input.value = '' }
}
async function save() {
  if (!draft.value.brand.trim() || !draft.value.model.trim() || !draft.value.vehicleType) { formError.value = '请填写品牌、型号并选择车型'; return }
  syncDescription()
  saving.value = true; formError.value = ''
  try { const { id, ...body } = draft.value; await request(`/admin/v1/brand-models${id ? `/${encodeURIComponent(id)}` : ''}`, { method: id ? 'PATCH' : 'POST', body: JSON.stringify(body) }); visible.value = false; await load() }
  catch (e) { formError.value = e instanceof Error ? e.message : '保存失败' } finally { saving.value = false }
}
async function importCsv(event: Event) {
  const input = event.target as HTMLInputElement; const file = input.files?.[0]; if (!file) return
  try { const form = new FormData(); form.append('file', file); await request('/admin/v1/brand-models/import-csv', { method: 'POST', body: form }); await load(1) }
  catch (e) { error.value = e instanceof Error ? e.message : '批量导入失败' } finally { input.value = '' }
}
onMounted(() => load())
</script>
<style scoped>
.brand-page{padding:24px}.toolbar{display:flex;gap:12px;margin:16px 0}.toolbar .el-input{max-width:320px}.import-button{position:relative;display:inline-flex;overflow:hidden}.import-button input{position:absolute;inset:0;opacity:0;cursor:pointer}.fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 20px}.images{display:flex;flex-wrap:wrap;gap:12px;margin:16px 0}.images>div{display:grid;gap:6px}.images img{width:120px;height:90px;object-fit:cover}@media(max-width:600px){.fields{grid-template-columns:1fr}}
.rich-editor{display:grid;gap:8px}
.rich-editor__toolbar{display:flex;flex-wrap:wrap;gap:8px}
.rich-editor__content{min-height:180px;padding:12px;border:1px solid rgba(22,33,47,0.16);border-radius:4px;outline:none;overflow:auto;background:#fff;line-height:1.6}
.rich-editor__content :deep(img),.rich-editor__content :deep(video){max-width:100%;border-radius:4px}
.hidden-file-input{display:none}
</style>

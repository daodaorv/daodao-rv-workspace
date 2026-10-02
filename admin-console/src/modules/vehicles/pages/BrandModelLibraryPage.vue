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
        <el-form-item label="选装包"><el-select v-model="draft.configurations" multiple filterable allow-create default-first-option placeholder="选择或输入选装包" /></el-form-item>
        <el-form-item label="参数" class="full">
          <div class="param-editor">
            <div v-for="(entry, index) in paramEntries" :key="index" class="param-row">
              <el-input v-model="entry.key" placeholder="参数名" />
              <el-input v-model="entry.value" placeholder="参数值" />
              <el-button size="small" @click="paramEntries.splice(index, 1)">删除</el-button>
            </div>
            <el-button size="small" @click="paramEntries.push({ key: '', value: '' })">添加参数</el-button>
          </div>
        </el-form-item>
      </el-form>
      <el-form-item label="说明">
        <div class="rich-editor">
          <div class="rich-editor__toolbar">
            <small>图片可多选上传，插入后可拖动调整位置。</small>
            <el-button size="small" @mousedown.prevent @click="applyCommand('bold')">B</el-button>
            <el-button size="small" @mousedown.prevent @click="applyCommand('italic')">I</el-button>
            <el-button size="small" @mousedown.prevent @click="applyCommand('insertUnorderedList')">• 列表</el-button>
            <el-button size="small" @mousedown.prevent @click="triggerUpload('image')">图片</el-button>
            <el-button size="small" @mousedown.prevent @click="triggerUpload('video')">视频</el-button>
            <el-button size="small" @mousedown.prevent @click="clear">清空</el-button>
          </div>
          <div
            ref="editorRef"
            class="rich-editor__content"
            contenteditable="true"
            @dragstart="richImageDrag.start" @dragover="richImageDrag.over" @drop="richImageDrag.drop($event, syncField)" @dragend="richImageDrag.end"
            @input="syncField"
            @blur="syncField"
            @keyup="saveSelection"
            @mouseup="saveSelection"
            @focus="saveSelection"
          ></div>
          <input ref="imageInputRef" class="hidden-file-input" type="file" accept="image/*" multiple @change="handleUpload" />
          <input ref="videoInputRef" class="hidden-file-input" type="file" accept="video/*" @change="handleUpload" />
        </div>
      </el-form-item>
      <label>车辆图片 <input type="file" accept="image/*" multiple :disabled="uploading || saving" @change="upload" /></label>
      <div class="images"><div v-for="(src, index) in draft.images" :key="index"><img :src="src" alt="品牌型号资料图片" /><el-button size="small" @click="draft.images.splice(index, 1)">移除</el-button></div></div>
      <el-alert v-if="formError" :title="formError" type="error" :closable="false" />
      <template #footer><el-button @click="visible = false">取消</el-button><el-button type="primary" :loading="saving" :disabled="uploading || editorUploading" @click="save">保存</el-button></template>
    </el-dialog>
  </section>
</template>
<script setup lang="ts">
import { VEHICLE_TYPE_OPTIONS } from '@/shared/vehicle-types'
import { computed, nextTick, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { request } from '@/api/http'
import { uploadAdminVehicleAsset } from '@/api/vehicles'
import { useRichTextEditor } from '../composables/use-rich-text-editor'

interface Profile { id?: string; brand: string; model: string; vehicleType: string; images: string[]; seats: number; beds: number; dimensions: { lengthMm?: number; widthMm?: number; heightMm?: number }; fuelType: string; transmission: string; features: string[]; configurations?: string[]; parameters?: Record<string, unknown>; description: string; status: string }
const typeLabels: Record<string, string> = Object.fromEntries(VEHICLE_TYPE_OPTIONS.map(item => [item.value, item.label]))
const dimensions = [{ key: 'lengthMm', label: '车长（毫米）' }, { key: 'widthMm', label: '车宽（毫米）' }, { key: 'heightMm', label: '车高（毫米）' }] as const
const empty = (): Profile => ({ brand: '', model: '', vehicleType: '', images: [], seats: 0, beds: 0, dimensions: {}, fuelType: '', transmission: '', features: [], configurations: [], parameters: {}, description: '', status: 'active' })
const items = ref<Profile[]>([]), draft = ref(empty()), keyword = ref(''), page = ref(1), total = ref(0)
const visible = ref(false), loading = ref(false), saving = ref(false), uploading = ref(false), error = ref(''), formError = ref('')
const paramEntries = ref<{ key: string; value: string }[]>([])

const descriptionField = computed({
  get: () => draft.value.description,
  set: (value: string) => { draft.value.description = value }
})

const {
  editorRef,
  imageInputRef,
  videoInputRef,
  uploading: editorUploading,
  richImageDrag,
  syncEditor,
  syncField,
  saveSelection,
  applyCommand,
  clear,
  handleUpload,
  triggerUpload
} = useRichTextEditor({ field: descriptionField, visible: computed(() => visible.value) })

function onDialogOpen() {
  void nextTick(() => syncEditor())
}

async function load(next = page.value) {
  loading.value = true; error.value = ''
  try { const data = await request<{ items: Profile[]; pagination: { total: number } }>(`/admin/v1/brand-models?page=${next}&pageSize=20&keyword=${encodeURIComponent(keyword.value)}`); items.value = data.items; total.value = data.pagination.total; page.value = next }
  catch (e) { error.value = e instanceof Error ? e.message : '品牌库加载失败' } finally { loading.value = false }
}
function edit(row?: Profile) {
  draft.value = row ? { ...empty(), id: row.id, brand: row.brand, model: row.model, vehicleType: row.vehicleType, images: [...row.images], seats: row.seats, beds: row.beds, dimensions: { ...row.dimensions }, fuelType: row.fuelType, transmission: row.transmission, features: [...row.features], configurations: [...(row.configurations ?? row.features)], parameters: { ...(row.parameters ?? {}) }, description: row.description, status: row.status } : empty()
  paramEntries.value = Object.entries(draft.value.parameters ?? {}).map(([key, value]) => ({ key, value: String(value ?? '') }))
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
  if (editorUploading.value) { ElMessage.warning('请等待素材上传完成'); return }
  syncField()
  // Convert paramEntries back to parameters record, preserving unknown values.
  const params: Record<string, unknown> = {}
  for (const entry of paramEntries.value) {
    const key = entry.key.trim()
    if (key) {
      // Try to preserve numeric values.
      const num = Number(entry.value)
      params[key] = entry.value !== '' && Number.isFinite(num) ? num : entry.value
    }
  }
  draft.value.parameters = params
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
.param-editor{display:flex;flex-direction:column;gap:8px;width:100%}
.param-row{display:flex;gap:8px;align-items:center}
.param-row .el-input{flex:1}
.full{grid-column:1/-1}
</style>

<template>
  <section class="brand-page">
    <template v-if="!visible">
      <h2>品牌库</h2><p>维护品牌型号的通用资料，供录入车辆时调用。已录入车辆的资料独立保存。</p>
      <div class="toolbar"><el-input v-model="keyword" clearable placeholder="品牌或型号" @keyup.enter="load(1)" /><el-button @click="load(1)">查询</el-button><el-button type="primary" @click="edit()">新增品牌型号</el-button><label class="import-button"><el-button>批量导入 CSV/XLSX</el-button><input type="file" accept=".csv,.xlsx,.xls,text/csv" @change="importCsv" /></label></div>
      <el-alert v-if="error" :title="error" type="error" :closable="false" />
      <el-table v-loading="loading" :data="items" row-key="id">
        <el-table-column label="车型图片" width="132"><template #default="{ row }">
          <button v-if="row.images[0]" type="button" class="image-preview image-preview--thumbnail" :aria-label="`预览 ${row.brand} ${row.model} 车型图片`" @click="preview(row.images)">
            <el-image :src="row.images[0]" :alt="`${row.brand} ${row.model} 主图`" fit="cover"><template #placeholder><span class="image-placeholder">加载中</span></template><template #error><span class="image-placeholder">图片加载失败</span></template></el-image>
          </button>
          <span v-else class="image-placeholder image-placeholder--empty">暂无图片</span>
        </template></el-table-column>
        <el-table-column prop="brand" label="品牌" /><el-table-column prop="model" label="型号" /><el-table-column label="车型"><template #default="{ row }">{{ typeLabels[row.vehicleType] || row.vehicleType }}</template></el-table-column><el-table-column label="日租基础价" align="right"><template #default="{ row }">¥{{ (row.rentalBasePriceCents / 100).toFixed(2) }}</template></el-table-column><el-table-column prop="seats" label="座位" /><el-table-column prop="beds" label="卧位" /><el-table-column label="状态"><template #default="{ row }">{{ row.status === 'active' ? '启用' : '停用' }}</template></el-table-column>
        <el-table-column label="操作" width="140"><template #default="{ row }"><VehicleIntakePanel v-if="row.status === 'active'" scene="showroom" :brand-model-profile-id="row.id" button-label="样车接收"/><el-button link type="primary" :disabled="Boolean(deletingId)" @click="edit(row)">编辑</el-button><el-button link type="danger" :loading="deletingId === row.id" :disabled="Boolean(deletingId)" @click="remove(row)">删除</el-button></template></el-table-column>
      </el-table>
      <el-pagination :current-page="page" :page-size="20" :total="total" :disabled="Boolean(deletingId)" layout="prev, pager, next, total" @current-change="load" />
    </template>
    <section v-else class="brand-model-editor-page">
      <header class="editor-header"><div><el-button link type="primary" :disabled="mediaBusy" @click="closeEditor">返回品牌库</el-button><h2>{{ draft.id ? '编辑品牌型号' : '新增品牌型号' }}</h2><p>统一维护品牌车辆资料，保存后供四端调用。</p></div><div class="editor-actions"><el-button :disabled="mediaBusy" @click="closeEditor">取消</el-button><el-button type="primary" :loading="saving" :disabled="uploading || editorUploading" @click="save">保存</el-button></div></header>
      <el-alert v-if="formError" :title="formError" type="error" :closable="false" />
      <div class="editor-grid">
        <el-card class="editor-card"><template #header><strong>基础资料</strong></template><el-form label-position="top" class="fields"><el-form-item label="品牌"><el-input v-model="draft.brand" /></el-form-item><el-form-item label="型号"><el-input v-model="draft.model" /></el-form-item><el-form-item label="车型"><el-select v-model="draft.vehicleType"><el-option v-for="(label, code) in typeLabels" :key="code" :label="label" :value="code" /></el-select></el-form-item><el-form-item label="状态"><el-select v-model="draft.status"><el-option label="启用" value="active" /><el-option label="停用" value="disabled" /></el-select></el-form-item><el-form-item label="日租基础价（元/日）"><el-input-number v-model="draft.rentalBasePrice" :min="0" :precision="2" /></el-form-item><el-form-item label="座位数"><el-input-number v-model="draft.seats" :min="0" :precision="0" /></el-form-item><el-form-item label="卧位数"><el-input-number v-model="draft.beds" :min="0" :precision="0" /></el-form-item><el-form-item v-for="dimension in dimensions" :key="dimension.key" :label="dimension.label"><el-input-number v-model="draft.dimensions[dimension.key]" :min="1" :precision="0" /></el-form-item></el-form></el-card>
        <el-card class="editor-card"><template #header><strong>车辆结构化资料</strong></template><VehicleStructuredFields v-model="structuredDraft" :draft-key="editId" /></el-card>
        <el-card class="editor-card editor-card--wide"><template #header><strong>车辆详情</strong><span class="card-hint">公众号式排版，支持标题、颜色、对齐、列表、引用、图片和视频</span></template><RichContentEditor :folder-name="draft.model" folder-domain="vehicle-models" :owner-id="draft.id" v-model="draft.description" :visible="visible" :draft-key="editId" :disabled="saving" :upload="uploadBrandDetailMedia" @uploading="editorUploading = $event" /></el-card>
        <el-card class="editor-card editor-card--wide">
          <template #header><strong>车辆主轮播图</strong><span class="card-hint">最多 5 张，主图排在第一张，用于车型列表和小程序顶部轮播；保存后生效</span></template>
          <LibraryMediaPicker :folder-name="draft.model" folder-domain="vehicle-models" :owner-id="draft.id" :disabled="mediaBusy" :limit="5 - draft.images.length" @select="assets => draft.images.push(...assets.map(asset => asset.url))" />
          <label class="upload-main">从电脑上传<input type="file" accept="image/*" multiple :disabled="mediaBusy || draft.images.length >= 5" @change="upload" /></label>
          <div class="images"><div v-for="(src, index) in draft.images" :key="index">
            <div class="image-heading"><strong>轮播图 {{ index + 1 }}</strong><el-tag v-if="index === 0" size="small">主图</el-tag></div>
            <button type="button" class="image-preview image-preview--editor" :aria-label="`预览第 ${index + 1} 张车型图片`" @click="preview(draft.images, index)"><el-image :src="src" :alt="`车辆轮播图 ${index + 1}`" fit="cover"><template #placeholder><span class="image-placeholder">加载中</span></template><template #error><span class="image-placeholder">图片加载失败</span></template></el-image></button>
            <div class="image-actions"><el-button size="small" :disabled="mediaBusy || index === 0" @click="setMainImage(index)">设为主图</el-button><el-button size="small" :disabled="mediaBusy" @click="removeImage(index)">移除</el-button></div>
          </div></div>
        </el-card>
      </div>
    </section>
    <el-image-viewer v-if="previewImages.length" :url-list="previewImages" :initial-index="previewIndex" teleported show-progress @close="previewImages = []"><template #viewer-error><span class="viewer-image-error">图片加载失败</span></template></el-image-viewer>
  </section>
</template>
<script setup lang="ts">
import LibraryMediaPicker from '@/shared/components/LibraryMediaPicker.vue'
import VehicleIntakePanel from '@/modules/fulfillment/VehicleIntakePanel.vue'
import { VEHICLE_TYPE_OPTIONS } from '@/shared/vehicle-types'
import { computed, onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { request } from '@/api/http'
import RichContentEditor from '@/shared/components/RichContentEditor.vue'
import VehicleStructuredFields from '../components/VehicleStructuredFields.vue'
import { useVehicleDraftMediaUpload } from '../composables/use-rich-text-editor'
import { richContentToHtml, htmlToRichContentDocument } from '@/shared/rich-content'
interface Profile { id?: string; brand: string; model: string; vehicleType: string; rentalBasePriceCents: number; images: string[]; seats: number; beds: number; dimensions: { lengthMm?: number; widthMm?: number; heightMm?: number }; fuelType: string; transmission: string; features: string[]; parameters?: Record<string, unknown>; richContent?: unknown; description: string; status: string }
type ProfileDraft = Profile & { rentalBasePrice: number }
const typeLabels: Record<string, string> = Object.fromEntries(VEHICLE_TYPE_OPTIONS.map(item => [item.value, item.label])); const dimensions = [{ key: 'lengthMm', label: '车长（米）' }, { key: 'widthMm', label: '车宽（米）' }, { key: 'heightMm', label: '车高（米）' }] as const; const empty = (): ProfileDraft => ({ brand: '', model: '', vehicleType: '', rentalBasePriceCents: 0, rentalBasePrice: 0, images: [], seats: 0, beds: 0, dimensions: {}, fuelType: '', transmission: '', features: [], parameters: {}, description: '', status: 'active' }); const items = ref<Profile[]>([]), draft = ref(empty()), keyword = ref(''), page = ref(1), total = ref(0); const visible = ref(false), loading = ref(false), saving = ref(false), uploading = ref(false), error = ref(''), formError = ref(''), editId = ref(0)
const structuredDraft = computed({ get: () => ({ ...(draft.value.parameters ?? {}), fuelType: draft.value.fuelType, transmission: draft.value.transmission, features: draft.value.features, layouts: (draft.value.parameters?.layouts as string[] | undefined) ?? [], equipment: (draft.value.parameters?.equipment as string[] | undefined) ?? [], berths: (draft.value.parameters?.berths as unknown[] | undefined) ?? [] }), set: (value: Record<string, unknown>) => { const { features, ...parameters } = value; draft.value.fuelType = typeof value.fuelType === 'string' ? value.fuelType : ''; draft.value.transmission = typeof value.transmission === 'string' ? value.transmission : ''; draft.value.features = Array.isArray(features) ? features as string[] : []; draft.value.parameters = parameters } }); const editorUploading = ref(false)
const mediaBusy = computed(() => uploading.value || editorUploading.value || saving.value)
const deletingId = ref(''), previewImages = ref<string[]>([]), previewIndex = ref(0)
function preview(images: string[], index = 0) { previewImages.value = [...images]; previewIndex.value = index }
function setMainImage(index: number) {
  if (mediaBusy.value || index <= 0 || index >= draft.value.images.length) return
  const [image] = draft.value.images.splice(index, 1)
  draft.value.images.unshift(image)
}
function removeImage(index: number) { if (!mediaBusy.value) draft.value.images.splice(index, 1) }
async function remove(row: Profile) {
  if (!row.id || deletingId.value) return
  deletingId.value = row.id
  try {
    try {
      await ElMessageBox.confirm(`确认删除品牌型号“${row.brand} ${row.model}”吗？删除后无法恢复；已被车辆或其他业务引用的型号不能删除。`, '删除品牌型号', { type: 'warning', confirmButtonText: '确认删除', cancelButtonText: '取消' })
    } catch { return }
    error.value = ''
    await request(`/admin/v1/brand-models/${encodeURIComponent(row.id)}`, { method: 'DELETE' })
    ElMessage.success('品牌型号已删除')
    await load(Math.min(page.value, Math.max(1, Math.ceil((total.value - 1) / 20))))
  } catch (e) { error.value = e instanceof Error ? e.message : '删除失败' }
  finally { deletingId.value = '' }
}
const { upload: uploadBrandDraftMedia, getSessionIds } = useVehicleDraftMediaUpload({ domain: 'vehicle-models', visible, draftKey: editId })
function uploadBrandDetailMedia(file: File, kind: 'image' | 'video') {
  return uploadBrandDraftMedia(file, kind)
}
function closeEditor() { if (mediaBusy.value) return; visible.value = false; formError.value = '' }
async function load(next = page.value) { loading.value = true; error.value = ''; try { const data = await request<{ items: Profile[]; pagination: { total: number } }>(`/admin/v1/brand-models?page=${next}&pageSize=20&keyword=${encodeURIComponent(keyword.value)}`); items.value = data.items; total.value = data.pagination.total; page.value = next } catch (e) { error.value = e instanceof Error ? e.message : '品牌库加载失败' } finally { loading.value = false } }
function toMeters(dimensions: Profile['dimensions']) { return { lengthMm: dimensions.lengthMm ? dimensions.lengthMm / 1000 : undefined, widthMm: dimensions.widthMm ? dimensions.widthMm / 1000 : undefined, heightMm: dimensions.heightMm ? dimensions.heightMm / 1000 : undefined } }
function toMillimeters(dimensions: Profile['dimensions']) { return { lengthMm: dimensions.lengthMm ? Math.round(dimensions.lengthMm * 1000) : undefined, widthMm: dimensions.widthMm ? Math.round(dimensions.widthMm * 1000) : undefined, heightMm: dimensions.heightMm ? Math.round(dimensions.heightMm * 1000) : undefined } }
function parametersToMillimeters(parameters: Record<string, unknown>) { const next = { ...parameters }; if (Array.isArray(next.berths)) next.berths = next.berths.map((item) => { if (!item || typeof item !== 'object') return item; const value = item as Record<string, unknown>; const length = Number(value.lengthMm); const width = Number(value.widthMm); return { ...value, lengthMm: Number.isFinite(length) ? Math.round(length > 10 ? length : length * 1000) : value.lengthMm, widthMm: Number.isFinite(width) ? Math.round(width > 10 ? width : width * 1000) : value.widthMm } }); return next }
function edit(row?: Profile) { draft.value = row ? { ...empty(), id: row.id, brand: row.brand, model: row.model, vehicleType: row.vehicleType, rentalBasePriceCents: row.rentalBasePriceCents, rentalBasePrice: row.rentalBasePriceCents / 100, images: [...row.images], seats: row.seats, beds: row.beds, dimensions: toMeters(row.dimensions), fuelType: row.fuelType, transmission: row.transmission, features: [...row.features], parameters: { ...(row.parameters ?? {}) }, richContent: row.richContent, description: richContentToHtml(row.richContent as any), status: row.status } : empty(); editId.value += 1; visible.value = true }
async function upload(event: Event) { const input = event.target as HTMLInputElement; if (mediaBusy.value) return; uploading.value = true; formError.value = ''; try { for (const file of Array.from(input.files ?? []).slice(0, Math.max(0, 5 - draft.value.images.length))) { const uploaded = await uploadBrandDraftMedia(file, 'gallery'); draft.value.images.push(uploaded.url) } } catch (e) { formError.value = e instanceof Error ? e.message : '图片上传失败' } finally { uploading.value = false; input.value = '' } }
async function save() { if (saving.value) return; if (!draft.value.brand.trim() || !draft.value.model.trim() || !draft.value.vehicleType) { formError.value = '请填写品牌、型号并选择车型'; return } const rentalBasePriceCents = Math.round(draft.value.rentalBasePrice * 100); if (!Number.isSafeInteger(rentalBasePriceCents) || rentalBasePriceCents < 0) { formError.value = '请填写有效的日租基础价'; return } if (uploading.value || editorUploading.value) { ElMessage.warning('请等待素材上传完成'); return } draft.value.parameters = structuredDraft.value as Record<string, unknown>; saving.value = true; formError.value = ''; try { const { id, description: _description, rentalBasePrice: _rentalBasePrice, ...body } = draft.value; await request(`/admin/v1/brand-models${id ? `/${encodeURIComponent(id)}` : ''}`, { method: id ? 'PATCH' : 'POST', body: JSON.stringify({ ...body, rentalBasePriceCents, dimensions: toMillimeters(draft.value.dimensions), parameters: parametersToMillimeters(draft.value.parameters ?? {}), richContent: htmlToRichContentDocument(draft.value.description), mediaUploadSessionIds: getSessionIds() }) }); visible.value = false; formError.value = ''; await load() } catch (e) { formError.value = e instanceof Error ? e.message : '保存失败' } finally { saving.value = false } }
async function importCsv(event: Event) { const input = event.target as HTMLInputElement; const file = input.files?.[0]; if (!file) return; try { const form = new FormData(); form.append('file', file); await request('/admin/v1/brand-models/import-csv', { method: 'POST', body: form }); await load(1) } catch (e) { error.value = e instanceof Error ? e.message : '批量导入失败' } finally { input.value = '' } }
onMounted(() => load())
</script>
<style scoped>
.image-preview{display:block;padding:0;border:1px solid var(--dd-line);border-radius:4px;background:var(--dd-line-soft);overflow:hidden;cursor:pointer}.image-preview:focus-visible{outline:2px solid var(--dd-action-primary);outline-offset:3px}.image-preview--thumbnail,.image-placeholder--empty{width:96px;height:64px}.image-preview--editor{width:180px;height:120px}.image-preview .el-image{display:block;width:100%;height:100%}.image-placeholder{display:flex;align-items:center;justify-content:center;width:100%;height:100%;font-size:12px;color:var(--dd-text-secondary);background:var(--dd-line-soft)}.image-placeholder--empty{width:96px;height:64px;border-radius:4px}.image-heading,.image-actions{display:flex;align-items:center;gap:8px}.image-actions .el-button+.el-button{margin-left:0}.viewer-image-error{color:var(--dd-surface);font-size:16px}
.brand-page{padding:24px;min-width:0;background:var(--dd-bg);color:var(--dd-ink)}.toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin:16px 0}.toolbar .el-input{max-width:320px}.import-button,.upload-main{position:relative;display:inline-flex;overflow:hidden;cursor:pointer}.import-button input,.upload-main input{position:absolute;inset:0;opacity:0;cursor:pointer}.brand-model-editor-page{max-width:1440px;margin:0 auto}.editor-header{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:20px}.editor-header h2{margin:8px 0 4px}.editor-header p{margin:0;color:var(--dd-text-secondary)}.editor-actions{display:flex;gap:10px;padding-top:10px}.editor-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:18px}.editor-card--wide{grid-column:1/-1}.card-hint{margin-left:12px;color:var(--dd-text-secondary);font-size:12px;font-weight:400}.fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 20px}.rich-editor{display:grid;gap:10px}.rich-editor__toolbar{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.block-select{width:110px}.color-control{display:inline-flex;align-items:center;gap:4px;font-size:12px;border:1px solid var(--dd-line);border-radius:4px;padding:4px 8px}.color-control input{width:22px;height:22px;padding:0;border:0}.rich-editor__content{min-height:300px;padding:16px;border:1px solid var(--dd-line);border-radius:4px;outline:none;overflow:auto;background:var(--dd-surface);line-height:1.8}.rich-editor__content :deep(img),.rich-editor__content :deep(video){max-width:100%;border-radius:4px}.hidden-file-input{display:none}.images{display:flex;flex-wrap:wrap;gap:16px;margin-top:16px}.images>div{display:grid;gap:6px}.images img{width:180px;height:120px;object-fit:cover;border:1px solid var(--dd-line);border-radius:4px}@media(max-width:900px){.editor-grid{grid-template-columns:1fr}.editor-card--wide{grid-column:auto}}@media(max-width:600px){.brand-page{padding:14px}.fields{grid-template-columns:1fr}.editor-header{display:block}.editor-actions{justify-content:flex-end}}

.brand-page h2 { font-size: var(--dd-pc-title); }
.brand-page > p { color: var(--dd-text-secondary); }
.brand-page :deep(.el-table) {
  --el-table-border-color: var(--dd-line);
  --el-table-header-bg-color: var(--dd-line-soft);
  --el-table-header-text-color: var(--dd-text-secondary);
  --el-table-text-color: var(--dd-ink);
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
}
.brand-page :deep(.el-table th) { font-size: var(--dd-pc-support); }
.brand-page :deep(.el-card) { --el-card-border-color: var(--dd-line); }
.toolbar .el-button + .el-button,
.editor-actions .el-button + .el-button { margin-left: 0; }
</style>

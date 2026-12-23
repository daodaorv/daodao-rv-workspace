<template>
 <section class="contract-templates" aria-label="模板与协议"><h3>模板与协议</h3><p>同一版本不可覆盖；修改PDF请上传新版本。发布前下载核对文件，电子签合同还须核对君子签模板编号、表单域和签署位置。</p>
 <el-alert v-if="error" :title="error" type="error" :closable="false"/>
 <el-form class="template-upload" label-position="top">
 <el-form-item label="业务模板"><el-select v-model="draft.id"><el-option v-for="d in definitions" :key="d.id" :value="d.id" :label="d.title"/></el-select></el-form-item>
 <el-form-item label="新版本号"><el-input-number v-model="draft.version" :min="1" :max="10000"/></el-form-item>
 <el-form-item label="PDF文件（最大15MB）"><input ref="fileInput" type="file" accept="application/pdf" @change="onFile"/></el-form-item>
 <el-button type="primary" :loading="saving" @click="save">上传草稿</el-button>
 </el-form>
 <el-table class="templates-table" :scrollbar-tabindex="0" :data="templates" border><el-table-column prop="title" label="模板"/><el-table-column prop="version" label="版本" width="80"/><el-table-column label="用途"><template #default="{row}">{{reading(row.businessType)?'阅读协议':'电子签合同'}}</template></el-table-column><el-table-column label="状态"><template #default="{row}">{{row.status==='published'?'已发布':'草稿'}}</template></el-table-column><el-table-column label="重大更新"><template #default="{row}">{{ reading(row.businessType) && row.status === 'published' ? (row.requiresReconfirmation ? '需重新确认' : '普通更新') : '—' }}</template></el-table-column><el-table-column prop="providerTemplateNo" label="君子签模板编号"/><el-table-column label="操作"><template #default="{row}"><el-button link type="primary" @click="download(row)">下载PDF核对</el-button><el-button v-if="row.status!=='published'" link type="primary" @click="openPublish(row)">发布</el-button></template></el-table-column></el-table>
 <el-dialog v-model="publishing" class="template-publish-dialog" title="发布PDF模板" width="min(600px, 95vw)"><template v-if="selected"><p>{{selected.title}} · 第{{selected.version}}版</p><el-input v-if="!reading(selected.businessType)" v-model="providerNo" placeholder="君子签中的PDF模板编号"/><el-form-item v-if="requiresLegalReview(selected.businessType)" label="法务审定记录编号"><el-input v-model="legalReviewReference" maxlength="120" placeholder="填写该 PDF 版本已通过的法务审定记录编号"/></el-form-item><el-checkbox v-if="reading(selected.businessType)" v-model="requiresReconfirmation" :disabled="saving || selected.status === 'published'">重大更新，发布后需本人重新确认</el-checkbox><el-checkbox v-model="confirmed" class="template-publish-confirmation">已核对PDF内容；电子签合同已核对供应商模板、必要字段与签署位置</el-checkbox><p>阅读协议发布后可公开读取；电子签模板仅管理员可下载。发布后此版本不可修改。新车、二手车和寄售模板可保存，但签署入口仍需业务接入后开放。</p><el-button type="primary" :loading="saving" :disabled="!confirmed || (requiresLegalReview(selected.businessType) && !legalReviewReference.trim())" @click="publish">确认发布</el-button></template></el-dialog>
 </section>
</template>
<script setup lang="ts">
import { onMounted,ref } from 'vue'
import { ElMessage } from 'element-plus'
import { request,requestText } from '@/api/http'
interface Template {id:string;title:string;businessType:string;version:number;status:string;providerTemplateNo:string;requiresReconfirmation?:boolean}
const templates=ref<Template[]>([]),definitions=ref<Array<{id:string;title:string}>>([]),saving=ref(false),file=ref<File|null>(null),fileInput=ref<HTMLInputElement|null>(null),error=ref('')
const draft=ref({id:'rental-pdf-v1',version:1}),publishing=ref(false),selected=ref<Template|null>(null),providerNo=ref(''),confirmed=ref(false)
const base='/admin/v1/system/contract-templates'
const reading=(type:string)=>['user_agreement','privacy_policy'].includes(type)
const legalReviewReference=ref('')
const requiresLegalReview=(type:string)=>type==='rental'||type==='rental_incident'
function onFile(e:Event){file.value=(e.target as HTMLInputElement).files?.[0]??null}
async function load(){try{const r=await request<{templates:Template[];definitions:Array<{id:string;title:string}>}>(base);templates.value=r.templates;definitions.value=r.definitions;error.value=''}catch{error.value='模板读取失败，请检查权限和服务连接'}}
async function save(){if(!file.value)return ElMessage.warning('请选择PDF文件');if(file.value.size>15*1024*1024)return ElMessage.warning('PDF不能超过15MB');saving.value=true;try{const form=new FormData();form.append('file',file.value);await request(base+'/upload?'+new URLSearchParams({id:draft.value.id,version:String(draft.value.version)}),{method:'POST',body:form});file.value=null;if(fileInput.value)fileInput.value.value='';ElMessage.success('草稿已保存，请核对后发布');await load()}catch(e){ElMessage.error((e as Error).message)}finally{saving.value=false}}
const requiresReconfirmation = ref(false)
function openPublish(row: Template) {
  if (row.status === 'published' || saving.value) return
  selected.value = row
  providerNo.value = ''
  legalReviewReference.value = ''
  confirmed.value = false
  requiresReconfirmation.value = false
  publishing.value = true
}
async function publish() {
  const row = selected.value
  if (!row || row.status === 'published' || saving.value || !confirmed.value) return
  saving.value = true
  try {
    await request(base + '/publish', { method: 'POST', body: JSON.stringify({
      id: row.id, version: row.version, providerTemplateNo: providerNo.value, confirmed: confirmed.value,
      ...(reading(row.businessType) ? { requiresReconfirmation: requiresReconfirmation.value } : {}),
      ...(requiresLegalReview(row.businessType) ? { legalReviewReference: legalReviewReference.value.trim() } : {}),
    }) })
    publishing.value = false
    await load()
    ElMessage.success('版本已发布')
  } catch (error) {
    const message = error instanceof Error ? error.message : '版本发布失败'
    publishing.value = false
    await load()
    ElMessage.error(`${message}。请核对刷新后的模板版本与发布状态，再决定是否上传新版本。`)
  } finally {
    saving.value = false
  }
}
async function download(row:Template){try{const r=await requestText(base+'/file?'+new URLSearchParams({id:row.id,version:String(row.version)}));const url=URL.createObjectURL(await r.blob());const a=document.createElement('a');a.href=url;a.download=row.title+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)}catch{ElMessage.error('PDF下载失败')}}
onMounted(load)
</script>

<style scoped>
.contract-templates,
.contract-templates :deep(.el-table) {
  min-width: 0;
}

.contract-templates {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  padding: clamp(12px, 3vw, 24px);
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}

.contract-templates h3,
.contract-templates p {
  margin: 0;
}

.contract-templates h3 { font-size: var(--dd-pc-section); }
.contract-templates p { color: var(--dd-text-secondary); }

.template-upload { max-width: 700px; }

.templates-table {
  --el-table-border-color: var(--dd-line);
  --el-table-header-bg-color: var(--dd-line-soft);
  --el-table-header-text-color: var(--dd-text-secondary);
  --el-table-text-color: var(--dd-ink);
  border-radius: var(--dd-radius);
}

.templates-table :deep(th) {
  font-size: var(--dd-pc-support);
}

.contract-templates input[type='file'] {
  max-width: 100%;
}

.template-publish-dialog {
  --el-dialog-bg-color: var(--dd-surface);
  --el-dialog-border-radius: var(--dd-radius-lg);
  --el-dialog-title-font-size: var(--dd-pc-section);
}

.template-publish-dialog p {
  margin: 12px 0;
}

.template-publish-dialog :deep(.el-form-item__label) {
  white-space: normal;
}

.template-publish-confirmation {
  align-items: flex-start;
  height: auto;
  max-width: 100%;
  margin: 12px 0 0;
  white-space: normal;
}

.template-publish-confirmation :deep(.el-checkbox__label) {
  white-space: normal;
  overflow-wrap: anywhere;
}
</style>

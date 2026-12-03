<template>
  <section class="contracts">
    <h3>签署记录</h3>
    <p>当前使用已发布 PDF 标准模板。先核对模板参数和当事人，再发起签署；签约不代表付款、交车或过户完成。</p>
    <el-alert v-if="message" :title="message" :closable="false" />
    <div class="contracts-actions">
      <el-button @click="load">刷新合同</el-button>
      <el-button type="primary" :plain="editing" @click="editing = !editing">准备合同</el-button>
    </div>
    <section v-if="editing" class="contract-editor">
      <el-select v-model="templateKey" placeholder="选择合同模板" @change="fields = {}">
        <el-option v-for="item in templates" :key="item.id+':'+item.version" :label="item.title + ' · 第'+item.version+'版'" :value="item.id+':'+item.version" :disabled="!item.available" />
      </el-select>
      <el-form label-position="top">
        <el-form-item label="关联业务编号"><el-input v-model="businessId" placeholder="租赁订单、托管绑定、销售订单或寄售委托编号" /></el-form-item>
        <el-form-item label="内容版本"><el-input-number v-model="version" :min="1" /></el-form-item>
        <p>订单号、租客和执行车辆信息由后端从关联业务自动取得，不在此重复填写。</p>
        <h3>个人签署方（须与业务本人一致）</h3>
        <el-form-item label="客户账号编号"><el-input v-model="customer.accountId" /></el-form-item>
        <el-form-item label="姓名"><el-input v-model="customer.fullName" /></el-form-item>
        <el-form-item label="身份证号"><el-input v-model="customer.identityCard" type="password" show-password /></el-form-item>
        <el-form-item label="本人手机号"><el-input v-model="customer.mobile" /></el-form-item>
        <h3>企业签署方（由当前管理员作为经办人进入签署）</h3>
        <el-form-item label="企业名称"><el-input v-model="enterprise.fullName" /></el-form-item>
        <el-form-item label="统一社会信用代码"><el-input v-model="enterprise.identityCard" /></el-form-item>
        <el-form-item label="君子签认证邮箱"><el-input v-model="enterprise.email" /></el-form-item>
        <el-button type="primary" :loading="busy" @click="create">保存冻结版本</el-button>
      </el-form>
    </section>
    <div class="contracts-table" role="region" aria-label="合同签署记录表" tabindex="0">
      <el-table :data="records">
      <el-table-column prop="title" label="合同" />
      <el-table-column prop="businessId" label="业务编号" />
      <el-table-column prop="version" label="版本" width="70" />
      <el-table-column label="签约状态"><template #default="{ row }">{{ (Object.hasOwn(statusLabels, row.status) && statusLabels[row.status]) || '待核实' }}</template></el-table-column>
      <el-table-column label="归档"><template #default="{ row }">{{ row.archiveStatus === 'archived' ? '已归档' : row.archiveStatus === 'failed' ? '待重试' : '待归档' }}</template></el-table-column>
      <el-table-column label="操作" width="320"><template #default="{ row }">
        <el-button link type="primary" @click="preview(row.id)">查看模板参数</el-button>
        <el-button v-if="row.status === 'draft'" link type="primary" :disabled="busy" @click="act(row.id, 'send')">发起沙箱签约</el-button>
        <el-button link type="primary" :disabled="busy" @click="act(row.id, 'sync')">同步状态</el-button>
        <el-button v-if="['pending','signed'].includes(row.status)" link type="primary" @click="sign(row.id)">本人签署</el-button>
        <el-button v-if="row.archiveStatus === 'archived'" link type="primary" @click="download(row.id)">下载合同</el-button>
      </template></el-table-column>
      </el-table>
    </div>
    <el-dialog class="contract-preview-dialog" v-model="previewVisible" title="冻结 PDF 模板参数" width="min(840px, calc(100vw - 24px))"><pre class="preview">{{ html }}</pre></el-dialog>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElAlert, ElButton, ElDialog, ElForm, ElFormItem, ElInput, ElInputNumber, ElOption, ElSelect, ElTable, ElTableColumn, ElMessageBox } from 'element-plus'
import { request, requestText } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
const authStore = useAuthStore()
const route = useRoute()
const base = '/admin/v1/electronic-contracts'
const templates = ref<Array<{ id: string; title: string; available: boolean; fields: string[];version:number;businessType:string }>>([])
const records = ref<Array<{ id: string; title: string; businessId: string; version: number; status: string; archiveStatus: string }>>([])
const templateKey = ref(''), businessId = ref(''), version = ref(1), fields = ref<Record<string,string>>({})
const selected = computed(() => templates.value.find(t => t.id+':'+t.version === templateKey.value))

const customer = ref({ accountId: '', fullName: '', identityCard: '', mobile: '' })
const enterprise = ref({ fullName: '', identityCard: '', email: '' })
const editing = ref(false), busy = ref(false), message = ref(''), previewVisible = ref(false), html = ref('')
const statusLabels: Record<string,string> = { draft:'待发起',sending:'发起中',uncertain:'发起待核实',pending:'待签署',signed:'已签待保全',preserved:'已保全',refused:'已拒签',voided:'已作废',superseded:'换车前合同' }
async function load() { try { records.value = await request(base); templates.value = await request(base+'/templates'); if(!selected.value){const preferred=templates.value.find(item=>item.businessType===route.query.businessType)||templates.value[0];templateKey.value=preferred?preferred.id+':'+preferred.version:''} } catch { message.value='合同读取失败，请检查权限和后端连接' } }
async function create() {
  busy.value=true
  try {
    const actorId = authStore.profile?.id
    if (!actorId) throw new Error('请刷新登录资料后再创建合同')
    if(!selected.value)throw new Error('请先发布可签署的PDF模板')
    const rental=selected.value.businessType==='rental'
    const ownerFlow=['hosting','consignment'].includes(selected.value.businessType)
    await request(base,{method:'POST',body:JSON.stringify({businessType:selected.value.businessType,businessId:businessId.value,templateId:selected.value.id,templateVersion:selected.value.version,version:version.value,fields:fields.value,
      signers:[{...customer.value,identityType:1,searchKey:rental?'承租方签署处':ownerFlow?'委托人签署处':'买方签署处'},{...enterprise.value,accountId:actorId,identityType:12,searchKey:rental?'出租方签署处':ownerFlow?'运营方签署处':'卖方签署处'}]})})
    message.value='已冻结合同版本，请查看正文核对后发起'; editing.value=false; await load()
  } catch(error) {message.value=(error as Error).message} finally {busy.value=false}
}
async function act(id:string, action:string) {
  if(action==='send') { try { await ElMessageBox.confirm('将向君子签沙箱提交当前冻结合同和签署人资料，请确认正文及身份信息准确。','发起沙箱合同') } catch { return } }
  busy.value=true
  try {await request(`${base}/${id}/${action}`,{method:'POST'});await load();message.value='已更新，请以合同状态为准'} catch(error){message.value=(error as Error).message} finally{busy.value=false}
}
async function preview(id:string) {try{const result=await request<Record<string, unknown>>(`${base}/${id}`);html.value=JSON.stringify(result.templateParameters??{说明:'此历史合同没有可展示的PDF参数'},null,2);previewVisible.value=true}catch{message.value='模板参数读取失败'}}
async function sign(id:string) {try{const result=await request<{url:string}>(`${base}/${id}/signing-link`,{method:'POST'});window.open(result.url,'_blank','noopener,noreferrer')}catch{message.value='当前账号无法获取签署链接'}}
async function download(id:string){try{const response=await requestText(`${base}/${id}/file`);const url=URL.createObjectURL(await response.blob());const a=document.createElement('a');a.href=url;a.download='电子合同.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)}catch{message.value='合同尚不可下载'}}
onMounted(()=>{if(typeof route.query.businessId==='string'){businessId.value=route.query.businessId;customer.value.accountId=typeof route.query.accountId==='string'?route.query.accountId:'';editing.value=true}void load()})
</script>
<style scoped>
.contracts {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  padding: clamp(12px, 3vw, 24px);
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}

.contracts h3,
.contracts p {
  margin: 0;
}

.contracts h3 { font-size: var(--dd-pc-section); }
.contracts p { color: var(--dd-text-secondary); }

.contracts-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.contracts-actions :deep(.el-button + .el-button) { margin-left: 0; }

.contract-editor {
  max-width: 800px;
  padding: clamp(12px, 3vw, 20px);
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-bg);
}

.contract-editor :deep(.el-form) { margin-top: 16px; }
.contract-editor h3 { margin: 16px 0 8px; }

.contracts-table {
  max-width: 100%;
  overflow-x: auto;
}

.contracts-table :deep(.el-table) {
  --el-table-border-color: var(--dd-line);
  --el-table-header-bg-color: var(--dd-line-soft);
  --el-table-header-text-color: var(--dd-text-secondary);
  --el-table-text-color: var(--dd-ink);
  min-width: 760px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
}

.contracts-table :deep(th) { font-size: var(--dd-pc-support); }

.contract-preview-dialog {
  --el-dialog-bg-color: var(--dd-surface);
  --el-dialog-border-radius: var(--dd-radius-lg);
}

.preview {
  max-width: 100%;
  max-height: 65vh;
  overflow: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>

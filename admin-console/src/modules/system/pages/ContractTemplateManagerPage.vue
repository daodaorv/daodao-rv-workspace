<template>
  <div class="page"><h2>合同与协议模板</h2><p>统一管理 PDF 合同模板和固定协议。</p>
    <el-form label-position="top"><el-form-item label="模板编号"><el-input v-model="draft.id" /></el-form-item><el-form-item label="模板名称"><el-input v-model="draft.title" /></el-form-item><el-form-item label="业务类型"><el-select v-model="draft.businessType"><el-option label="普通房车租赁" value="rental"/><el-option label="房车托管" value="hosting"/><el-option label="用户协议" value="user_agreement"/><el-option label="隐私政策" value="privacy_policy"/></el-select></el-form-item><el-form-item label="PDF文件"><input type="file" accept="application/pdf" @change="onFile" /></el-form-item><el-button type="primary" :loading="saving" @click="save">上传并保存</el-button></el-form>
    <el-table :data="templates" border><el-table-column prop="id" label="模板编号"/><el-table-column prop="title" label="名称"/><el-table-column prop="businessType" label="业务类型"/><el-table-column prop="version" label="版本"/><el-table-column prop="status" label="状态"/></el-table>
  </div>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { request } from '@/api/http'
const templates=ref<any[]>([]), saving=ref(false), file=ref<File|null>(null)
const draft=ref({id:'',title:'',businessType:'rental'})
function onFile(e:Event){file.value=(e.target as HTMLInputElement).files?.[0]??null}
async function load(){const r=await request<{templates?:any[]}>('/admin/v1/system/contract-templates');templates.value=r.templates??[]}
async function save(){if(!file.value)return ElMessage.warning('请选择PDF文件');saving.value=true;try{const form=new FormData();form.append('file',file.value);const query=new URLSearchParams({id:draft.value.id,title:draft.value.title,businessType:draft.value.businessType,version:'1'});await request(`/admin/v1/system/contract-templates/upload?${query.toString()}`,{method:'POST',body:form});ElMessage.success('PDF模板已保存');await load()}catch(e){ElMessage.error(e instanceof Error?e.message:'模板保存失败')}finally{saving.value=false}}
onMounted(load)
</script>

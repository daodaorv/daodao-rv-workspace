<template>
 <section class="contract-connection"><h3>电子签对接</h3><p>供应商凭证、回调和发起开关以服务器配置为准。此处不保存重复配置，也不提供自动用章开关。</p>
 <el-alert v-if="error" :title="error" type="error" :closable="false"/>
 <el-descriptions v-if="state" :column="1" border><el-descriptions-item label="供应商">{{state.provider}}</el-descriptions-item><el-descriptions-item label="运行环境">{{state.environment==='sandbox'?'沙箱':'待核验'}}</el-descriptions-item><el-descriptions-item label="发起开关">{{state.signingEnabled?'已打开（仍需认证及模板校验）':'未打开'}}</el-descriptions-item><el-descriptions-item label="HTTPS回调配置">{{state.callbackConfigured?'已填写，公网可达性仍需验证':'待配置'}}</el-descriptions-item></el-descriptions>
 <div class="contract-connection__check">
   <el-button type="primary" :loading="busy" @click="check">检查君子签沙箱</el-button>
   <p v-if="message" role="status">{{message}}</p>
 </div>
 <el-alert title="PDF文件上传不会自动上传到君子签。须在君子签维护相同PDF和签署位置，并在模板发布时填写对应编号。检查通过不代表真实签署或生产验收完成。" :closable="false"/>
 </section>
</template>
<script setup lang="ts">
import { ref,onMounted } from 'vue'
import { request } from '@/api/http'
import { checkJunziqianReadiness } from '@/api/system'
const state=ref<{provider:string;environment:string;signingEnabled:boolean;callbackConfigured:boolean}|null>(null),error=ref(''),message=ref(''),busy=ref(false)
onMounted(async()=>{try{state.value=await request('/admin/v1/system/contract-templates/readiness')}catch{error.value='对接状态读取失败'}})
async function check(){busy.value=true;try{const r=await checkJunziqianReadiness();message.value=`连接${r.connectivity==='passed'?'通过':'未通过'}；企业认证${r.organization==='approved'?'通过':'待核验'}。真实签署尚需单独验收。`}catch{message.value='检查失败，请核对后端配置'}finally{busy.value=false}}
</script>

<style scoped>
.contract-connection {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  padding: clamp(12px, 3vw, 24px);
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}

.contract-connection h3,
.contract-connection p {
  margin: 0;
}

.contract-connection h3 { font-size: var(--dd-pc-section); }
.contract-connection p { color: var(--dd-text-secondary); }

.contract-connection :deep(.el-descriptions) {
  --el-descriptions-table-border: 1px solid var(--dd-line);
}

.contract-connection :deep(.el-descriptions__label.el-descriptions__cell.is-bordered-label) {
  background: var(--dd-line-soft);
}

.contract-connection__check {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}
</style>

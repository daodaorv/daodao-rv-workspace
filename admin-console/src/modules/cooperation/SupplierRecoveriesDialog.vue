<template>
  <el-dialog v-model="visible" title="供应商退回款核销" width="min(920px,95vw)" :close-on-click-modal="false">
    <el-alert title="仅登记已经到账的供应商退回款。提交后待复核，通过后才扣减待追回金额；不触发银行转账。" :closable="false" />
    <el-form label-position="top">
      <el-form-item label="到账流水号"><el-input v-model="form.reference" /></el-form-item>
      <el-form-item label="到账金额（分）"><el-input-number v-model="form.amountCents" :min="1" :precision="0" /></el-form-item>
      <el-form-item label="到账时间"><el-date-picker v-model="receivedAt" type="datetime" /></el-form-item>
      <el-form-item label="到账凭证"><input type="file" accept="image/png,image/jpeg,image/webp" :disabled="busy" @change="upload" /><span v-if="form.proofAssetId">凭证已上传</span></el-form-item>
      <el-form-item label="核对说明"><el-input v-model="form.remark" type="textarea" /></el-form-item>
      <el-button :loading="busy" :disabled="!form.proofAssetId" @click="submit">登记待复核</el-button>
    </el-form>
    <el-table :data="rows"><el-table-column prop="reference" label="流水号" /><el-table-column prop="amountCents" label="金额（分）" /><el-table-column prop="receivedAt" label="到账时间" /><el-table-column label="状态"><template #default="s">{{ statusText(s.row.status) }}</template></el-table-column><el-table-column prop="reviewReason" label="复核意见" /><el-table-column label="冲正原因"><template #default="s">{{ s.row.reversal?.reason || '—' }}</template></el-table-column><el-table-column label="操作" width="200"><template #default="s"><el-button link @click="download(s.row)">下载凭证</el-button><template v-if="s.row.status==='pending'"><el-button link :disabled="busy" @click="review(s.row,true)">通过核销</el-button><el-button link :disabled="busy" @click="review(s.row,false)">驳回</el-button></template><el-button v-if="s.row.status==='approved'" link :disabled="busy" @click="reverse(s.row)">冲正核销</el-button></template></el-table-column></el-table>
  </el-dialog>
</template>
<script setup lang="ts">
import { ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { listSupplierRecoveries, createSupplierRecovery, reviewSupplierRecovery, uploadSupplierRecoveryProof, downloadSupplierRecoveryProof, reverseSupplierRecovery, type SupplierRecovery } from '../../api/supplier-settlements'
const visible=defineModel<boolean>({default:false})
const props=defineProps<{settlementId:string}>()
const emit=defineEmits<{changed:[]}>()
const rows=ref<SupplierRecovery[]>([]),busy=ref(false),receivedAt=ref<Date|null>(new Date())
const empty=()=>({reference:'',amountCents:1,proofAssetId:'',remark:''})
const form=ref(empty())
const statusText=(status:string)=>({pending:'待复核',approved:'已核销',rejected:'已驳回',reversed:'已冲正'} as Record<string,string>)[status]||'待核对'
const errorMessage=(error:unknown)=>ElMessage.error(error instanceof Error?error.message:'操作失败')
const reload=async()=>{rows.value=await listSupplierRecoveries(props.settlementId)}
watch(visible,async value=>{if(!value)return;rows.value=[];form.value=empty();receivedAt.value=new Date();try{await reload()}catch(error){errorMessage(error)}})
async function upload(event:Event){const file=(event.target as HTMLInputElement).files?.[0];if(!file)return;busy.value=true;try{form.value.proofAssetId=(await uploadSupplierRecoveryProof(props.settlementId,file)).id}catch(error){errorMessage(error)}finally{busy.value=false}}
async function submit(){if(busy.value)return;if(!receivedAt.value){ElMessage.error('请选择到账时间');return}busy.value=true;try{await createSupplierRecovery(props.settlementId,{...form.value,receivedAt:receivedAt.value.toISOString()});await reload();form.value=empty();emit('changed');ElMessage.success('已登记，待复核后核销')}catch(error){errorMessage(error)}finally{busy.value=false}}
async function review(row:SupplierRecovery,approved:boolean){if(busy.value)return;busy.value=true;try{const result=await ElMessageBox.prompt('请核对到账流水和凭证后填写复核意见','复核退回款',{inputValidator:value=>Boolean(value?.trim())||'请填写复核意见'});if(!('value' in result))return;await reviewSupplierRecovery(props.settlementId,row.id,{approved,reason:result.value});await reload();emit('changed');ElMessage.success(approved?'已核销退回款':'已驳回登记')}catch(error){if(error!=='cancel'&&error!=='close')errorMessage(error)}finally{busy.value=false}}
async function download(row:SupplierRecovery){try{const blob=await downloadSupplierRecoveryProof(props.settlementId,row.proofAssetId);const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='退回款凭证';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(error){errorMessage(error)}}
async function reverse(row:SupplierRecovery){if(busy.value)return;busy.value=true;try{const result=await ElMessageBox.prompt('冲正将恢复本笔待追回金额，保留原凭证和复核记录，不触发资金退回。请填写原因。','冲正退回款核销',{inputValidator:value=>Boolean(value?.trim())||'请填写原因'});if(!('value' in result))return;await reverseSupplierRecovery(props.settlementId,row.id,result.value);await reload();emit('changed');ElMessage.success('已冲正，待追回余额已恢复')}catch(error){if(error!=='cancel'&&error!=='close')errorMessage(error)}finally{busy.value=false}}
</script>

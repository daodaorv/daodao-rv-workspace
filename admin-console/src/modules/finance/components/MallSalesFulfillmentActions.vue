<template><div v-if="auth.sales.manage"><el-button v-if="['paid'].includes(order.status) && ['used_vehicle_sale','consignment_sale'].includes(order.businessType)" link type="warning" @click="openTransfer">上传过户凭证</el-button><el-button v-if="order.status==='paid'" link type="success" @click="deliver">登记交付</el-button><el-dialog v-model="visible" title="登记过户凭证" width="560px" append-to-body><el-form label-width="100px"><el-form-item label="凭证"><input type="file" accept="application/pdf,image/*" @change="pick"/><small>{{ file?.name||'请选择受控凭证文件' }}</small></el-form-item><el-form-item label="凭证编号"><el-input v-model="reference"/></el-form-item><el-form-item label="备注"><el-input v-model="remark" type="textarea"/></el-form-item></el-form><template #footer><el-button @click="visible=false">返回</el-button><el-button type="primary" :loading="busy" @click="submitTransfer">提交</el-button></template></el-dialog></div></template>
<script setup lang="ts">
import { ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { recordSalesDelivery, recordSalesTransferEvidence, uploadSalesTransferEvidence, type SalesOrder } from '@/api/sales-orders'
import { useAuthStore } from '@/stores/auth'
const auth = useAuthStore()
const props=defineProps<{order:SalesOrder}>(),emit=defineEmits<{changed:[]}>(),visible=ref(false),busy=ref(false),file=ref<File>(),reference=ref(''),remark=ref('')
function pick(e:Event){file.value=(e.target as HTMLInputElement).files?.[0]}
function openTransfer(){file.value=undefined;reference.value='';remark.value='';visible.value=true}
async function submitTransfer(){if(!file.value||reference.value.trim().length<3||!remark.value.trim()){ElMessage.warning('请填写凭证、编号和备注');return}busy.value=true;try{const asset=await uploadSalesTransferEvidence(props.order.id,file.value);await recordSalesTransferEvidence(props.order.id,{reference:reference.value.trim(),assetIds:[asset.assetId],transferredAt:new Date().toISOString(),remark:remark.value.trim()});visible.value=false;ElMessage.success('过户凭证已登记');emit('changed')}catch(e){ElMessage.error(e instanceof Error?e.message:'过户凭证登记失败')}finally{busy.value=false}}
async function deliver(){try{const ref=await ElMessageBox.prompt('请输入交付登记编号','登记交付',{inputValidator:v=>v.trim().length>=3||'请输入至少3个字符'});await recordSalesDelivery(props.order.id,{reference:ref.value.trim(),evidence:{source:'pc',confirmedAt:new Date().toISOString()}});ElMessage.success('交付已登记');emit('changed')}catch(e){if(e!=='cancel'&&e!=='close')ElMessage.error(e instanceof Error?e.message:'交付登记失败')}}
</script>
<style scoped>small{display:block;color:#667085;margin-top:6px}</style>

<template>
  <el-button v-if="['submitted','evaluating'].includes(mandate.status) && auth.hasPermission('mall.consignments.manage')" link type="primary" @click="assess">录入寄售评估</el-button><el-button v-if="mandate.status==='pending_authorization' && auth.hasPermission('system.settings.manage')" link @click="prepareContract">准备寄售协议</el-button>
  <el-button v-if="mandate.status==='pending_authorization' && auth.hasPermission('mall.consignments.review')" link type="primary" @click="open('authorization')">复核授权协议</el-button>
  <el-button v-if="mandate.status==='settlement_pending' && mandate.settlement?.status==='approved' && auth.hasPermission('mall.settlements.payment-record')" link type="success" @click="open('payment')">登记付款凭证</el-button>
  <el-dialog v-model="visible" :title="mode==='authorization'?'复核寄售授权':'登记已核对付款事实'" width="620px" append-to-body>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-form label-width="110px">
      <template v-if="mode==='authorization'">
        <el-form-item label="协议来源"><el-radio-group v-model="method"><el-radio value="electronic_contract">已签电子协议</el-radio><el-radio value="manual_document">已签纸质协议</el-radio></el-radio-group></el-form-item>
        <el-form-item v-if="method==='electronic_contract'" label="已签协议">
          <el-select v-model="contractId" :loading="loading" placeholder="选择本委托已签协议" style="width:100%"><el-option v-for="item in contracts" :key="item.id" :value="item.id" :label="`${item.title} · 第${item.version}版`" /></el-select>
          <small v-if="!loading && !contracts.length">暂无已签协议，请先在合同与协议中心准备并完成签署。</small>
          <el-button link @click="loadContracts">重新读取签署状态</el-button>
        </el-form-item>
        <el-form-item label="授权有效期"><el-date-picker v-model="validUntil" type="date" value-format="YYYY-MM-DD" placeholder="协议约定截止日期" /></el-form-item>
        <el-form-item label="授权范围"><el-input v-model="scope" maxlength="300" placeholder="按真实协议填写销售、过户等授权范围" /></el-form-item>
      </template>
      <template v-if="mode==='payment' || method==='manual_document'">
        <el-form-item :label="mode==='payment'?'付款流水号':'协议编号'"><el-input v-model="reference" maxlength="120" /></el-form-item>
        <el-form-item label="凭证文件"><input type="file" :accept="mode==='payment'?'image/jpeg,image/png,image/webp':'application/pdf,image/jpeg,image/png,image/webp'" @change="pickFile" /><small>{{ file?.name || '请选择真实凭证，提交时上传至受控存储。' }}</small></el-form-item>
      </template>
      <el-form-item label="核对说明"><el-input v-model="reason" type="textarea" maxlength="300" /></el-form-item>
      <el-alert :title="mode==='payment'?'仅登记实际付款证明，不触发银行转账；复核与付款登记须由不同人员完成。':'未签协议不能生效；电子协议经办人与授权复核人须分离。'" type="info" :closable="false" />
    </el-form>
    <template #footer><el-button :disabled="busy" @click="visible=false">返回</el-button><el-button type="primary" :loading="busy" @click="submit">提交复核资料</el-button></template>
  </el-dialog>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAuthStore } from '@/stores/auth'
import { request } from '@/api/http'
import { changeConsignmentMandateStatus, recordConsignmentSettlementPayment, uploadConsignmentEvidence, updateConsignmentAssessment, type ConsignmentMandate } from '@/api/sales-orders'
const props=defineProps<{mandate:ConsignmentMandate}>()
const emit=defineEmits<{changed:[]}>()
const auth=useAuthStore(),visible=ref(false),busy=ref(false),loading=ref(false),error=ref('')
const router=useRouter()
function prepareContract(){void router.push({path:'/system/contract-center',query:{tab:'records',businessType:'consignment',businessId:props.mandate.id,accountId:props.mandate.ownerAccountId}})}
const mode=ref<'authorization'|'payment'>('authorization'),method=ref('electronic_contract'),reference=ref(''),contractId=ref(''),validUntil=ref(''),scope=ref(''),reason=ref(''),file=ref<File>()
type Contract={id:string;title:string;version:number}
const contracts=ref<Contract[]>([])
function pickFile(event:Event){file.value=(event.target as HTMLInputElement).files?.[0]}
async function assess(){try{const grade=await ElMessageBox.prompt('填写车况等级','寄售评估',{inputValidator:v=>!!v?.trim()||'请填写车况等级'});const mileage=await ElMessageBox.prompt('填写行驶里程（公里，可选）','寄售评估');const findings=await ElMessageBox.prompt('填写评估发现','寄售评估',{inputValidator:v=>!!v?.trim()||'请填写评估发现'});const value=await ElMessageBox.prompt('填写预估售价（元，可选）','寄售评估');const reason=await ElMessageBox.prompt('填写评估说明','寄售评估',{inputValidator:v=>!!v?.trim()||'请填写说明'});const km=mileage.value.trim()?Number(mileage.value):undefined;const amount=value.value.trim()?Number(value.value):undefined;if(km!==undefined&&(!Number.isInteger(km)||km<0)){ElMessage.warning('里程必须是非负整数');return}if(amount!==undefined&&(!Number.isFinite(amount)||amount<=0)){ElMessage.warning('预估售价必须是正数');return}await updateConsignmentAssessment(props.mandate.id,{conditionGrade:grade.value.trim(),mileage:km,findings:findings.value.trim(),estimatedValueCents:amount===undefined?undefined:Math.round(amount*100),reason:reason.value.trim()});ElMessage.success('寄售评估已保存');emit('changed')}catch(e){if(e!=='cancel'&&e!=='close')ElMessage.error(e instanceof Error?e.message:'评估保存失败')}}
const settlementVersion = ref(0)
function open(value:'authorization'|'payment'){settlementVersion.value=Number(props.mandate.settlement?.version);mode.value=value;error.value='';reference.value='';contractId.value='';validUntil.value='';scope.value='';reason.value='';file.value=undefined;visible.value=true;if(value==='authorization')void loadContracts()}
async function loadContracts(){loading.value=true;try{contracts.value=await request<Contract[]>('/admin/v1/mall/consignment-mandates/'+encodeURIComponent(props.mandate.id)+'/signed-contracts')}catch(e){error.value=e instanceof Error?e.message:'合同读取失败'}finally{loading.value=false}}
async function submit(){
  if(busy.value)return
  error.value=''
  if(!reason.value.trim()){error.value='请填写核对说明';return}
  if(mode.value==='authorization'&&(!validUntil.value||!scope.value.trim())){error.value='请填写协议有效期和授权范围';return}
  if(mode.value==='authorization'&&method.value==='electronic_contract'&&!contractId.value){error.value='请选择已签协议';return}
  if((mode.value==='payment'||method.value==='manual_document')&&(!file.value||reference.value.trim().length<3)){error.value='请选择真实凭证并填写至少3字的流水或协议编号';return}
  busy.value=true
  try{
    if(mode.value==='payment'){
      const asset=await uploadConsignmentEvidence(props.mandate.id,'payment',file.value!)
      await recordConsignmentSettlementPayment(props.mandate.id,{expectedVersion:settlementVersion.value,paymentReference:reference.value.trim(),paymentProofAssetId:asset.assetId,reason:reason.value.trim()})
    }else{
      const validity=`${validUntil.value}T23:59:59+08:00`
      const authorization:Record<string,unknown>={method:method.value,validUntil:validity,scope:scope.value.trim()}
      if(method.value==='electronic_contract')authorization.signedContractId=contractId.value
      else{const asset=await uploadConsignmentEvidence(props.mandate.id,'authorization',file.value!);authorization.reference=reference.value.trim();authorization.evidenceAssetId=asset.assetId}
      await changeConsignmentMandateStatus(props.mandate.id,'authorized',reason.value.trim(),authorization)
    }
    visible.value=false;emit('changed')
  }catch(e){error.value=e instanceof Error?e.message:'提交失败，请核对后重试'}finally{busy.value=false}
}
</script>
<style scoped>small{display:block;color:#667085;margin-top:8px}</style>

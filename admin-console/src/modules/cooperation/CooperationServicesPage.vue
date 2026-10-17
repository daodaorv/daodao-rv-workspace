<template>
  <el-config-provider :locale="zhCn">
  <section class="service-page">
    <h1>合作服务预约</h1>
    <el-alert title="预约不代表车辆已进场。停车从实际接收入场起至实际离场止，离场后结算；取还车一组共375元。" type="info" :closable="false" />
    <el-alert v-if="!enabled" title="合作业务尚未启用" type="warning" :closable="false" />
    <template v-else>
      <el-alert v-if="error" :title="error" type="error" :closable="false" />
      <div class="toolbar"><el-input v-model="keyword" placeholder="服务单号、车牌或外部订单号" @keyup.enter="search" /><el-button :disabled="busy" @click="search">查询</el-button><el-button type="primary" @click="open">录入服务预约</el-button></div>
      <el-table :data="items" v-loading="busy">
        <el-table-column prop="serviceNo" label="服务单号" min-width="220" />
        <el-table-column prop="partnerSnapshot.name" label="合作方" min-width="140" />
        <el-table-column prop="licensePlate" label="车辆" min-width="110" />
        <el-table-column label="服务项目" min-width="150"><template #default="{row}">{{ row.services.map((value:string)=>serviceLabels[value]).join('、') }}</template></el-table-column>
        <el-table-column prop="payer.name" label="付款责任方" min-width="140" />
        <el-table-column label="预约开始（北京时间）" min-width="190"><template #default="{row}">{{ beijing(row.expectedStartAt) }}</template></el-table-column>
        <el-table-column label="状态" width="100"><template #default="{row}">{{ statusLabels[row.status] }}</template></el-table-column>
        <el-table-column label="操作" width="240" fixed="right"><template #default="{row}"><el-button v-if="parkingEnabled && row.status==='pending' && canConfirm(row)" size="small" :disabled="busy" @click="openConfirmation(row)">{{ row.services.includes('parking')?'确认停车':'确认取还一组' }}</el-button><el-button v-if="row.status==='pending'" size="small" :disabled="busy" @click="change(row,'withdrawn')">撤回</el-button><el-button v-if="row.status==='pending'" size="small" :disabled="busy" @click="change(row,'rejected')">驳回</el-button></template></el-table-column>
      </el-table>
      <el-pagination v-model:current-page="page" :total="total" :page-size="20" layout="prev,pager,next,total" @current-change="load" />
      <CooperationParkingPanel v-if="parkingEnabled" ref="parkingPanel" />
    </template>
    <el-dialog v-model="confirmVisible" title="核验服务委托与现场人员" width="min(620px,95vw)" :close-on-click-modal="false" :show-close="!confirmBusy">
      <el-alert title="请先核对服务协议、车辆委托及签署人授权。仅绑定本单签署人，不授予员工或合作方管理权限。" :closable="false" />
      <el-alert v-if="confirmError" :title="confirmError" type="error" :closable="false" />
      <el-form label-position="top" :disabled="confirmBusy"><el-form-item label="被授权签署人手机号（已有客户账号）"><el-input v-model="confirmation.signerPhone" maxlength="11" /></el-form-item><el-form-item label="现场员工手机号"><el-input v-model="confirmation.assigneePhone" maxlength="11" /></el-form-item><el-form-item label="协议及授权档案编号、保管位置"><el-input v-model="confirmation.authorizationRef" type="textarea" maxlength="500" /></el-form-item><el-checkbox v-model="confirmation.checkedAuthorization">已核对有效委托、签署人授权及门店承接条件</el-checkbox></el-form>
      <template #footer><el-button :disabled="confirmBusy" @click="confirmVisible=false">取消</el-button><el-button type="primary" :loading="confirmBusy" :disabled="!confirmation.checkedAuthorization" @click="confirmParking">确认服务并指派人员</el-button></template>
    </el-dialog>
    <el-dialog v-model="visible" class="service-dialog" top="6vh" title="录入临时合作服务预约" width="min(760px,95vw)" :close-on-click-modal="false" :close-on-press-escape="!saving" :show-close="!saving">
      <el-alert v-if="formError" :title="formError" type="error" :closable="false" />
      <el-form label-position="top" :disabled="saving || loadingOptions">
        <div class="fields">
          <el-form-item label="车辆所属合作方"><el-select v-model="form.partnerId" filterable remote :remote-method="searchParties" placeholder="搜索有效合作方" @change="selectPartner"><el-option v-for="party in options.partners" :key="party.id" :label="party.name" :value="party.id" /></el-select></el-form-item>
          <el-form-item label="服务门店"><el-select v-model="form.storeId" filterable placeholder="选择合作方适用门店"><el-option v-for="store in allowedStores" :key="store.id" :label="store.name" :value="store.id" /></el-select></el-form-item>
          <el-form-item label="车辆库"><VehicleLibrarySelect v-model="selectedVehicleId" :store="form.storeId" @change="selectLibraryVehicle" /></el-form-item><el-form-item label="车辆名称"><el-input v-model="form.vehicleName" readonly /></el-form-item>
          <el-form-item label="车牌（现场核验）"><el-input v-model="form.licensePlate" readonly /></el-form-item>
          <el-form-item label="房车类型"><el-input :model-value="getVehicleTypeLabel(form.vehicleType)" readonly /></el-form-item>
          <el-form-item label="外部订单号（选填）"><el-input v-model="form.externalOrderNo" maxlength="120" /></el-form-item>
          <el-form-item label="联系人"><el-input v-model="form.contactName" maxlength="60" /></el-form-item>
          <el-form-item label="联系电话"><el-input v-model="form.contactPhone" maxlength="11" /></el-form-item>
          <el-form-item label="预计开始（北京时间）"><el-date-picker v-model="form.expectedStartAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss+08:00" /></el-form-item>
          <el-form-item label="预计结束（选填，不用于收费）"><el-date-picker v-model="form.expectedEndAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss+08:00" /></el-form-item>
        </div>
        <el-form-item label="服务项目"><el-checkbox-group v-model="form.services"><el-checkbox value="pickup">取车交付</el-checkbox><el-checkbox value="return">还车接收</el-checkbox><el-checkbox value="parking">停车</el-checkbox></el-checkbox-group></el-form-item>
        <el-form-item label="平台已审核合作方报价"><el-select v-model="form.quoteId" filterable placeholder="请选择已审核通过的报价"><el-option v-for="quote in availableQuotes" :key="quote.id" :label="`${quote.serviceName} · ${(quote.priceCents/100).toFixed(2)}元/${pricingUnitLabels[quote.pricingUnit] || quote.pricingUnit} · 第${quote.version}版`" :value="quote.id" /></el-select><span class="field-help">只有平台审核通过且适用于所选门店的报价才能创建新订单。</span></el-form-item>
        <el-form-item label="付款责任方"><el-radio-group v-model="payerKind"><el-radio value="partner">选择合作方</el-radio><el-radio value="other">其他（手动输入）</el-radio></el-radio-group></el-form-item>
        <el-form-item v-if="payerKind==='partner'" label="付款合作方"><el-select v-model="payerPartnerId" filterable remote :remote-method="searchParties" placeholder="选择付款合作方"><el-option v-for="party in payerPartners" :key="party.id" :label="`${party.name}（${party.partnerNo}）`" :value="party.id" /></el-select></el-form-item>
        <el-form-item v-else label="其他付款方名称"><el-input v-model="payerName" maxlength="120" placeholder="仅记录本单付款责任方，不创建合作方账号" /></el-form-item>
        <el-form-item label="备注"><el-input v-model="form.remark" type="textarea" maxlength="1000" /></el-form-item>
      </el-form>
      <p>请从车辆库选择所属门店车辆并核对车牌。创建预约不产生租金、押金或停车应收。</p>
      <template #footer><el-button :disabled="saving" @click="visible=false">取消</el-button><el-button type="primary" :loading="saving" :disabled="loadingOptions" @click="save">提交预约</el-button></template>
    </el-dialog>
  </section>
  </el-config-provider>
</template>
<script setup lang="ts">
import VehicleLibrarySelect from '@/modules/vehicles/components/VehicleLibrarySelect.vue'
import type { AdminVehicleRecord } from '@/api/types/vehicles'
const selectedVehicleId = ref('')
function selectLibraryVehicle(vehicle: AdminVehicleRecord | undefined) { form.value.vehicleName = vehicle?.name || ''; form.value.licensePlate = vehicle?.licensePlate || ''; form.value.vehicleType = vehicle?.vehicleType || '' }

import { computed,onMounted,ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import CooperationParkingPanel from './CooperationParkingPanel.vue'
import { confirmCooperationParking,confirmCooperationHandover } from '../../api/cooperation'
import { getVehicleTypeLabel } from '../../shared/vehicle-types'
import { changeCooperationServiceStatus,createCooperationService,fetchCooperationServiceOptions,listCooperationServices,type CooperationServiceInput,type CooperationServiceOptions,type CooperationServiceOrder } from '../../api/cooperation'
import { cooperationManagementEnabled } from '../../config/business-features'
const enabled=cooperationManagementEnabled
const parkingEnabled=enabled&&import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED==='true'
const parkingPanel=ref<InstanceType<typeof CooperationParkingPanel>|null>(null),confirmVisible=ref(false),confirmBusy=ref(false),confirmError=ref(''),confirmRow=ref<CooperationServiceOrder|null>(null)
const confirmation=ref({signerPhone:'',assigneePhone:'',authorizationRef:'',checkedAuthorization:false})
function openConfirmation(row:CooperationServiceOrder){confirmRow.value=row;confirmation.value={signerPhone:row.contactPhone,assigneePhone:'',authorizationRef:'',checkedAuthorization:false};confirmError.value='';confirmVisible.value=true}
const canConfirm=(row:CooperationServiceOrder)=>row.services.length===1&&row.services[0]==='parking'||row.services.length===2&&row.services.includes('pickup')&&row.services.includes('return')
async function confirmParking(){if(!confirmRow.value||!confirmation.value.checkedAuthorization||confirmBusy.value)return;confirmBusy.value=true;confirmError.value='';try{const submit=confirmRow.value.services.includes('parking')?confirmCooperationParking:confirmCooperationHandover;await submit(confirmRow.value.id,{...confirmation.value,checkedAuthorization:true,expectedVersion:confirmRow.value.version});confirmVisible.value=false;await load();await parkingPanel.value?.load()}catch(e){confirmError.value=e instanceof Error?e.message:'确认失败'}finally{confirmBusy.value=false}}
const items=ref<CooperationServiceOrder[]>([]),total=ref(0),page=ref(1),keyword=ref(''),busy=ref(false),error=ref(''),visible=ref(false),saving=ref(false),formError=ref(''),loadingOptions=ref(false)
const options=ref<CooperationServiceOptions>({partners:[],quotes:[],stores:[]})
const payerKind=ref<'partner'|'other'>('partner'),payerPartnerId=ref(''),payerName=ref('')
const blank=():CooperationServiceInput=>({requestId:crypto.randomUUID(),partnerId:'',quoteId:'',storeId:'',externalOrderNo:'',vehicleName:'',licensePlate:'',vehicleType:'',contactName:'',contactPhone:'',services:['parking'],expectedStartAt:'',expectedEndAt:null,payer:{kind:'partner',partnerId:''},remark:''})
const form=ref(blank())
const stores=computed(()=>options.value.stores)
const allowedStores=computed(()=>stores.value.filter(store=>options.value.partners.find(p=>p.id===form.value.partnerId)?.storeIds.includes(store.id)))
const payerPartners=computed(()=>options.value.partners.filter(p=>p.storeIds.includes(form.value.storeId)))
const availableQuotes=computed(()=>options.value.quotes.filter(quote=>quote.partnerId===form.value.partnerId&&quote.storeIds.includes(form.value.storeId)&&quote.serviceCode===(form.value.services.includes('handover')?'handover':'parking')))
const pricingUnitLabels:Record<string,string>={per_service:'次',per_day:'天',per_hour:'小时',per_item:'件',fixed:'固定价'}
const serviceLabels:Record<string,string>={pickup:'取车交付',return:'还车接收',parking:'停车'}
const statusLabels:Record<string,string>={pending:'待确认',rejected:'已驳回',withdrawn:'已撤回',confirmed:'已确认',in_progress:'履约中',completed:'验收完成'}
const beijing=(value:string)=>new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value))
async function load(){if(!enabled)return;busy.value=true;error.value='';try{const result=await listCooperationServices(keyword.value,page.value);items.value=result.items;total.value=result.total}catch(e){error.value=e instanceof Error?e.message:'加载失败'}finally{busy.value=false}}
function search(){page.value=1;void load()}
let searchVersion=0
async function searchParties(value:string){const version=++searchVersion;try{const result=await fetchCooperationServiceOptions(value);if(version===searchVersion){const retained=options.value.partners.filter(p=>p.id===form.value.partnerId||p.id===payerPartnerId.value);options.value={...result,partners:[...new Map([...retained,...result.partners].map(p=>[p.id,p])).values()]}}}catch(e){if(version===searchVersion)formError.value=e instanceof Error?e.message:'合作方加载失败'}}
function selectPartner(){if(!allowedStores.value.some(s=>s.id===form.value.storeId))form.value.storeId='';form.value.quoteId='';if(!payerPartnerId.value)payerPartnerId.value=form.value.partnerId}
async function open(){selectedVehicleId.value='';form.value=blank();payerKind.value='partner';payerPartnerId.value='';payerName.value='';formError.value='';visible.value=true;loadingOptions.value=true;try{options.value=await fetchCooperationServiceOptions()}catch(e){formError.value=e instanceof Error?e.message:'加载合作方、门店和收费规则失败'}finally{loadingOptions.value=false}}
async function save(){if(saving.value)return;saving.value=true;formError.value='';try{await createCooperationService({...form.value,expectedEndAt:form.value.expectedEndAt||null,payer:payerKind.value==='partner'?{kind:'partner',partnerId:payerPartnerId.value}:{kind:'other',name:payerName.value}});visible.value=false;await load()}catch(e){formError.value=e instanceof Error?e.message:'提交失败，输入已保留'}finally{saving.value=false}}
async function change(row:CooperationServiceOrder,status:'rejected'|'withdrawn'){try{const result=await ElMessageBox.prompt(`请说明${status==='rejected'?'驳回':'撤回'}预约的原因`,'处理预约',{inputValidator:v=>Boolean(v&&v.trim().length>=5)||'请至少填写5字',confirmButtonText:'确认',cancelButtonText:'取消'});busy.value=true;await changeCooperationServiceStatus(row.id,row.version,status,result.value);await load()}catch(e){if(e!=='cancel'&&e!=='close')error.value=e instanceof Error?e.message:'操作失败'}finally{busy.value=false}}
onMounted(load)
</script>
<style scoped>.service-page{padding:24px}.toolbar{display:flex;gap:12px;margin:20px 0}.toolbar .el-input{max-width:360px}.fields{display:grid;grid-template-columns:1fr 1fr;gap:0 20px}.el-pagination{margin-top:20px}:deep(.service-dialog .el-dialog__body){max-height:calc(82vh - 140px);overflow-y:auto;padding-right:8px}@media(max-width:640px){.fields{grid-template-columns:1fr}.toolbar{flex-wrap:wrap}}</style>

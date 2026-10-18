<template>
  <el-config-provider :locale="zhCn">
  <section class="service-page">
    <h1>合作服务预约</h1>
    <el-alert title="先选择订单，车辆与车辆来源自动带出。外部订单为平台应收，平台订单为合作门店应付；实际金额以服务完成后的结算为准。" type="info" :closable="false" />
    <el-alert v-if="!enabled" title="合作业务尚未启用" type="warning" :closable="false" />
    <template v-else>
      <el-alert v-if="error" :title="error" type="error" :closable="false" />
      <div class="toolbar"><el-input v-model="keyword" placeholder="服务单号、车牌或外部订单号" @keyup.enter="search" /><el-button :disabled="busy" @click="search">查询</el-button><el-button type="primary" @click="open">录入服务预约</el-button></div>
      <el-table :data="items" v-loading="busy">
        <el-table-column prop="serviceNo" label="服务单号" min-width="220" />
        <el-table-column prop="partnerSnapshot.name" label="合作方" min-width="140" />
        <el-table-column prop="licensePlate" label="车辆" min-width="110" />
        <el-table-column label="服务项目" min-width="150"><template #default="{row}">{{ (row.services || []).map((value:string)=>serviceLabels[value] || value).join('、') }}</template></el-table-column>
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
          <el-form-item label="订单来源"><el-radio-group v-model="orderType" @change="resetOrderSource"><el-radio value="platform">平台订单</el-radio><el-radio value="external">外部订单</el-radio></el-radio-group></el-form-item>
          <el-form-item v-if="orderType==='platform'" label="关联平台订单" data-testid="appointment-order"><el-select v-model="selectedOrderId" filterable remote :remote-method="searchOrders" clearable placeholder="搜索平台订单号" @change="selectOrder"><el-option v-for="order in options.orders || []" :key="order.id" :label="order.orderNo" :value="order.id" /></el-select></el-form-item>
          <el-form-item v-else label="外部订单号"><el-input v-model="form.externalOrderNo" maxlength="120" placeholder="填写合作商侧订单号" /></el-form-item>
          <el-form-item label="服务门店"><el-select v-if="orderType==='external'" v-model="form.storeId" filterable placeholder="选择实际服务门店"><el-option v-for="store in options.stores" :key="store.id" :label="store.name" :value="store.id" /></el-select><el-input v-else :model-value="options.stores.find(store=>store.id===form.storeId)?.name || form.storeId" readonly /></el-form-item>
          <el-form-item v-if="orderType==='external'" label="车辆"><VehicleLibrarySelect v-model="selectedVehicleId" :store="form.storeId" :allowed-source-types="['partner','agency']" @change="selectLibraryVehicle" /></el-form-item>
          <el-form-item label="车辆名称"><el-input v-model="form.vehicleName" aria-label="车辆名称" readonly /></el-form-item>
          <el-form-item label="车辆来源"><span>{{ selectedVehicleSourceName || (orderType==='external' ? '选择车辆后自动带出' : '选择平台订单后自动带出') }}</span></el-form-item>
          <el-form-item label="车牌（现场核验）"><el-input v-model="form.licensePlate" readonly /></el-form-item>
          <el-form-item label="房车类型"><el-input :model-value="getVehicleTypeLabel(form.vehicleType)" readonly /></el-form-item>
          <el-form-item label="联系人"><el-input v-model="form.contactName" readonly /></el-form-item>
          <el-form-item label="联系电话"><el-input v-model="form.contactPhone" readonly /></el-form-item>
          <el-form-item label="预计开始（北京时间）"><el-date-picker v-model="form.expectedStartAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss+08:00" /></el-form-item>
          <el-form-item label="预计结束（选填，不用于收费）"><el-date-picker v-model="form.expectedEndAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss+08:00" /></el-form-item>
        </div>
        <el-form-item label="服务项目"><el-radio-group v-model="serviceCode"><el-radio v-for="item in appointmentServices" :key="item.id" :value="item.serviceCode">{{ item.name }}</el-radio></el-radio-group><p v-if="!appointmentServices.length">平台服务目录暂无可预约项目</p></el-form-item>
        <el-alert v-if="orderType==='external' && form.vehicleId" title="平台应收：该外部订单车辆的合作商或代理商承担服务费用" type="info" :closable="false" />
        <el-alert v-if="orderType==='platform' && selectedOrder" title="合作门店应付：平台订单由服务门店执行并由平台结算" type="info" :closable="false" />
        <el-form-item label="备注"><el-input v-model="form.remark" type="textarea" maxlength="1000" /></el-form-item>
      </el-form>
      <p>请核对订单带出的车辆、来源和服务门店；预约不等于履约完成。</p>
      <template #footer><el-button :disabled="saving" @click="visible=false">取消</el-button><el-button type="primary" :loading="saving" :disabled="loadingOptions || !form.vehicleId || !form.storeId || !serviceCode || (orderType==='platform' ? !selectedOrder : !form.externalOrderNo)" @click="save">提交预约</el-button></template>
    </el-dialog>
  </section>
  </el-config-provider>
</template>
<script setup lang="ts">
import { computed,onMounted,ref } from 'vue'
import { listServiceCatalog, type ServiceCatalogItem } from '../../api/service-catalog'
import { createOrderCooperationService, type CooperationAppointmentOrder } from '../../api/cooperation'
import VehicleLibrarySelect from '@/modules/vehicles/components/VehicleLibrarySelect.vue'
import type { AdminVehicleRecord } from '@/api/types/vehicles'
import { ElMessageBox } from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import CooperationParkingPanel from './CooperationParkingPanel.vue'
import { confirmCooperationParking,confirmCooperationHandover } from '../../api/cooperation'
import { getVehicleTypeLabel } from '../../shared/vehicle-types'
import { changeCooperationServiceStatus,fetchCooperationServiceOptions,listCooperationServices,type CooperationServiceInput,type CooperationServiceOptions,type CooperationServiceOrder } from '../../api/cooperation'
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
const selectedOrderId=ref(''), serviceCode=ref(''), catalog=ref<ServiceCatalogItem[]>([]), orderType=ref<'platform'|'external'>('platform'), selectedVehicleId=ref(''), selectedVehicleSourceName=ref('')
const selectedOrder=computed(()=>options.value.orders?.find(order=>order.id===selectedOrderId.value))
const appointmentServices=computed(()=>catalog.value.filter(item=>item.status==='active' && item.supportedFlows?.includes('appointment')))
const blank=():CooperationServiceInput=>({requestId:crypto.randomUUID(),partnerId:'',quoteId:'',storeId:'',externalOrderNo:'',vehicleName:'',licensePlate:'',vehicleType:'',contactName:'',contactPhone:'',services:['parking'],expectedStartAt:'',expectedEndAt:null,payer:{kind:'partner',partnerId:''},remark:''})
const form=ref(blank())
const serviceLabels=computed<Record<string,string>>(()=>Object.fromEntries(catalog.value.map(item=>[item.serviceCode,item.name])))
const statusLabels:Record<string,string>={pending:'待确认',rejected:'已驳回',withdrawn:'已撤回',confirmed:'已确认',in_progress:'履约中',completed:'验收完成'}
const beijing=(value:string)=>new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value))
async function load(){if(!enabled)return;busy.value=true;error.value='';try{const result=await listCooperationServices(keyword.value,page.value);items.value=result.items;total.value=result.total}catch(e){error.value=e instanceof Error?e.message:'加载失败'}finally{busy.value=false}}
function search(){page.value=1;void load()}
let searchVersion=0
async function searchOrders(value:string){const version=++searchVersion;try{const result=await fetchCooperationServiceOptions(value);if(version===searchVersion){const retained=selectedOrder.value;const orders:CooperationAppointmentOrder[]=[...(retained?[retained]:[]),...(result.orders||[])];options.value={...result,orders:[...new Map(orders.map(order=>[`${order.orderType}:${order.id}`,order])).values()]}}}catch(e){if(version===searchVersion)formError.value=e instanceof Error?e.message:'订单加载失败'}}
function sourceLabel(sourceType?: string | null, sourceOwnerId?: string | null){const owner=options.value.partners.find(partner=>partner.id===sourceOwnerId);return owner?.name || (sourceType==='agency'?'代理商车辆':sourceType==='partner'?'合作商车辆':'')}
function selectOrder(){const order=selectedOrder.value;selectedVehicleSourceName.value=sourceLabel(order?.vehicleSourceType,order?.partnerId)||order?.vehicleSourceName||'';Object.assign(form.value,{vehicleId:order?.vehicleId||'',vehicleName:order?.vehicleName||'',licensePlate:order?.licensePlate||'',vehicleType:order?.vehicleType||'',partnerId:order?.partnerId||'',storeId:order?.storeId||'',contactName:order?.contactName||'',contactPhone:order?.contactPhone||''})}
function selectLibraryVehicle(vehicle: AdminVehicleRecord | undefined){selectedVehicleSourceName.value=sourceLabel(vehicle?.sourceType,vehicle?.sourceOwnerId);Object.assign(form.value,{vehicleId:vehicle?.id||'',vehicleName:vehicle?.name||'',licensePlate:vehicle?.licensePlate||'',vehicleType:vehicle?.vehicleType||'',partnerId:vehicle?.sourceOwnerId||'',contactName:'',contactPhone:''})}
function resetOrderSource(){selectedOrderId.value='';selectedVehicleId.value='';selectedVehicleSourceName.value='';Object.assign(form.value,{orderId:undefined,vehicleId:'',vehicleName:'',licensePlate:'',vehicleType:'',partnerId:'',storeId:'',externalOrderNo:'',contactName:'',contactPhone:''})}
async function open(){++searchVersion;orderType.value='platform';selectedOrderId.value='';selectedVehicleId.value='';selectedVehicleSourceName.value='';serviceCode.value='';form.value=blank();options.value={partners:[],quotes:[],stores:[]};formError.value='';visible.value=true;loadingOptions.value=true;try{[options.value,catalog.value]=await Promise.all([fetchCooperationServiceOptions(),listServiceCatalog({status:'active'})])}catch(e){formError.value=e instanceof Error?e.message:'订单或服务目录加载失败'}finally{loadingOptions.value=false}}
async function save(){if(saving.value)return;formError.value='';if(!serviceCode.value||!form.value.expectedStartAt){formError.value='请选择服务项目并填写预计开始时间';return}if(orderType.value==='platform'&&!selectedOrder.value){formError.value='请选择平台订单';return}if(orderType.value==='external'&&(!form.value.externalOrderNo||!form.value.vehicleId)){formError.value='请填写外部订单号并选择车辆';return}if(form.value.expectedEndAt&&Date.parse(form.value.expectedEndAt)<Date.parse(form.value.expectedStartAt)){formError.value='预计结束不能早于开始';return}saving.value=true;try{await createOrderCooperationService({requestId:form.value.requestId,orderId:orderType.value==='platform'?selectedOrder.value?.id:undefined,orderType:orderType.value,externalOrderNo:orderType.value==='external'?form.value.externalOrderNo!:undefined,vehicleId:form.value.vehicleId!,storeId:form.value.storeId,serviceCode:serviceCode.value,expectedStartAt:form.value.expectedStartAt,expectedEndAt:form.value.expectedEndAt||null,remark:form.value.remark});visible.value=false;await load()}catch(e){formError.value=e instanceof Error?e.message:'提交失败，输入已保留'}finally{saving.value=false}}
async function change(row:CooperationServiceOrder,status:'rejected'|'withdrawn'){try{const result=await ElMessageBox.prompt(`请说明${status==='rejected'?'驳回':'撤回'}预约的原因`,'处理预约',{inputValidator:v=>Boolean(v&&v.trim().length>=5)||'请至少填写5字',confirmButtonText:'确认',cancelButtonText:'取消'});busy.value=true;await changeCooperationServiceStatus(row.id,row.version,status,result.value);await load()}catch(e){if(e!=='cancel'&&e!=='close')error.value=e instanceof Error?e.message:'操作失败'}finally{busy.value=false}}
onMounted(load)
</script>
<style scoped>.service-page{padding:24px}.toolbar{display:flex;gap:12px;margin:20px 0}.toolbar .el-input{max-width:360px}.fields{display:grid;grid-template-columns:1fr 1fr;gap:0 20px}.el-pagination{margin-top:20px}:deep(.service-dialog .el-dialog__body){max-height:calc(82vh - 140px);overflow-y:auto;padding-right:8px}@media(max-width:640px){.fields{grid-template-columns:1fr}.toolbar{flex-wrap:wrap}}</style>

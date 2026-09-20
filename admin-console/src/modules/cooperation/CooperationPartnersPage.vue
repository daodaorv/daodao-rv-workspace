<template>
  <section class="cooperation-page">
    <h1>合作方档案</h1><p>车辆所属合作方与订单付款责任方分别记录。手填付款名称不会自动创建合作方。</p>
    <el-alert v-if="!enabled" title="合作业务仍在开发验收，当前未启用。" type="info" :closable="false" />
    <template v-else>
      <el-alert v-if="error" :title="error" type="error" :closable="false" />
      <div class="toolbar"><el-input v-model="keyword" placeholder="名称、编号或联系电话" clearable @keyup.enter="search" /><el-button :disabled="busy" @click="search">查询</el-button><el-button type="primary" :disabled="busy" @click="edit()">录入合作方</el-button></div>
      <el-table :data="items" v-loading="busy"><el-table-column prop="partnerNo" label="编号" min-width="180" /><el-table-column prop="name" label="合作方" min-width="160" /><el-table-column prop="entityName" label="结算主体" min-width="160" /><el-table-column label="联系人" min-width="160"><template #default="{row}">{{ row.contactName }} · {{ row.contactPhone }}</template></el-table-column><el-table-column label="状态" width="100"><template #default="{row}">{{ labels[row.status] }}</template></el-table-column><el-table-column label="操作" min-width="300"><template #default="{row}"><el-button size="small" @click="openProfile(row)">关联管理</el-button><el-button v-if="['draft','rejected'].includes(row.status)" size="small" @click="edit(row)">编辑</el-button><el-button v-for="next in transitions[row.status]" :key="next" size="small" :disabled="busy" @click="transition(row,next)">{{ actions[next] }}</el-button></template></el-table-column></el-table>
      <el-pagination v-model:current-page="page" :page-size="20" :total="total" layout="prev,pager,next,total" @current-change="load" />
    </template>
    <el-dialog v-model="visible" :title="editing?'编辑合作方草稿':'录入合作方'" width="min(680px,94vw)" :close-on-click-modal="false">
      <el-alert v-if="formError" :title="formError" type="error" :closable="false" />
      <el-form label-position="top" :disabled="saving">
        <el-form-item label="合作方名称"><el-input v-model="form.name" maxlength="120" /></el-form-item>
        <el-form-item label="结算主体类型"><el-radio-group v-model="form.entityType"><el-radio value="company">企业</el-radio><el-radio value="individual">个人</el-radio></el-radio-group></el-form-item>
        <el-form-item label="结算主体全称"><el-input v-model="form.entityName" maxlength="120" /></el-form-item>
        <el-form-item label="联系人"><el-input v-model="form.contactName" maxlength="60" /></el-form-item>
        <el-form-item label="联系电话"><el-input v-model="form.contactPhone" maxlength="11" /></el-form-item>
        <el-form-item label="适用门店"><el-select v-model="form.storeIds" multiple filterable><el-option v-for="store in stores" :key="store.id" :label="store.name" :value="store.id" /></el-select></el-form-item>
        <el-form-item label="备注"><el-input v-model="form.remark" type="textarea" maxlength="1000" /></el-form-item>
      </el-form>
      <template #footer><el-button :disabled="saving" @click="visible=false">取消</el-button><el-button type="primary" :loading="saving" @click="save">保存草稿</el-button></template>
    </el-dialog>
    <el-dialog v-model="profileVisible" title="合作方关联管理" width="min(760px,94vw)">
      <el-alert v-if="profileError" :title="profileError" type="error" :closable="false" />
      <template v-if="profile">
        <el-form label-position="top"><el-form-item label="业务身份"><el-checkbox-group v-model="selectedRoles"><el-checkbox v-for="item in roleOptions" :key="item.value" :label="item.value">{{ item.label }}</el-checkbox></el-checkbox-group></el-form-item>
        <el-form-item label="合作方登录账号"><el-select v-model="partnerAccountId" filterable clearable placeholder="绑定一个有效账号"><el-option v-for="user in accountOptions" :key="user.id" :label="`${user.nickname} · ${user.phone}`" :value="user.id" /></el-select><el-button @click="savePartnerAccountBinding">保存绑定</el-button></el-form-item><el-form-item label="结算账户"><el-input v-model="account.accountName" placeholder="账户名称" /><el-input v-model="account.accountNumber" placeholder="账号/收款号" /><el-select v-model="account.accountType"><el-option label="银行卡" value="bank" /><el-option label="微信" value="wechat" /><el-option label="支付宝" value="alipay" /></el-select><el-button @click="addAccount">保存账户</el-button></el-form-item>
        <el-form-item label="新增资源关联"><div class="resource-form"><el-select v-model="resource.resourceType" placeholder="资源类型" @change="loadResourceOptions"><el-option label="车辆" value="vehicle"/><el-option label="营地" value="campsite"/><el-option label="旅游产品" value="tour"/><el-option label="门店" value="store"/><el-option label="服务工单" value="service"/></el-select><el-select v-if="resourceOptions.length" v-model="resource.resourceId" filterable clearable placeholder="选择真实资源"><el-option v-for="item in resourceOptions" :key="item.id" :label="item.label" :value="item.id" /></el-select><el-input v-else v-model="resource.resourceId" placeholder="资源编号"/><el-input v-model="resource.relationRole" placeholder="关系，如来源方/供应商"/><el-input-number v-model="resource.basisPoints" :min="0" :max="10000" placeholder="比例基点"/><el-button type="primary" @click="addResource">保存关联</el-button></div></el-form-item><el-form-item label="已关联资源"><el-table :data="profile.resourceBindings" size="small"><el-table-column prop="resourceType" label="资源类型" /><el-table-column prop="resourceId" label="资源编号" /><el-table-column prop="relationRole" label="关系" /><el-table-column prop="basisPoints" label="基础比例" /><el-table-column label="操作" width="80"><template #default="{row}"><el-button link type="danger" @click="deleteResource(row.id)">解除</el-button></template></el-table-column></el-table></el-form-item></el-form>
      </template>
      <template #footer><el-button @click="profileVisible=false">关闭</el-button><el-button type="primary" @click="saveRoles">保存身份</el-button></template>
    </el-dialog>
  </section>
</template>
<script setup lang="ts">
import { ref,onMounted } from 'vue'
import { ElMessageBox } from 'element-plus'
import { fetchStores } from '../../api/store'
import { fetchAdminUsers } from '../../api/users'
import { fetchAdminVehicles } from '../../api/vehicles'
import { fetchAdminCampsites } from '../../api/campsite'
import { fetchAdminTours } from '../../api/tour'
import { listPartners,savePartner,changePartnerStatus,getPartnerProfile,savePartnerRole,removePartnerRole,savePartnerAccount,bindPartnerAccount,savePartnerResource,removePartnerResource,type CooperationPartner,type PartnerInput,type CooperationProfile,type PartnerRole } from '../../api/cooperation'
import { listServiceWorkOrders } from '../../api/service-work-orders'
const enabled=import.meta.env.VITE_COOPERATION_MANAGEMENT_ENABLED==='true'
const items=ref<CooperationPartner[]>([]),total=ref(0),page=ref(1),keyword=ref(''),busy=ref(false),error=ref(''),visible=ref(false),saving=ref(false),formError=ref(''),editing=ref<CooperationPartner|null>(null),stores=ref<Array<{id:string;name:string}>>([])
const blank=():PartnerInput=>({name:'',entityType:'company',entityName:'',contactName:'',contactPhone:'',storeIds:[],remark:''})
const form=ref<PartnerInput>(blank())
const profileVisible=ref(false), profile=ref<CooperationProfile|null>(null), profileError=ref(''), selectedRoles=ref<PartnerRole[]>([]), account=ref({accountType:'bank',accountName:'',accountNumber:''}), partnerAccountId=ref<string|null>(null), accountOptions=ref<Array<{id:string;nickname:string;phone:string}>>([])
const resource=ref({resourceType:'vehicle',resourceId:'',relationRole:'vehicle_source',basisPoints:null as number|null})
const resourceOptions=ref<Array<{id:string;label:string}>>([])
const roleOptions:Array<{value:PartnerRole;label:string}>=[{value:'supplier',label:'供应商'},{value:'distributor',label:'分销商'},{value:'vehicle_source',label:'车辆来源方'},{value:'operator',label:'代运营方'},{value:'store',label:'合作门店'},{value:'guide',label:'导游'},{value:'route_supplier',label:'路线供应商'},{value:'service_provider',label:'服务执行方'}]
const requestId=ref('')
const labels:Record<string,string>={draft:'草稿',pending:'待审核',active:'有效',rejected:'已驳回',paused:'暂停',terminated:'终止'}
const transitions:Record<string,string[]>={draft:['pending'],rejected:['pending'],pending:['active','rejected'],active:['paused','terminated'],paused:['active','terminated'],terminated:[]}
const actions:Record<string,string>={pending:'提交审核',active:'审核通过/恢复',rejected:'驳回',paused:'暂停',terminated:'终止'}
async function load(){if(!enabled)return;busy.value=true;error.value='';try{const result=await listPartners(keyword.value,page.value);items.value=result.items;total.value=result.total}catch(e){error.value=e instanceof Error?e.message:'加载失败'}finally{busy.value=false}}
function search(){page.value=1;load()}
async function edit(partner?:CooperationPartner){requestId.value=crypto.randomUUID();editing.value=partner??null;form.value=partner?{name:partner.name,entityType:partner.entityType,entityName:partner.entityName,contactName:partner.contactName,contactPhone:partner.contactPhone,storeIds:[...partner.storeIds],remark:partner.remark}:blank();formError.value='';visible.value=true;try{stores.value=await fetchStores()}catch(e){formError.value=e instanceof Error?e.message:'门店加载失败'}}
async function save(){if(saving.value)return;saving.value=true;formError.value='';try{await savePartner(form.value,editing.value?.id,editing.value?.version,requestId.value);visible.value=false;await load()}catch(e){formError.value=e instanceof Error?e.message:'保存失败，输入已保留'}finally{saving.value=false}}
async function loadResourceOptions(){resource.value.resourceId='';resourceOptions.value=[];try{if(resource.value.resourceType==='vehicle'){const result=await fetchAdminVehicles({page:1,pageSize:100});resourceOptions.value=result.vehicles.map(item=>({id:item.id,label:`${item.licensePlate||item.id} · ${item.name||'车辆'}`}))}else if(resource.value.resourceType==='campsite'){const result=await fetchAdminCampsites({});resourceOptions.value=result.map(item=>({id:item.id,label:item.name||item.id}))}else if(resource.value.resourceType==='tour'){const result=await fetchAdminTours({});resourceOptions.value=result.map(item=>({id:item.id,label:item.title||item.id}))}else if(resource.value.resourceType==='service'){const result=await listServiceWorkOrders(1);resourceOptions.value=result.items.map(item=>({id:item.id,label:`${item.workOrderNo} · ${item.serviceType}`}))}}catch(e){profileError.value=e instanceof Error?e.message:'资源列表加载失败'}}
async function openProfile(partner:CooperationPartner){profileError.value='';profileVisible.value=true;resource.value={resourceType:'vehicle',resourceId:'',relationRole:'vehicle_source',basisPoints:null};try{const [loadedProfile,users]=await Promise.all([getPartnerProfile(partner.id),fetchAdminUsers({page:1,pageSize:100,status:'active'})]);profile.value=loadedProfile;partnerAccountId.value=loadedProfile.accountId??null;accountOptions.value=users.users.map(item=>({id:item.id,nickname:item.nickname,phone:item.phone}));selectedRoles.value=profile.value.roles.map(item=>item.role);await loadResourceOptions()}catch(e){profileError.value=e instanceof Error?e.message:'关联资料加载失败'}}
async function savePartnerAccountBinding(){if(!profile.value)return;try{await bindPartnerAccount(profile.value.id,partnerAccountId.value);profile.value=await getPartnerProfile(profile.value.id)}catch(e){profileError.value=e instanceof Error?e.message:'账号绑定失败'}}
async function saveRoles(){if(!profile.value)return;try{const old=profile.value.roles.map(item=>item.role);for(const role of roleOptions.map(item=>item.value)){if(selectedRoles.value.includes(role)&&!old.includes(role))await savePartnerRole(profile.value.id,role);if(!selectedRoles.value.includes(role)&&old.includes(role))await removePartnerRole(profile.value.id,role)};profile.value=await getPartnerProfile(profile.value.id);selectedRoles.value=profile.value.roles.map(item=>item.role)}catch(e){profileError.value=e instanceof Error?e.message:'身份保存失败'}}
async function addAccount(){if(!profile.value)return;try{await savePartnerAccount(profile.value.id,{...account.value,isDefault:true});profile.value=await getPartnerProfile(profile.value.id);account.value={accountType:'bank',accountName:'',accountNumber:''}}catch(e){profileError.value=e instanceof Error?e.message:'账户保存失败'}}
async function addResource(){if(!profile.value||!resource.value.resourceId.trim()||!resource.value.relationRole.trim()){profileError.value='请选择或填写资源编号和关系';return}try{await savePartnerResource(profile.value.id,{...resource.value,resourceId:resource.value.resourceId.trim(),relationRole:resource.value.relationRole.trim()});profile.value=await getPartnerProfile(profile.value.id);resource.value={resourceType:'vehicle',resourceId:'',relationRole:'vehicle_source',basisPoints:null};await loadResourceOptions()}catch(e){profileError.value=e instanceof Error?e.message:'资源关联失败'}}
async function deleteResource(id:string){if(!profile.value)return;try{await removePartnerResource(profile.value.id,id);profile.value=await getPartnerProfile(profile.value.id)}catch(e){profileError.value=e instanceof Error?e.message:'解除关联失败'}}
async function transition(partner:CooperationPartner,status:string){try{const result=await ElMessageBox.prompt(`将“${partner.name}”调整为${labels[status]}。有效档案不等于协议已激活或车辆可出租。请说明原因。`,'合作方状态审核',{inputValidator:value=>Boolean(value&&value.trim().length>=5)||'请至少填写5字',confirmButtonText:'确认',cancelButtonText:'取消'});busy.value=true;await changePartnerStatus(partner.id,partner.version,status,result.value);await load()}catch(e){if(e!=='cancel'&&e!=='close')error.value=e instanceof Error?e.message:'操作失败'}finally{busy.value=false}}
onMounted(load)
</script>
<style scoped>.cooperation-page{padding:24px}.toolbar{display:flex;gap:12px;margin:20px 0}.toolbar .el-input{max-width:360px}.resource-form{display:flex;gap:8px;flex-wrap:wrap;width:100%}.resource-form .el-input{max-width:180px}.el-pagination{margin-top:20px}</style>

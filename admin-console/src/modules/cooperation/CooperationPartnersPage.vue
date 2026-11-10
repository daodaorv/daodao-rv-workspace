<template>
  <section class="cooperation-page">
    <h1>合作方档案</h1><p>车辆所属合作方与订单付款责任方分别记录。手填付款名称不会自动创建合作方。</p>
      <el-alert v-if="!enabled" title="合作业务仍在开发验收，当前未启用。" type="info" :closable="false" />
      <template v-else>
      <el-alert title="资料录入顺序：合作方档案 → 业务身份与结算账户 → 车辆/营地/旅游/门店资源关联 → 合作方推广码与供应产品 → 财务资金中的分润方案。订单支付后才会按冻结快照生成分润或内部应付。" type="info" :closable="false" class="setup-help" />
      <el-alert v-if="error" :title="error" type="error" :closable="false" />
      <div class="toolbar"><el-input v-model="keyword" placeholder="名称、编号或联系电话" clearable @keyup.enter="search" /><el-button :disabled="busy" @click="search">查询</el-button><el-button type="primary" :disabled="busy" @click="edit()">录入合作方</el-button></div>
      <el-table :data="items" v-loading="busy"><el-table-column prop="partnerNo" label="编号" min-width="180" /><el-table-column prop="name" label="合作方" min-width="160" /><el-table-column prop="entityName" label="结算主体" min-width="160" /><el-table-column label="联系人" min-width="160"><template #default="{row}">{{ row.contactName }} · {{ row.contactPhone }}</template></el-table-column><el-table-column label="状态" width="100"><template #default="{row}">{{ labels[row.status] }}</template></el-table-column><el-table-column label="操作" min-width="380"><template #default="{row}"><el-button size="small" @click="openProfile(row)">查看详情</el-button><el-button v-if="['draft','rejected'].includes(row.status)" size="small" @click="edit(row)">编辑</el-button><el-button v-if="['draft','rejected'].includes(row.status)" size="small" type="danger" plain :disabled="busy" @click="removePartner(row)">删除</el-button><el-button v-for="next in transitions[row.status]" :key="next" size="small" :disabled="busy" @click="transition(row,next)">{{ actionLabel(row.status,next) }}</el-button></template></el-table-column></el-table>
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
        <el-form-item label="适用门店范围"><el-radio-group v-model="form.storeScopeMode"><el-radio value="all_stores">全部门店</el-radio><el-radio value="selected_stores">指定门店</el-radio></el-radio-group><el-select v-if="form.storeScopeMode==='selected_stores'" v-model="form.storeIds" multiple filterable><el-option v-for="store in stores" :key="store.id" :label="store.name" :value="store.id" /></el-select></el-form-item>
        <el-form-item label="备注"><el-input v-model="form.remark" type="textarea" maxlength="1000" /></el-form-item>
      </el-form>
      <template #footer><el-button :disabled="saving" @click="visible=false">取消</el-button><el-button type="primary" :loading="saving" @click="save">保存草稿</el-button></template>
    </el-dialog>
    <el-dialog v-model="profileVisible" title="合作方详情" width="min(1280px,96vw)" top="4vh" :close-on-click-modal="false">
      <el-alert v-if="profileError" :title="profileError" type="error" :closable="false" />
      <template v-if="profile">
        <h2 class="profile-title">{{ profile.name }}<small>（{{ profile.partnerNo }}）</small></h2>
        <el-tabs v-model="profileTab" class="profile-tabs">
          <el-tab-pane label="基本资料与合作范围" name="basic" />
          <el-tab-pane label="身份与账号" name="identity" />
          <el-tab-pane label="车辆与经营" name="vehicles" />
          <el-tab-pane label="服务能力与供应产品" name="services" />
          <el-tab-pane label="结算账户" name="accounts" />
          <el-tab-pane label="分润与渠道" name="earnings" />
        </el-tabs>
        <section v-show="profileTab==='basic'" data-profile-section="basic">
          <el-descriptions :column="2" border><el-descriptions-item label="结算主体">{{ profile.entityName }}</el-descriptions-item><el-descriptions-item label="主体类型">{{ profile.entityType==='company'?'企业':'个人' }}</el-descriptions-item><el-descriptions-item label="联系人">{{ profile.contactName }}</el-descriptions-item><el-descriptions-item label="联系电话">{{ profile.contactPhone }}</el-descriptions-item><el-descriptions-item label="状态">{{ labels[profile.status] || profile.status }}</el-descriptions-item><el-descriptions-item label="适用门店范围">{{ profile.storeScopeMode==='all_stores'?'全部门店':profile.storeIds.map(id=>stores.find(store=>store.id===id)?.name||id).join('、') || '未指定门店' }}</el-descriptions-item><el-descriptions-item label="备注">{{ profile.remark || '无' }}</el-descriptions-item></el-descriptions><el-form-item label="归属门店"><el-table :data="profile.ownedStores || []" size="small" empty-text="暂无归属门店"><el-table-column prop="name" label="门店" /><el-table-column prop="cityName" label="城市" /><el-table-column prop="storeType" label="类型" /><el-table-column label="异地还车"><template #default="{row}">{{ row.supportsCrossStoreReturn ? '支持' : '不支持' }}</template></el-table-column><el-table-column prop="status" label="状态" /></el-table></el-form-item>
        </section>
        <section v-show="profileTab==='identity'" data-profile-section="identity">
          <el-form label-position="top"><el-form-item label="业务身份"><el-checkbox-group v-model="selectedRoles"><el-checkbox v-for="item in roleOptions" :key="item.value" :value="item.value">{{ item.label }}</el-checkbox></el-checkbox-group></el-form-item>
        <el-form-item label="合作方登录账号">
            <el-alert title="登录账号仅用于合作方登录PC管理端及权限授权，登录授权与银行结算无关。合作商分润通过银行转账。" type="info" :closable="false" />
            <el-alert v-if="accountBindingError" :title="accountBindingError" type="error" :closable="false" />
            <div class="account-binding-form">
              <el-select v-model="selectedAccountIds" multiple filterable remote :remote-method="searchAccountOptions" :loading="accountOptionsLoading" :disabled="accountBindingBusy" placeholder="搜索昵称或手机号，多选登录账号">
                <el-option v-for="user in accountOptions" :key="user.id" :label="`${user.nickname} · ${user.phone}`" :value="user.id" :disabled="user.status!=='active'||Boolean(user.boundPartnerId&&user.boundPartnerId!==profile.id)" />
              </el-select>
              <el-button :loading="accountBindingBusy" :disabled="accountOptionsLoading" @click="savePartnerAccountBinding">批量保存绑定</el-button>
              <el-button :disabled="accountOptionsLoading||accountBindingBusy" @click="searchAccountOptions(accountOptionsKeyword)">刷新候选</el-button>
            </div>
            <el-pagination :current-page="accountOptionsPage" :page-size="20" :total="accountOptionsTotal" :disabled="accountOptionsLoading||accountBindingBusy" layout="prev,pager,next,total" @current-change="changeAccountOptionsPage" />
            <el-table :data="accountBindings" size="small" empty-text="尚未绑定登录账号">
              <el-table-column prop="account.nickname" label="昵称" /><el-table-column prop="account.phone" label="手机号" />
              <el-table-column label="账号状态"><template #default="{row}">{{ row.account.status==='active'?'正常':'已停用' }}</template></el-table-column>
              <el-table-column label="授权状态"><template #default="{row}">{{ row.status==='active'?'已启用':'已停用' }}</template></el-table-column>
              <el-table-column label="操作" width="160"><template #default="{row}"><el-button link :disabled="accountBindingBusy" @click="toggleAccountBinding(row)">{{ row.status==='active'?'停用':'恢复' }}</el-button><el-button link type="danger" :disabled="accountBindingBusy" @click="removeAccountBinding(row)">删除</el-button></template></el-table-column>
            </el-table>
          </el-form-item></el-form>
        </section>
        <section v-show="profileTab==='vehicles'" data-profile-section="vehicles">
          <PartnerVehiclesPanel v-if="profileTab==='vehicles'" :partner-id="profile.id" /><el-form label-position="top"><el-form-item label="已关联车辆"><el-table :data="profile.vehicles || []" size="small" empty-text="暂无车辆"><el-table-column prop="name" label="车辆" /><el-table-column prop="licensePlate" label="车牌" /><el-table-column prop="storeName" label="所属门店" /><el-table-column prop="intakeAt" label="入库时间" /><el-table-column prop="status" label="状态" /></el-table></el-form-item></el-form>
        </section>
        <section v-show="profileTab==='services'" data-profile-section="services">
          <el-form label-position="top"><el-form-item label="合作服务能力"><div class="capability-form"><el-select v-model="capabilityCodes" multiple filterable :disabled="capabilitySaving" placeholder="多选服务项目"><el-option v-for="item in serviceCatalog" :key="item.serviceCode" :label="`${item.name}（${item.serviceCode}）`" :value="item.serviceCode" /></el-select><el-select v-model="capabilityScope" :disabled="capabilitySaving"><el-option label="全部门店" value="all_stores"/><el-option label="指定门店（沿用合作方范围）" value="selected_stores"/></el-select><el-button type="primary" :loading="capabilitySaving" :disabled="capabilityBusy" @click="saveCapability">保存能力</el-button></div><el-table :data="profile.serviceCapabilities" size="small" empty-text="尚未登记合作服务"><el-table-column prop="serviceCatalogItem.name" label="服务项目"/><el-table-column prop="serviceCatalogItem.serviceCode" label="服务编码"/><el-table-column label="门店范围"><template #default="{row}">{{ row.storeScopeMode==='all_stores'?'全部门店':'指定门店' }}</template></el-table-column><el-table-column label="状态"><template #default="{row}">{{ row.status==='active'?'已启用':'已停用' }}</template></el-table-column><el-table-column label="操作" width="160"><template #default="{row}"><el-button link :disabled="capabilityBusy" @click="toggleCapability(row)">{{ row.status==='active'?'停用':'启用' }}</el-button><el-button link type="danger" :disabled="capabilityBusy" @click="removeCapability(row.id)">删除</el-button></template></el-table-column></el-table></el-form-item><el-form-item label="合作方服务报价"><div class="quote-form"><el-select v-model="quoteForm.serviceCode" filterable placeholder="选择服务项目"><el-option v-for="item in quoteServiceCatalog" :key="item.serviceCode" :label="`${item.name}（${item.serviceCode}）`" :value="item.serviceCode" /></el-select><el-select v-model="quoteForm.storeScopeMode"><el-option label="全部门店" value="all_stores"/><el-option label="指定门店" value="selected_stores"/></el-select><el-select v-if="quoteForm.storeScopeMode==='selected_stores'" v-model="quoteForm.storeIds" multiple filterable placeholder="选择适用门店"><el-option v-for="store in stores" :key="store.id" :label="store.name" :value="store.id" /></el-select><el-input-number v-model="quoteForm.priceCents" :min="0" :precision="0" placeholder="报价（分）"/><el-select v-model="quoteForm.pricingUnit"><el-option label="每次服务" value="per_service"/><el-option label="每天" value="per_day"/><el-option label="每小时" value="per_hour"/><el-option label="每件" value="per_item"/><el-option label="固定价" value="fixed"/></el-select><el-button type="primary" @click="saveQuote">保存报价草稿</el-button></div><el-alert title="整备使用固定套餐任务，不参与合作方服务报价。其他服务报价必须经平台审核通过后，才允许用于新订单。" type="warning" :closable="false"/><el-table :data="profile.serviceQuotes || []" size="small" empty-text="尚未登记合作方报价"><el-table-column label="服务项目"><template #default="{row}">{{ row.serviceCatalogItem.name }}（{{ row.serviceCatalogItem.serviceCode }}）</template></el-table-column><el-table-column label="报价"><template #default="{row}">{{ (row.priceCents/100).toFixed(2) }} 元 / {{ pricingUnitLabels[row.pricingUnit] }}</template></el-table-column><el-table-column label="适用门店"><template #default="{row}">{{ row.storeScopeMode==='all_stores'?'全部门店':row.storeIdsSnapshot.length+'家指定门店' }}</template></el-table-column><el-table-column label="状态"><template #default="{row}">{{ quoteStatusLabels[row.status] || row.status }}</template></el-table-column><el-table-column label="操作" width="180"><template #default="{row}"><el-button v-if="['draft','pending_review','rejected'].includes(row.status)" link type="success" @click="reviewQuote(row.id,'approve')">审核通过</el-button><el-button v-if="['draft','pending_review','rejected'].includes(row.status)" link type="danger" @click="reviewQuote(row.id,'reject')">驳回</el-button></template></el-table-column></el-table></el-form-item></el-form>
        </section>
        <section v-show="profileTab==='accounts'" data-profile-section="accounts">
          <el-form label-position="top"><el-form-item :label="editingAccountId ? '编辑结算账户' : '新增结算账户'"><div class="account-form"><el-select v-model="account.accountType"><el-option label="银行卡" value="bank" /></el-select><el-input v-model="account.accountName" placeholder="账户名称" /><el-input v-if="account.accountType==='bank'" v-model="account.bankName" placeholder="开户行" /><el-input v-model="account.accountNumber" placeholder="银行卡号" /><el-checkbox v-model="account.isDefault">设为默认</el-checkbox><el-button @click="saveAccount">{{ editingAccountId ? '保存修改' : '保存账户' }}</el-button><el-button v-if="editingAccountId" @click="resetAccountForm">取消编辑</el-button></div></el-form-item><el-table v-if="profile.settlementAccounts.length" :data="profile.settlementAccounts" size="small"><el-table-column label="类型"><template #default="{row}">{{ accountTypeLabels[row.accountType] || row.accountType }}</template></el-table-column><el-table-column prop="accountName" label="账户名称"/><el-table-column prop="bankName" label="开户行"/><el-table-column prop="accountNumber" label="账号（脱敏）"/><el-table-column label="默认"><template #default="{row}">{{ row.isDefault ? '是' : '否' }}</template></el-table-column><el-table-column label="操作" width="140"><template #default="{row}"><el-button v-if="row.accountType==='bank'" link @click="editAccount(row)">编辑</el-button><span v-else>历史账户仅展示</span><el-button v-if="row.accountType==='bank'" link type="danger" @click="removeAccount(row.id)">停用</el-button></template></el-table-column></el-table>
        </el-form>
        </section>
        <section v-show="profileTab==='earnings'" data-profile-section="earnings">
          <el-alert title="车辆来源分成在下方维护；经营关系在车辆与经营中管理。合作方推广码在渠道管理维护，分润方案在财务资金中配置，订单按冻结快照结算。" type="info" :closable="false" /><el-form label-position="top"><el-form-item label="新增资源关联"><p>请统一从车辆库修改来源；此处维护其他资源关系，分销商为渠道身份。</p><div class="resource-form"><el-select v-model="resource.resourceType" placeholder="资源类型" @change="loadResourceOptions"><el-option label="车辆" value="vehicle"/><el-option label="营地" value="campsite"/><el-option label="旅游产品" value="tour"/><el-option label="门店" value="store"/><el-option label="服务工单" value="service"/></el-select><VehicleLibrarySelect v-if="resource.resourceType === 'vehicle'" v-model="resource.resourceId" /><el-select v-else-if="resourceOptions.length" v-model="resource.resourceId" filterable clearable placeholder="选择真实资源"><el-option v-for="item in resourceOptions" :key="item.id" :label="item.label" :value="item.id" /></el-select><el-input v-else v-model="resource.resourceId" placeholder="资源编号"/><el-select v-model="resource.relationRole" placeholder="选择已保存的关联身份"><el-option v-for="item in resourceRoleOptions" :key="item.value" :label="item.label" :value="item.value" /></el-select><el-input-number v-model="resource.basisPoints" :min="0" :max="10000" placeholder="比例基点"/><el-date-picker v-model="resource.effectiveFrom" type="datetime" value-format="YYYY-MM-DDTHH:mm:ssZ" placeholder="生效时间"/><el-date-picker v-model="resource.effectiveTo" type="datetime" value-format="YYYY-MM-DDTHH:mm:ssZ" placeholder="失效时间"/><el-button type="primary" @click="addResource">保存关联</el-button></div></el-form-item><el-form-item label="已关联资源"><el-table :data="profile.resourceBindings" size="small"><el-table-column prop="resourceType" label="资源类型" /><el-table-column prop="resourceId" label="资源编号" /><el-table-column prop="relationRole" label="关系" /><el-table-column prop="basisPoints" label="基础比例" /><el-table-column label="有效期"><template #default="{row}">{{ formatDate(row.effectiveFrom) }} - {{ formatDate(row.effectiveTo) }}</template></el-table-column><el-table-column label="操作" min-width="180"><template #default="{row}"><span v-if="row.resourceType==='vehicle' && row.relationRole==='vehicle_source'">统一从车辆库修改来源<el-button v-if="row.status==='active'" link type="primary" @click="openSourceTerms(row)">维护来源分成</el-button></span><span v-else-if="row.resourceType==='vehicle' && row.relationRole==='operator'">经营关系统一在车辆与经营管理</span><el-button v-else link type="danger" @click="deleteResource(row.id)">解除</el-button></template></el-table-column></el-table></el-form-item></el-form>
        </section>
      </template>
      <template #footer><el-button @click="profileVisible=false">关闭</el-button><el-button v-show="profileTab==='identity'" type="primary" @click="saveRoles">保存身份</el-button></template>
    </el-dialog>
    <el-dialog v-model="sourceTermsVisible" title="维护来源分成" width="min(560px,94vw)" :close-on-click-modal="false" :close-on-press-escape="!sourceTermsSaving" :show-close="!sourceTermsSaving" append-to-body>
      <el-form class="source-terms-form" label-position="top" :disabled="sourceTermsSaving">
        <p>车辆资源：{{ sourceTermsContext?.resourceId }}。仅维护现有来源关系的分成参数，车辆来源统一从车辆库修改。</p>
        <el-alert v-if="sourceTermsError" :title="sourceTermsError" type="error" :closable="false" />
        <el-form-item label="来源分成比例（基点）"><el-input-number v-model="sourceTermsForm.basisPoints" :min="0" :max="10000" :precision="0" /><small>100基点为1%；留空表示未约定比例。</small></el-form-item>
        <el-form-item label="生效时间"><el-date-picker v-model="sourceTermsForm.effectiveFrom" type="datetime" value-format="YYYY-MM-DDTHH:mm:ssZ" clearable placeholder="留空不限制开始时间" /></el-form-item>
        <el-form-item label="失效时间"><el-date-picker v-model="sourceTermsForm.effectiveTo" type="datetime" value-format="YYYY-MM-DDTHH:mm:ssZ" clearable placeholder="留空不限制结束时间" /></el-form-item>
        <el-form-item label="修改原因"><el-input v-model="sourceTermsForm.reason" type="textarea" :rows="3" :maxlength="200" show-word-limit placeholder="填写2至200字的修改原因" /></el-form-item>
      </el-form>
      <template #footer><el-button :disabled="sourceTermsSaving" @click="sourceTermsVisible=false">取消</el-button><el-button type="primary" :loading="sourceTermsSaving" @click="saveSourceTerms">保存来源分成</el-button></template>
    </el-dialog>
  </section>
</template>
<script setup lang="ts">
import VehicleLibrarySelect from '@/modules/vehicles/components/VehicleLibrarySelect.vue'
import { ref,onMounted,computed } from 'vue'
import PartnerVehiclesPanel from './components/PartnerVehiclesPanel.vue'
import { ElMessageBox } from 'element-plus'
import { fetchStores } from '../../api/store'
import { fetchAdminVehicles } from '../../api/vehicles'
import { fetchAdminCampsites } from '../../api/campsite'
import { fetchAdminTours } from '../../api/tour'
import { updatePartnerVehicleSourceTerms,type VehicleSourceTermsInput,type CooperationResourceBinding,listPartners,savePartner,deletePartner,changePartnerStatus,getPartnerProfile,savePartnerRole,removePartnerRole,savePartnerAccount,updatePartnerSettlementAccount,removePartnerSettlementAccount,listPartnerAccountOptions,listPartnerAccountBindings,savePartnerAccountBindings,changePartnerAccountBindingStatus,removePartnerAccountBinding,type CooperationAccountBinding,type CooperationAccountOption,savePartnerResource,removePartnerResource,savePartnerServiceCapabilities,changePartnerServiceCapabilityStatus,removePartnerServiceCapability,type CooperationServiceCapability,createPartnerServiceQuote,reviewPartnerServiceQuote,type CooperationPartner,type PartnerInput,type CooperationProfile,type PartnerRole,type CooperationSettlementAccount,type CooperationServiceQuote } from '../../api/cooperation'
import { listServiceCatalog, type ServiceCatalogItem } from '../../api/service-catalog'
import { listServiceWorkOrders } from '../../api/service-work-orders'
const enabled=import.meta.env.VITE_COOPERATION_MANAGEMENT_ENABLED==='true'
const profileTab=ref('basic')
const items=ref<CooperationPartner[]>([]),total=ref(0),page=ref(1),keyword=ref(''),busy=ref(false),error=ref(''),visible=ref(false),saving=ref(false),formError=ref(''),editing=ref<CooperationPartner|null>(null),stores=ref<Array<{id:string;name:string}>>([])
const blank=():PartnerInput=>({name:'',entityType:'company',entityName:'',contactName:'',contactPhone:'',storeScopeMode:'selected_stores',storeIds:[],remark:''})
const form=ref<PartnerInput>(blank())
const profileVisible=ref(false), profile=ref<CooperationProfile|null>(null), profileError=ref(''), selectedRoles=ref<PartnerRole[]>([]), account=ref({accountType:'bank' as 'bank'|'wechat'|'alipay',accountName:'',bankName:'',accountNumber:'',isDefault:true}), editingAccountId=ref<string|null>(null)
const resource=ref({resourceType:'vehicle',resourceId:'',relationRole:'vehicle_source',basisPoints:null as number|null,effectiveFrom:null as string|null,effectiveTo:null as string|null})
const resourceOptions=ref<Array<{id:string;label:string}>>([])
const sourceTermsVisible=ref(false),sourceTermsSaving=ref(false),sourceTermsError=ref('')
const sourceTermsContext=ref<{partnerId:string;bindingId:string;resourceId:string}|null>(null)
const sourceTermsForm=ref<VehicleSourceTermsInput>({basisPoints:null,effectiveFrom:null,effectiveTo:null,reason:''})
function openSourceTerms(row:CooperationResourceBinding){
  if(!profile.value||row.resourceType!=='vehicle'||row.relationRole!=='vehicle_source'||row.status!=='active')return
  sourceTermsContext.value={partnerId:profile.value.id,bindingId:row.id,resourceId:row.resourceId}
  sourceTermsForm.value={basisPoints:row.basisPoints,effectiveFrom:row.effectiveFrom,effectiveTo:row.effectiveTo,reason:''}
  sourceTermsError.value='';sourceTermsVisible.value=true
}
async function saveSourceTerms(){
  if(sourceTermsSaving.value||!sourceTermsContext.value)return
  sourceTermsError.value=''
  const {basisPoints}=sourceTermsForm.value
  const effectiveFrom=sourceTermsForm.value.effectiveFrom||null,effectiveTo=sourceTermsForm.value.effectiveTo||null,reason=sourceTermsForm.value.reason.trim()
  if(basisPoints!==null&&(!Number.isInteger(basisPoints)||basisPoints<0||basisPoints>10000)){sourceTermsError.value='比例须为0至10000的整数基点，或留空';return}
  if(reason.length<2||reason.length>200){sourceTermsError.value='修改原因须为2至200字';return}
  if((effectiveFrom&&!Number.isFinite(Date.parse(effectiveFrom)))||(effectiveTo&&!Number.isFinite(Date.parse(effectiveTo)))){sourceTermsError.value='请选择有效的生效和失效时间';return}
  if(effectiveFrom&&effectiveTo&&Date.parse(effectiveFrom)>Date.parse(effectiveTo)){sourceTermsError.value='生效时间不能晚于失效时间';return}
  const context={...sourceTermsContext.value}
  sourceTermsSaving.value=true
  try{
    await updatePartnerVehicleSourceTerms(context.partnerId,context.bindingId,{basisPoints,effectiveFrom,effectiveTo,reason})
    if(profile.value?.id===context.partnerId)profile.value=await getPartnerProfile(context.partnerId)
    sourceTermsVisible.value=false
  }catch(e){sourceTermsError.value=e instanceof Error?e.message:'来源分成保存失败，输入已保留'}finally{sourceTermsSaving.value=false}
}
const serviceCatalog=ref<ServiceCatalogItem[]>([]), capabilityCodes=ref<string[]>([]), capabilitySaving=ref(false), capabilityActionId=ref(''), capabilityScope=ref<'all_stores'|'selected_stores'>('selected_stores')
const capabilityBusy=computed(()=>capabilitySaving.value||Boolean(capabilityActionId.value))
const quoteServiceCatalog=computed(()=>serviceCatalog.value.filter(item=>item.serviceCode!=='cleaning'))
const quoteForm=ref<{serviceCode:string;storeScopeMode:'all_stores'|'selected_stores';storeIds:string[];priceCents:number;pricingUnit:CooperationServiceQuote['pricingUnit']}>({serviceCode:'',storeScopeMode:'selected_stores',storeIds:[],priceCents:0,pricingUnit:'per_service'})
const quoteStatusLabels:Record<string,string>={draft:'草稿',pending_review:'待平台审核',approved:'已审核通过',rejected:'已驳回',inactive:'已停用'}
const pricingUnitLabels:Record<string,string>={per_service:'次',per_day:'天',per_hour:'小时',per_item:'件',fixed:'固定价'}
const roleOptions:Array<{value:PartnerRole;label:string}>=[{value:'supplier',label:'供应商'},{value:'agency',label:'代理商'},{value:'distributor',label:'分销商'},{value:'vehicle_source',label:'车辆来源方'},{value:'operator',label:'代运营方'},{value:'store',label:'合作门店'},{value:'service_provider',label:'服务执行方'}]
const resourceTypesByRole:Record<PartnerRole,string[]>={
agency:[],supplier:['vehicle','campsite','tour','service','store'],distributor:['vehicle','campsite','tour','store'],
vehicle_source:[],operator:[],store:['store'],service_provider:['service']
}
const resourceRoleOptions=computed(()=>roleOptions.filter(item=>profile.value?.roles.some(role=>role.role===item.value&&role.status==='active')&&resourceTypesByRole[item.value].includes(resource.value.resourceType)))
const requestId=ref('')
const labels:Record<string,string>={draft:'草稿',pending:'待审核',active:'有效',rejected:'已驳回',paused:'暂停',terminated:'终止'}
const transitions:Record<string,string[]>={draft:['pending'],rejected:['pending'],pending:['active','rejected'],active:['paused','terminated'],paused:['active','terminated'],terminated:[]}
const actions:Record<string,string>={pending:'提交审核',active:'审核通过',rejected:'驳回',paused:'停用',terminated:'终止合作'}
const accountTypeLabels:Record<string,string>={bank:'银行卡',wechat:'微信',alipay:'支付宝'}
function resetAccountForm(){editingAccountId.value=null;account.value={accountType:'bank',accountName:'',bankName:'',accountNumber:'',isDefault:true}}
function editAccount(row:CooperationSettlementAccount){if(row.accountType!=='bank'){profileError.value='历史非银行卡结算账户仅保留展示，请新增银行卡用于银行转账';return}editingAccountId.value=row.id;account.value={accountType:row.accountType,accountName:row.accountName,bankName:row.bankName??'',accountNumber:'',isDefault:row.isDefault};profileError.value='编辑时请重新填写完整账号，系统不会回显原始账号'}
function formatDate(value:string|null){return value?new Date(value).toLocaleString('zh-CN'):'长期有效'}
async function load(){if(!enabled)return;busy.value=true;error.value='';try{const result=await listPartners(keyword.value,page.value);items.value=result.items;total.value=result.total}catch(e){error.value=e instanceof Error?e.message:'加载失败'}finally{busy.value=false}}
function search(){page.value=1;load()}
async function edit(partner?:CooperationPartner){requestId.value=crypto.randomUUID();editing.value=partner??null;form.value=partner?{name:partner.name,entityType:partner.entityType,entityName:partner.entityName,contactName:partner.contactName,contactPhone:partner.contactPhone,storeScopeMode:partner.storeScopeMode||'selected_stores',storeIds:[...partner.storeIds],remark:partner.remark}:blank();formError.value='';visible.value=true;try{stores.value=await fetchStores()}catch(e){formError.value=e instanceof Error?e.message:'门店加载失败'}}
async function save(){if(saving.value)return;saving.value=true;formError.value='';try{await savePartner(form.value,editing.value?.id,editing.value?.version,requestId.value);visible.value=false;await load()}catch(e){formError.value=e instanceof Error?e.message:'保存失败，输入已保留'}finally{saving.value=false}}
function actionLabel(current:string,next:string){if(next==='paused')return '停用';if(next==='terminated')return '终止合作';if(next==='active'&&current==='paused')return '恢复合作';return actions[next]||next}
async function removePartner(partner:CooperationPartner){try{await ElMessageBox.confirm(`确定删除合作方“${partner.name}”吗？仅错误录入或未进入业务链路的草稿/驳回档案可以删除。`,'删除合作方',{type:'warning',confirmButtonText:'确认删除',cancelButtonText:'取消'});busy.value=true;await deletePartner(partner.id);await load()}catch(e){if(e!=='cancel'&&e!=='close')error.value=e instanceof Error?e.message:'删除失败'}finally{busy.value=false}}
async function loadResourceOptions(){resource.value.resourceId='';resourceOptions.value=[];if(!resourceRoleOptions.value.some(item=>item.value===resource.value.relationRole))resource.value.relationRole=resourceRoleOptions.value[0]?.value??'';try{if(resource.value.resourceType==='vehicle'){const result=await fetchAdminVehicles({page:1,pageSize:50});resourceOptions.value=result.vehicles.map(item=>({id:item.id,label:`${item.licensePlate||item.id} · ${item.name||'车辆'}`}))}else if(resource.value.resourceType==='campsite'){const result=await fetchAdminCampsites({});resourceOptions.value=result.map(item=>({id:item.id,label:item.name||item.id}))}else if(resource.value.resourceType==='tour'){const result=await fetchAdminTours({});resourceOptions.value=result.map(item=>({id:item.id,label:item.title||item.id}))}else if(resource.value.resourceType==='store'){const result=await fetchStores();resourceOptions.value=result.map(item=>({id:item.id,label:item.name}))}else if(resource.value.resourceType==='service'){const result=await listServiceWorkOrders(1);resourceOptions.value=result.items.map(item=>({id:item.id,label:`${item.workOrderNo} · ${item.serviceType}`}))}}catch(e){profileError.value=e instanceof Error?e.message:'资源列表加载失败'}}
let profileRequest=0
async function openProfile(partner:CooperationPartner){
  const request=++profileRequest
  ++accountOptionsRequest;accountBindingBusy.value=false;accountOptionsLoading.value=false;accountBindingError.value=''
  selectedAccountIds.value=[];accountBindings.value=[];accountOptions.value=[];accountOptionsKeyword.value='';accountOptionsPage.value=1;accountOptionsTotal.value=0
  profileError.value='';profile.value=null;profileTab.value='basic';capabilityCodes.value=[];capabilityScope.value='selected_stores';profileVisible.value=true;resetAccountForm()
  quoteForm.value={serviceCode:'',storeScopeMode:'selected_stores',storeIds:[],priceCents:0,pricingUnit:'per_service'}
  resource.value={resourceType:'vehicle',resourceId:'',relationRole:'vehicle_source',basisPoints:null,effectiveFrom:null,effectiveTo:null}
  try{
    const [loadedProfile,storeRows]=await Promise.all([getPartnerProfile(partner.id),fetchStores()])
    if(request!==profileRequest)return
    profile.value=loadedProfile;stores.value=storeRows;selectedRoles.value=loadedProfile.roles.map(item=>item.role)
    accountBindings.value=loadedProfile.accountBindings??[]
    await Promise.all([searchAccountOptions(''),loadAccountBindings(partner.id,request),loadResourceOptions()])
  }catch(e){if(request===profileRequest)profileError.value=e instanceof Error?e.message:'关联资料加载失败'}
}
const selectedAccountIds=ref<string[]>([]), accountBindings=ref<CooperationAccountBinding[]>([]), accountOptions=ref<CooperationAccountOption[]>([])
const accountBindingBusy=ref(false),accountBindingError=ref(''),accountOptionsLoading=ref(false),accountOptionsKeyword=ref(''),accountOptionsPage=ref(1),accountOptionsTotal=ref(0)
let accountOptionsRequest=0
function isAccountContext(partnerId:string,request:number){return request===profileRequest&&profile.value?.id===partnerId&&profileVisible.value}
async function loadAccountBindings(partnerId:string,request:number){
  try{
    const bindings=await listPartnerAccountBindings(partnerId)
    if(isAccountContext(partnerId,request)){accountBindings.value=bindings;profile.value!.accountBindings=bindings}
  }catch(e){if(isAccountContext(partnerId,request))accountBindingError.value=e instanceof Error?e.message:'账号绑定列表加载失败'}
}
async function loadAccountOptions(){
  if(!profile.value)return
  const partnerId=profile.value.id,request=profileRequest,optionsRequest=++accountOptionsRequest
  accountOptionsLoading.value=true
  try{
    const result=await listPartnerAccountOptions(partnerId,{keyword:accountOptionsKeyword.value,page:accountOptionsPage.value,pageSize:20})
    if(isAccountContext(partnerId,request)&&optionsRequest===accountOptionsRequest){accountOptions.value=result.items;accountOptionsTotal.value=result.total}
  }catch(e){if(isAccountContext(partnerId,request)&&optionsRequest===accountOptionsRequest){accountOptions.value=[];accountBindingError.value=e instanceof Error?e.message:'账号候选加载失败'}}
  finally{if(isAccountContext(partnerId,request)&&optionsRequest===accountOptionsRequest)accountOptionsLoading.value=false}
}
async function searchAccountOptions(keyword:string){accountOptionsKeyword.value=keyword;accountOptionsPage.value=1;await loadAccountOptions()}
async function changeAccountOptionsPage(page:number){accountOptionsPage.value=page;await loadAccountOptions()}
async function savePartnerAccountBinding(){
  if(!profile.value||accountBindingBusy.value)return
  if(!selectedAccountIds.value.length){accountBindingError.value='请选择登录账号';return}
  const partnerId=profile.value.id,request=profileRequest,accountIds=[...selectedAccountIds.value]
  accountBindingBusy.value=true;accountBindingError.value=''
  try{
    await savePartnerAccountBindings(partnerId,accountIds)
    if(!isAccountContext(partnerId,request))return
    selectedAccountIds.value=[]
    await Promise.all([loadAccountBindings(partnerId,request),loadAccountOptions()])
  }catch(e){if(isAccountContext(partnerId,request))accountBindingError.value=e instanceof Error?e.message:'账号批量绑定失败'}
  finally{if(isAccountContext(partnerId,request))accountBindingBusy.value=false}
}
async function toggleAccountBinding(binding:CooperationAccountBinding){
  if(!profile.value||accountBindingBusy.value)return
  const partnerId=profile.value.id,request=profileRequest
  accountBindingBusy.value=true;accountBindingError.value=''
  try{
    await changePartnerAccountBindingStatus(partnerId,binding.id,binding.status==='active'?'inactive':'active')
    if(isAccountContext(partnerId,request))await loadAccountBindings(partnerId,request)
  }catch(e){if(isAccountContext(partnerId,request))accountBindingError.value=e instanceof Error?e.message:'账号授权状态更新失败'}
  finally{if(isAccountContext(partnerId,request))accountBindingBusy.value=false}
}
async function removeAccountBinding(binding:CooperationAccountBinding){
  if(!profile.value||accountBindingBusy.value)return
  const partnerId=profile.value.id,request=profileRequest
  accountBindingBusy.value=true;accountBindingError.value=''
  try{
    await ElMessageBox.confirm(`确定删除“${binding.account.nickname}（${binding.account.phone}）”的登录授权吗？该操作会解除与当前合作方的绑定。`,'删除登录授权',{type:'warning',confirmButtonText:'确认删除',cancelButtonText:'取消'})
    if(!isAccountContext(partnerId,request))return
    await removePartnerAccountBinding(partnerId,binding.id)
    if(isAccountContext(partnerId,request))await Promise.all([loadAccountBindings(partnerId,request),loadAccountOptions()])
  }catch(e){if(e!=='cancel'&&e!=='close'&&isAccountContext(partnerId,request))accountBindingError.value=e instanceof Error?e.message:'账号解绑失败'}
  finally{if(isAccountContext(partnerId,request))accountBindingBusy.value=false}
}
async function saveRoles(){if(!profile.value)return;try{const old=profile.value.roles.map(item=>item.role);for(const role of roleOptions.map(item=>item.value)){if(selectedRoles.value.includes(role)&&!old.includes(role))await savePartnerRole(profile.value.id,role);if(!selectedRoles.value.includes(role)&&old.includes(role))await removePartnerRole(profile.value.id,role)};profile.value=await getPartnerProfile(profile.value.id);selectedRoles.value=profile.value.roles.map(item=>item.role)}catch(e){profileError.value=e instanceof Error?e.message:'身份保存失败'}}
async function saveAccount(){if(!profile.value)return;if(account.value.accountType!=='bank'){profileError.value='合作方结算仅支持银行卡，请填写银行转账账户';return}try{if(editingAccountId.value)await updatePartnerSettlementAccount(profile.value.id,editingAccountId.value,account.value);else await savePartnerAccount(profile.value.id,account.value);profile.value=await getPartnerProfile(profile.value.id);resetAccountForm()}catch(e){profileError.value=e instanceof Error?e.message:'账户保存失败'}}
async function removeAccount(id:string){if(!profile.value)return;if(profile.value.settlementAccounts.find(item=>item.id===id)?.accountType!=='bank'){profileError.value='历史非银行卡结算账户仅保留展示';return}try{await removePartnerSettlementAccount(profile.value.id,id);profile.value=await getPartnerProfile(profile.value.id)}catch(e){profileError.value=e instanceof Error?e.message:'账户停用失败'}}
async function saveCapability(){
  if(capabilityBusy.value)return
  if(!profile.value||!capabilityCodes.value.length){profileError.value='请选择服务项目';return}
  const partnerId=profile.value.id, codes=[...capabilityCodes.value], storeScopeMode=capabilityScope.value
  capabilitySaving.value=true;profileError.value=''
  try{
    await savePartnerServiceCapabilities(partnerId,codes.map(serviceCode=>({serviceCode,storeScopeMode})))
    if(profile.value?.id!==partnerId)return
    capabilityCodes.value=[]
    const updated=await getPartnerProfile(partnerId)
    if(profile.value?.id===partnerId)profile.value=updated
  }catch(e){if(profile.value?.id===partnerId)profileError.value=e instanceof Error?e.message:'服务能力保存失败'}
  finally{capabilitySaving.value=false}
}
async function toggleCapability(row:CooperationServiceCapability){
  if(!profile.value||capabilityBusy.value)return
  const partnerId=profile.value.id
  capabilityActionId.value=row.id;profileError.value=''
  try{
    await changePartnerServiceCapabilityStatus(partnerId,row.id,row.status==='active'?'inactive':'active')
    const updated=await getPartnerProfile(partnerId)
    if(profile.value?.id===partnerId)profile.value=updated
  }catch(e){if(profile.value?.id===partnerId)profileError.value=e instanceof Error?e.message:'服务能力状态更新失败'}
  finally{capabilityActionId.value=''}
}
async function removeCapability(id:string){
  if(!profile.value||capabilityBusy.value)return
  const partnerId=profile.value.id
  capabilityActionId.value=id;profileError.value=''
  try{
    await ElMessageBox.confirm('确定删除该服务能力吗？删除后需重新登记；如需暂时停止服务，请使用停用。','删除服务能力',{type:'warning',confirmButtonText:'确认删除',cancelButtonText:'取消'})
    await removePartnerServiceCapability(partnerId,id)
    const updated=await getPartnerProfile(partnerId)
    if(profile.value?.id===partnerId)profile.value=updated
  }catch(e){if(e!=='cancel'&&e!=='close'&&profile.value?.id===partnerId)profileError.value=e instanceof Error?e.message:'服务能力删除失败'}
  finally{capabilityActionId.value=''}
}
async function saveQuote(){if(!profile.value||!quoteForm.value.serviceCode){profileError.value='请选择报价服务项目';return}if(quoteForm.value.serviceCode==='cleaning'){profileError.value='整备使用固定套餐任务，不参与合作方服务报价';return}if(quoteForm.value.storeScopeMode==='selected_stores'&&!quoteForm.value.storeIds.length){profileError.value='请选择报价适用门店';return}try{await createPartnerServiceQuote(profile.value.id,quoteForm.value);profile.value=await getPartnerProfile(profile.value.id);quoteForm.value={serviceCode:'',storeScopeMode:'selected_stores',storeIds:[],priceCents:0,pricingUnit:'per_service'}}catch(e){profileError.value=e instanceof Error?e.message:'报价保存失败'}}
async function reviewQuote(quoteId:string,decision:'approve'|'reject'){if(!profile.value)return;try{const result=await ElMessageBox.prompt(decision==='approve'?'请输入审核说明':'请输入驳回原因','审核合作方报价',{inputValidator:value=>Boolean(value&&value.trim().length>=2)||'至少填写2个字',confirmButtonText:'确认',cancelButtonText:'取消'});await reviewPartnerServiceQuote(profile.value.id,quoteId,decision,result.value);profile.value=await getPartnerProfile(profile.value.id)}catch(e){if(e!=='cancel'&&e!=='close')profileError.value=e instanceof Error?e.message:'报价审核失败'}}
async function addResource(){if(resource.value.resourceType==='vehicle'&&['vehicle_source','operator'].includes(resource.value.relationRole)){profileError.value=resource.value.relationRole==='operator'?'经营关系统一在车辆与经营管理':'统一从车辆库修改来源';return}if(!profile.value||!resource.value.resourceId.trim()||!resource.value.relationRole.trim()){profileError.value='请选择或填写资源编号和关系';return}if(resource.value.effectiveFrom&&resource.value.effectiveTo&&new Date(resource.value.effectiveFrom)>new Date(resource.value.effectiveTo)){profileError.value='生效时间不能晚于失效时间';return}try{await savePartnerResource(profile.value.id,{...resource.value,resourceId:resource.value.resourceId.trim(),relationRole:resource.value.relationRole.trim()});profile.value=await getPartnerProfile(profile.value.id);resource.value={resourceType:'vehicle',resourceId:'',relationRole:'vehicle_source',basisPoints:null,effectiveFrom:null,effectiveTo:null};await loadResourceOptions()}catch(e){profileError.value=e instanceof Error?e.message:'资源关联失败'}}
async function deleteResource(id:string){if(!profile.value)return;const binding=profile.value.resourceBindings.find(item=>item.id===id);if(binding?.resourceType==='vehicle'&&binding.relationRole==='vehicle_source'){profileError.value='统一从车辆库修改来源';return}try{await removePartnerResource(profile.value.id,id);profile.value=await getPartnerProfile(profile.value.id)}catch(e){profileError.value=e instanceof Error?e.message:'解除关联失败'}}
async function transition(partner:CooperationPartner,status:string){try{const result=await ElMessageBox.prompt(`将“${partner.name}”调整为${labels[status]}。有效档案不等于协议已激活或车辆可出租。请说明原因。`,'合作方状态审核',{inputValidator:value=>Boolean(value&&value.trim().length>=5)||'请至少填写5字',confirmButtonText:'确认',cancelButtonText:'取消'});busy.value=true;await changePartnerStatus(partner.id,partner.version,status,result.value);await load()}catch(e){if(e!=='cancel'&&e!=='close')error.value=e instanceof Error?e.message:'操作失败'}finally{busy.value=false}}
onMounted(async()=>{await load();try{serviceCatalog.value=await listServiceCatalog({status:'active'})}catch(e){error.value=e instanceof Error?e.message:'服务目录加载失败'}})
</script>
<style scoped>.cooperation-page{padding:24px;min-width:0;max-width:100%;overflow-x:clip}.toolbar{display:flex;gap:12px;margin:20px 0;flex-wrap:wrap}.toolbar .el-input{max-width:360px}.cooperation-page :deep(.el-table){min-width:1140px}.profile-scroll{max-height:calc(100vh - 250px);overflow:auto;min-width:0}.profile-scroll :deep(.el-table){min-width:720px}.capability-form,.quote-form,.resource-form,.account-form,.account-binding-form{display:flex;gap:8px;flex-wrap:wrap;width:100%;align-items:center}.resource-form .el-input,.account-form .el-input{max-width:180px}.el-pagination{margin-top:20px}@media (max-width:640px){.cooperation-page{padding:14px}.toolbar{margin:14px 0}.toolbar>*{max-width:100%}}</style>



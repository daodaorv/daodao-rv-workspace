<template>
  <section class="sales-page">
    <header class="page-header">
      <div>
        <h2>商城管理</h2>
        <p>按新车、二手车、寄售管理销售交易；收付款及分润统一进入财务台账。</p>
      </div>
      <el-button :loading="loading||appointmentLoading||listingLoading||leadLoading||consignmentLoading" @click="refreshWorkspace">刷新</el-button>
    </header>
    <el-alert title="当前已接入车辆销售交易登记和车源上架审核；配件库存、物流和维修服务仍未开放。" type="info" :closable="false" />
    <el-tabs v-model="workspace" class="sales-tabs">
      <el-tab-pane v-if="mallAuth.sales.read" label="销售交易" name="orders" />
      <el-tab-pane v-if="mallAuth.hasPermission('mall.listings.view')" label="车源与上架" name="listings" />
      <el-tab-pane v-if="mallAuth.hasPermission('mall.consignments.view')" label="寄售委托" name="consignment" />
      <el-tab-pane v-if="mallAuth.hasPermission('mall.leads.manage')" label="线索与看车" name="leads" />
      <el-tab-pane v-if="mallAuth.hasPermission('mall.appointments.manage')" label="看车预约" name="appointments" />
    </el-tabs>
    <section v-if="workspace==='appointments'" class="workspace-card" aria-label="看车预约">
      <el-form inline class="workspace-toolbar"><el-select v-model="appointmentStatus" clearable placeholder="预约状态"><el-option v-for="option in appointmentStatuses" :key="option.value" :label="option.label" :value="option.value"/></el-select><el-button :loading="appointmentLoading" @click="appointmentPage=1;loadAppointments()">查询 / 刷新</el-button></el-form>
      <el-table :data="appointmentRows" v-loading="appointmentLoading"><el-table-column prop="id" label="预约编号"/><el-table-column label="状态"><template #default="{row}">
          <span class="status-pill" :data-status="row.status">{{ appointmentStatuses.find(option=>option.value===row.status)?.label||row.status }}</span>
        </template></el-table-column><el-table-column prop="startsAt" label="开始时间"/><el-table-column prop="endsAt" label="结束时间"/><el-table-column label="接待操作" min-width="220"><template #default="{row}"><MallAppointmentActions :appointment="row" @changed="loadAppointments"/></template></el-table-column></el-table>
      <el-pagination v-model:current-page="appointmentPage" :page-size="20" :total="appointmentTotal" layout="prev,pager,next,total" @current-change="loadAppointments"/>
    </section>
    <section v-else-if="workspace==='listings'" class="workspace-card" aria-label="车源与上架">
      <el-form inline class="workspace-toolbar"><el-select v-model="listingStatus" clearable placeholder="上架状态"><el-option v-for="item in listingStatusOptions" :key="item.value" :label="item.label" :value="item.value"/></el-select><el-select v-model="listingType" clearable placeholder="车源类型"><el-option label="新车现车" value="new_stock"/><el-option label="新车预售" value="new_preorder"/><el-option label="二手车" value="used"/></el-select><el-button type="primary" @click="loadListings">查询</el-button><el-button v-if="mallAuth.hasPermission('mall.listings.edit')" type="primary" plain @click="listingVisible=true">新建车源</el-button></el-form>
      <el-table v-loading="listingLoading" :data="listings"><el-table-column prop="title" label="展示标题" min-width="220"/><el-table-column prop="listingType" label="类型" width="110"/><el-table-column prop="status" label="状态" width="120"/><el-table-column label="车辆关联" min-width="220"><template #default="{row}">{{ row.vehicleId || (row.brandModelProfileId ? '车型预售：'+row.brandModelProfileId : '未关联') }}</template></el-table-column><el-table-column label="操作" min-width="360"><template #default="{row}"><el-button v-if="['draft','off_shelf','published'].includes(row.status) && !row.pendingRevision && mallAuth.hasPermission('mall.listings.edit')" link @click="openRevision(row)">更新展示资料</el-button><el-button v-if="row.pendingRevision?.status==='pending_review' && mallAuth.hasPermission('mall.listings.review')" link @click="reviewRevision(row,'approved')">新版审核通过</el-button><el-button v-if="row.pendingRevision?.status==='pending_review' && mallAuth.hasPermission('mall.listings.review')" link @click="reviewRevision(row,'rejected')">驳回新版</el-button><el-button v-if="row.pendingRevision?.status==='approved' && mallAuth.hasPermission('mall.listings.publish')" link @click="publishRevision(row)">发布新版</el-button><el-button v-if="row.status==='draft' && mallAuth.hasPermission('mall.listings.edit')" link @click="listingStatusChange(row,'pending_review')">提交审核</el-button><el-button v-if="row.status==='off_shelf' && mallAuth.hasPermission('mall.listings.edit')" link @click="listingStatusChange(row,'pending_review')">重新审核</el-button><el-button v-if="row.status==='pending_review' && mallAuth.hasPermission('mall.listings.review')" link type="primary" @click="listingStatusChange(row,'approved')">审核通过</el-button><el-button v-if="row.status==='pending_review' && mallAuth.hasPermission('mall.listings.review')" link type="danger" @click="listingStatusChange(row,'draft')">驳回</el-button><el-button v-if="row.status==='approved' && mallAuth.hasPermission('mall.listings.publish')" link type="success" @click="listingStatusChange(row,'published')">上架</el-button><el-button v-if="row.status==='published' && mallAuth.hasPermission('mall.listings.publish')" link type="warning" @click="listingStatusChange(row,'off_shelf')">下架</el-button></template></el-table-column></el-table>
      <el-pagination v-model:current-page="listingPage" :page-size="20" :total="listingTotal" layout="prev,pager,next,total" @current-change="loadListings" />
    </section>
    <div v-else-if="workspace==='consignment'" class="workspace-stack">
      <section class="workspace-card" aria-label="寄售委托">
        <div class="workspace-toolbar"><el-button :loading="consignmentLoading" @click="loadConsignments">刷新</el-button></div>
        <el-table v-loading="consignmentLoading" :data="consignments"><el-table-column prop="id" label="委托编号"/><el-table-column prop="ownerAccountId" label="车主账号"/><el-table-column prop="vehicleId" label="车辆"/><el-table-column prop="status" label="状态"/><el-table-column label="结算状态"><template #default="{row}">{{ String(row.settlement?.status || '未申请') }}</template></el-table-column><el-table-column prop="createdAt" label="提交时间"/><el-table-column label="操作" min-width="520"><template #default="{row}"><el-button v-for="next in (mallAuth.hasPermission('mall.consignments.manage') ? nextMandateStatuses(row.status) : [])" :key="next.value" link @click="advanceMandate(row,next.value,next.label)">{{ next.label }}</el-button><el-button v-if="row.status==='sold' && mallAuth.hasPermission('mall.settlements.submit')" link type="primary" @click="submitSettlement(row)">申请结算</el-button><template v-if="row.status==='settlement_pending' && row.settlement?.status==='pending_review' && mallAuth.hasPermission('mall.settlements.review')">
      <el-button link type="warning" @click="reviewSettlement(row, true)">复核通过</el-button>
      <el-button link type="danger" @click="reviewSettlement(row, false)">拒绝结算复核</el-button>
    </template><VehicleIntakePanel scene="consignment" :source-id="row.id" :store-id="row.storeId" :vehicle-id="row.vehicleId" button-label="办理实车入场"/><MallConsignmentEvidence :mandate="row" @changed="loadConsignments" /></template></el-table-column></el-table><el-pagination v-model:current-page="consignmentPage" :page-size="20" :total="consignmentTotal" layout="prev,pager,next,total" @current-change="loadConsignments"/>
      </section>
      <section class="workspace-card" aria-labelledby="mall-sell-applications">
        <h3 id="mall-sell-applications">卖车申请转寄售</h3>
        <el-table :data="sellApplications"><el-table-column prop="id" label="申请编号"/><el-table-column prop="vehicleId" label="车辆"/><el-table-column prop="storeId" label="意向门店"/><el-table-column prop="status" label="状态"/><el-table-column label="操作"><template #default="{row}"><el-button v-if="!row.consignmentMandate && row.status==='submitted' && mallAuth.hasPermission('mall.consignments.manage')" link type="primary" @click="createMandateFromApplication(row)">建立寄售委托</el-button></template></el-table-column></el-table><el-pagination v-model:current-page="applicationPage" :page-size="20" :total="applicationTotal" layout="prev,pager,next,total" @current-change="loadConsignments"/>
      </section>
    </div>
    <section v-else-if="workspace==='leads'" class="workspace-card" aria-label="线索与看车">
      <div class="workspace-toolbar"><el-button :loading="leadLoading" @click="loadLeads">刷新</el-button></div>
      <el-table v-loading="leadLoading" :data="leads"><el-table-column prop="accountId" label="客户账号"/><el-table-column prop="listingId" label="车源"/><el-table-column prop="status" label="线索状态"/><el-table-column prop="message" label="客户留言"/><el-table-column prop="createdAt" label="提交时间"/><el-table-column label="接待跟进"><template #default="{row}"><MallLeadActions v-if="mallAuth.hasPermission('mall.leads.manage')" :lead="row" @changed="loadLeads" /></template></el-table-column><el-table-column label="看车预约" min-width="260"><template #default="{row}">{{ appointments.filter(item=>item.leadId===row.id).map(item=>item.startsAt).join('、') || '暂无' }}</template></el-table-column></el-table>
    </section>
    <section v-else-if="mallAuth.sales.read" class="workspace-card" aria-label="销售交易">
      <el-tabs class="sales-tabs" :model-value="query.businessType || 'all'" @update:model-value="selectBusiness">
        <el-tab-pane label="全部交易" name="all" />
        <el-tab-pane v-for="item in businessTypes" :key="item.value" :label="item.label" :name="item.value" />
      </el-tabs>
      <p class="workspace-note" v-if="query.businessType === 'consignment_sale'">寄售成交款、车主应付、平台佣金分别核算；本表金额为订单款，不代表平台收入或车主已到账。</p>
      <el-form inline class="workspace-toolbar"><el-select v-model="query.status" clearable placeholder="状态"><el-option v-for="item in statusOptions" :key="item.value" :label="item.label" :value="item.value"/></el-select><el-input v-model="query.keyword" clearable placeholder="订单号或资源编号"/><el-button type="primary" @click="search">查询</el-button><el-button type="primary" plain v-if="mallAuth.sales.manage" @click="openCreate">新建订单</el-button></el-form>
      <el-alert v-if="error" type="error" :title="error" :closable="false"/>
      <el-table v-loading="loading" :data="rows"><el-table-column prop="orderNo" label="订单号" min-width="250"/><el-table-column label="业务线" width="110"><template #default="{row}">{{ labelOf(businessTypes,row.businessType) }}</template></el-table-column><el-table-column label="金额" align="right" width="120"><template #default="{row}">¥{{ (row.totalAmountCents/100).toFixed(2) }}</template></el-table-column><el-table-column label="已支付/已退款" align="right" width="150"><template #default="{row}">¥{{ (row.paidAmountCents/100).toFixed(2) }} / ¥{{ (row.refundedAmountCents/100).toFixed(2) }}</template></el-table-column><el-table-column label="状态" width="110"><template #default="{row}">
            <span class="status-pill" :data-status="row.status">{{ labelOf(statusOptions,row.status) }}</span>
          </template></el-table-column><el-table-column label="操作" width="300"><template #default="{row}"><MallSalesFulfillmentActions v-if="mallAuth.sales.manage" :order="row" @changed="load"/>
      <el-button v-if="mallAuth.sales.complete && row.status==='delivered'" link type="primary" :disabled="completingOrder" @click="completeOrder(row)">完成销售订单</el-button>
      <el-button v-if="mallAuth.sales.manage && row.saleMode==='preorder' && !row.vehicleId && ['draft','pending_payment','paid'].includes(row.status)" link type="primary" @click="openVehicleLink(row)">关联交付车辆</el-button><el-button v-if="mallAuth.sales.manage && row.resourceId && ['draft','pending_payment','paid'].includes(row.status)" link type="primary" :disabled="!!reserving" @click="reserve(row)">锁定车辆</el-button><el-button v-if="mallAuth.sales.manage && row.status==='draft'" link @click="move(row,'pending_payment')">进入待支付</el-button><el-button v-if="mallAuth.sales.payment && ['pending_payment','paid'].includes(row.status) && row.paidAmountCents<row.totalAmountCents" link type="primary" @click="recordPayment(row)">登记支付</el-button><el-button v-if="mallAuth.sales.refund && ['pending_payment','paid','delivered','completed'].includes(row.status) && row.refundedAmountCents<row.paidAmountCents" link type="warning" @click="recordRefund(row)">登记退款</el-button><el-button v-if="mallAuth.sales.manage && ['draft','pending_payment'].includes(row.status) && row.paidAmountCents===0" link type="danger" @click="move(row,'cancelled')">取消</el-button></template></el-table-column></el-table>
      <el-pagination v-model:current-page="page" :page-size="20" :total="total" layout="prev,pager,next,total" @current-change="load" />
      <el-dialog v-if="mallAuth.sales.manage" v-model="createVisible" title="新建销售交易订单" width="620px"><el-form label-position="top" class="editor-form"><el-form-item label="业务线"><el-select v-model="form.businessType"><el-option v-for="item in businessTypes" :key="item.value" :label="item.label" :value="item.value"/></el-select></el-form-item><el-form-item label="买方账号"><MallCustomerSelect v-model="form.buyerAccountId" /></el-form-item><el-form-item v-if="form.businessType==='new_vehicle_sale'" label="成交模式"><el-radio-group v-model="form.saleMode"><el-radio label="stock">现车</el-radio><el-radio label="preorder">车型预售</el-radio></el-radio-group></el-form-item><el-form-item v-if="isVehicleSale" label="车辆库"><VehicleLibrarySelect v-if="form.saleMode==='stock' || form.businessType!=='new_vehicle_sale'" v-model="form.resourceId" /><BrandModelSelect v-else v-model="form.brandModelProfileId" /></el-form-item><el-form-item label="分销渠道码"><el-input v-model="form.channelCode" placeholder="可选，使用已配置渠道码"/></el-form-item><el-form-item label="成交金额（元）"><el-input-number v-model="form.totalYuan" :min="0" :precision="2"/></el-form-item><el-form-item label="收费项名称"><el-input v-model="form.feeName"/></el-form-item><el-alert title="车型预售不创建虚构车辆；交付车辆确定后再关联真实车辆。" type="info" :closable="false"/></el-form><template #footer><el-button @click="createVisible=false">取消</el-button><el-button type="primary" :loading="saving" @click="create">保存</el-button></template></el-dialog>
    </section>
    <el-dialog v-model="listingVisible" title="新建商城车源" width="620px"><el-form label-position="top" class="editor-form"><el-form-item label="车源类型"><el-select v-model="listingForm.listingType"><el-option label="新车现车" value="new_stock"/><el-option label="新车预售" value="new_preorder"/><el-option label="二手车" value="used"/></el-select></el-form-item><el-form-item label="展示标题"><el-input v-model="listingForm.title"/></el-form-item><el-form-item v-if="listingForm.listingType!=='new_preorder'" label="车辆库"><VehicleLibrarySelect v-model="listingForm.vehicleId" /></el-form-item><el-form-item v-else label="品牌车型"><BrandModelSelect v-model="listingForm.brandModelProfileId" /></el-form-item><el-form-item label="报价（元）"><el-input-number v-model="listingForm.quoteYuan" :min="0" :precision="2"/></el-form-item></el-form><template #footer><el-button @click="listingVisible=false">取消</el-button><el-button type="primary" @click="createListing">保存草稿</el-button></template></el-dialog>
    <el-dialog v-model="revisionVisible" title="更新展示资料" width="620px">
      <el-form label-position="top" class="editor-form">
        <el-form-item label="展示标题"><el-input v-model="revisionForm.title" maxlength="120" /></el-form-item>
        <el-form-item label="车源描述"><el-input v-model="revisionForm.description" type="textarea" /></el-form-item>
        <el-form-item label="报价（元）"><el-input-number v-model="revisionForm.quoteYuan" :min="0.01" :precision="2" /></el-form-item>
        <el-form-item label="定金（元）"><el-input-number v-model="revisionForm.depositYuan" :min="0" :precision="2" /></el-form-item>
        <el-form-item label="更新原因"><el-input v-model="revisionForm.reason" type="textarea" maxlength="300" /></el-form-item>
        <el-alert title="新版审核与发布期间原公开资料继续展示；图片及其他资料保留。" type="info" :closable="false" />
      </el-form>
      <template #footer><el-button @click="revisionVisible=false">返回</el-button><el-button type="primary" :loading="revisionSaving" @click="saveRevision">提交新版</el-button></template>
    </el-dialog>
    <el-dialog v-if="mallAuth.sales.manage" v-model="vehicleLinkVisible" title="关联预售交付车辆" width="620px">
      <el-form label-position="top" class="editor-form">
        <el-form-item label="销售订单">{{ vehicleLinkOrder?.orderNo }}</el-form-item>
        <el-form-item label="交付车辆"><VehicleLibrarySelect v-model="vehicleLinkForm.vehicleId" /></el-form-item>
        <el-form-item label="核对说明"><el-input v-model="vehicleLinkForm.reason" type="textarea" maxlength="300" placeholder="请填写车辆身份、车型及交付资料核对结果" /></el-form-item>
        <el-alert title="需选择与预售车型资料一致的车辆。保存后请锁车；换车需单独审核。" type="info" :closable="false" />
      </el-form>
      <template #footer><el-button @click="vehicleLinkVisible=false">返回</el-button><el-button type="primary" :loading="vehicleLinkSaving" @click="saveVehicleLink">确认关联</el-button></template>
    </el-dialog>
  </section>
</template>
<script setup lang="ts">
import VehicleIntakePanel from '@/modules/fulfillment/VehicleIntakePanel.vue'
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { completeSalesOrder, linkPreorderVehicle, reserveSalesVehicle, changeSalesOrderStatus, createSalesOrder, listSalesOrders, recordSalesPayment, recordSalesRefund, listConsignmentMandates, changeConsignmentMandateStatus, submitConsignmentSettlement, reviewConsignmentSettlement, listMallLeads, listMallAppointments, type SalesBusinessType, type SalesOrder, type SalesOrderStatus, type ConsignmentMandate } from '../../../api/sales-orders'
import MallLeadActions from '../components/MallLeadActions.vue'
import MallConsignmentEvidence from '../components/MallConsignmentEvidence.vue'
import MallAppointmentActions from '../components/MallAppointmentActions.vue'
import type { MallViewingAppointment } from '@/api/sales-orders'
import VehicleLibrarySelect from '@/modules/vehicles/components/VehicleLibrarySelect.vue'
import BrandModelSelect from '@/modules/vehicles/components/BrandModelSelect.vue'
import MallCustomerSelect from '../components/MallCustomerSelect.vue'
import MallSalesFulfillmentActions from '../components/MallSalesFulfillmentActions.vue'
import { nextMandateStatuses } from '../mall-mandate-actions'
import { useAuthStore } from '@/stores/auth'
import { createMallListingRevision, reviewMallListingRevision, publishMallListingRevision, listMallSellApplications, createConsignmentMandateFromSellApplication } from '../../../api/sales-orders'
import { listMallListings, createMallListing, changeMallListingStatus, type MallListing, type MallListingStatus, type MallListingType, type MallSellApplication } from '../../../api/sales-orders'
const workspace=ref('orders'), listings=ref<MallListing[]>([]), listingStatus=ref<MallListingStatus>(), listingType=ref<MallListingType>(), listingPage=ref(1), listingTotal=ref(0), listingLoading=ref(false), listingVisible=ref(false)
const appointmentRows=ref<MallViewingAppointment[]>([]),appointmentStatus=ref(''),appointmentPage=ref(1),appointmentTotal=ref(0),appointmentLoading=ref(false)
const appointmentStatuses=[{value:'requested',label:'待确认'},{value:'confirmed',label:'已确认'},{value:'completed',label:'已完成看车'},{value:'no_show',label:'未到店'},{value:'cancelled',label:'已取消'}]
const sellApplications=ref<MallSellApplication[]>([]), consignmentPage=ref(1), consignmentTotal=ref(0), applicationPage=ref(1), applicationTotal=ref(0)
async function loadAppointments(){appointmentLoading.value=true;try{const result=await listMallAppointments({status:appointmentStatus.value||undefined,page:String(appointmentPage.value),pageSize:'20'});appointmentRows.value=result.items;appointmentTotal.value=result.total}catch(e){ElMessage.error(e instanceof Error?e.message:'预约加载失败')}finally{appointmentLoading.value=false}}
const listingStatusOptions=[{value:'draft',label:'草稿'},{value:'pending_review',label:'待审核'},{value:'approved',label:'已通过'},{value:'published',label:'已上架'},{value:'off_shelf',label:'已下架'}]
const listingForm=reactive({listingType:'new_stock' as MallListingType,title:'',vehicleId:'',brandModelProfileId:'',quoteYuan:0})
const mallAuth = useAuthStore()
if (!mallAuth.sales.read) workspace.value = mallAuth.hasPermission('mall.listings.view') ? 'listings' : mallAuth.hasPermission('mall.leads.manage') ? 'leads' : mallAuth.hasPermission('mall.consignments.view') ? 'consignment' : 'appointments'
const revisionVisible = ref(false), revisionSaving = ref(false), revisionListing = ref<MallListing>()
const revisionForm = reactive({ title: '', description: '', reason: '', quoteYuan: 0, depositYuan: 0 })
function openRevision(row: MallListing) { revisionListing.value = row; revisionForm.title = row.title; revisionForm.description = String(row.publicSnapshot.description ?? ''); revisionForm.reason = ''; revisionForm.quoteYuan = (row.currentQuote?.amountCents ?? 0) / 100; revisionForm.depositYuan = (row.currentQuote?.depositCents ?? 0) / 100; revisionVisible.value = true }
async function saveRevision() {
  if (!revisionListing.value || revisionSaving.value) return
  if (!revisionForm.title.trim() || !revisionForm.reason.trim()) { ElMessage.warning('请填写展示标题及更新原因'); return }
  revisionSaving.value = true
  try {
    const expectedVersion = revisionListing.value.updatedAt
    const amountCents = Math.round(revisionForm.quoteYuan * 100), depositCents = Math.round(revisionForm.depositYuan * 100)
    if (amountCents <= 0 || depositCents > amountCents) { ElMessage.warning('报价须大于零且定金不能超过报价'); return }
    const changed = amountCents !== revisionListing.value.currentQuote?.amountCents || depositCents !== (revisionListing.value.currentQuote?.depositCents ?? 0)
    await createMallListingRevision(revisionListing.value.id, { title: revisionForm.title.trim(), publicSnapshot: { ...revisionListing.value.publicSnapshot, description: revisionForm.description }, ...(changed ? { newQuote: { amountCents, depositCents } } : {}), expectedVersion, reason: revisionForm.reason.trim() }); revisionVisible.value = false; await loadListings(); ElMessage.success('新版资料已提交，原公开版本继续展示')
  } catch(e) { ElMessage.error(e instanceof Error ? e.message : '新版提交失败') } finally { revisionSaving.value = false }
}
async function reviewRevision(row: MallListing, decision: 'approved' | 'rejected') {
  if (!row.pendingRevision) return
  try { const result = await ElMessageBox.prompt('请填写审核结果说明', decision === 'approved' ? '审核新版资料' : '驳回新版资料', { inputValidator: (value: string) => !!value?.trim() || '请填写说明' }); await reviewMallListingRevision(row.id, row.pendingRevision.id, decision, result.value.trim()); await loadListings() } catch(e) { if (e !== 'cancel' && e !== 'close') ElMessage.error(e instanceof Error ? e.message : '审核失败') }
}
async function publishRevision(row: MallListing) {
  if (!row.pendingRevision) return
  try { const result = await ElMessageBox.prompt('发布后消费者将看到新版资料，请填写发布说明', '发布新版资料', { inputValidator: (value: string) => !!value?.trim() || '请填写说明' }); await publishMallListingRevision(row.id, row.pendingRevision.id, result.value.trim()); await loadListings() } catch(e) { if (e !== 'cancel' && e !== 'close') ElMessage.error(e instanceof Error ? e.message : '发布失败') }
}
const consignments=ref<ConsignmentMandate[]>([]), consignmentLoading=ref(false), leads=ref<Array<{id:string;accountId:string;listingId?:string|null;status:string;message?:string|null;createdAt:string}>>([]), appointments=ref<Array<{id:string;leadId?:string|null;accountId:string;listingId:string;status:string;startsAt:string;endsAt:string}>>([]), leadLoading=ref(false)
async function loadListings(){listingLoading.value=true;try{const result=await listMallListings({status:listingStatus.value,listingType:listingType.value,page:String(listingPage.value),pageSize:'20'});listings.value=result.items;listingTotal.value=result.total}catch(e){error.value=e instanceof Error?e.message:'车源加载失败'}finally{listingLoading.value=false}}
async function listingStatusChange(row:MallListing,status:MallListingStatus){try{const result=await ElMessageBox.prompt('请填写审核或操作原因','车源状态更新',{confirmButtonText:'确认',cancelButtonText:'返回',inputValidator:(value:string)=>!!value?.trim()||'请填写原因'});await changeMallListingStatus(row.id,status,result.value.trim());await loadListings()}catch(e){if(e!=='cancel'&&e!=='close')error.value=e instanceof Error?e.message:'状态更新失败'}}
async function createListing(){try{await createMallListing({listingType:listingForm.listingType,title:listingForm.title,vehicleId:listingForm.vehicleId||undefined,brandModelProfileId:listingForm.brandModelProfileId||undefined,quoteAmountCents:Math.round(listingForm.quoteYuan*100),media:[],publicSnapshot:{}});listingVisible.value=false;await loadListings()}catch(e){error.value=e instanceof Error?e.message:'创建失败'}}
watch(workspace,value=>{if(value==='listings')void loadListings()})
async function loadConsignments(){consignmentLoading.value=true;try{const [mandates,applications]=await Promise.all([listConsignmentMandates({page:String(consignmentPage.value),pageSize:'20'}),listMallSellApplications({status:'submitted',page:String(applicationPage.value),pageSize:'20'})]);consignments.value=mandates.items;consignmentTotal.value=mandates.total;sellApplications.value=applications.items;applicationTotal.value=applications.total}catch(e){error.value=e instanceof Error?e.message:'寄售委托加载失败'}finally{consignmentLoading.value=false}}
async function createMandateFromApplication(row:MallSellApplication){try{const reason=window.prompt('请填写转入寄售评估的说明','已核对车况资料')?.trim();if(!reason)return;await createConsignmentMandateFromSellApplication(row.id,{storeId:row.storeId||undefined,reason});ElMessage.success('寄售委托已建立');await loadConsignments()}catch(e){error.value=e instanceof Error?e.message:'建立寄售委托失败'}}
async function advanceMandate(row:ConsignmentMandate,status:string,label:string){try{const result=await ElMessageBox.prompt('请填写核对结果或操作原因',label,{confirmButtonText:'确认',cancelButtonText:'返回',inputValidator:(value:string)=>!!value?.trim()||'请填写原因'});await changeConsignmentMandateStatus(row.id,status,result.value.trim());await loadConsignments()}catch(e){if(e!=='cancel'&&e!=='close')error.value=e instanceof Error?e.message:'寄售状态更新失败'}}
async function submitSettlement(row:ConsignmentMandate){try{const result=await ElMessageBox.prompt('填写佣金比例（基点），例如 1000 表示 10%','申请寄售结算',{inputValidator:value=>/^\d+$/.test(value)||'请输入整数基点'});const expense=window.prompt('请输入约定费用（元）','0');await submitConsignmentSettlement(row.id,{commissionPercentBps:Number(result.value),expenseCents:Math.round(Number(expense||0)*100),reason:'PC寄售结算申请'});await loadConsignments()}catch(e){if(e!=='cancel'&&e!=='close')error.value=e instanceof Error?e.message:'结算申请失败'}}
async function reviewSettlement(row: ConsignmentMandate, approved: boolean) {
  const expectedVersion = Number(row.settlement?.version)
  try {
    const result = await ElMessageBox.prompt('请填写结算复核说明（最多 300 字）', approved ? '确认复核通过' : '确认驳回结算', {
      confirmButtonText: approved ? '确认通过' : '确认驳回',
      cancelButtonText: '返回',
      inputValidator: value => {
        const length = value?.trim().length ?? 0
        return (length >= 1 && length <= 300) || '请填写 1 至 300 字的复核说明'
      }
    })
    await reviewConsignmentSettlement(row.id, { expectedVersion, approved, reason: result.value.trim() })
    ElMessage.success(approved ? '结算复核已通过' : '结算已驳回')
    await loadConsignments()
  } catch (e) {
    if (e !== 'cancel' && e !== 'close') ElMessage.error(e instanceof Error ? e.message : '结算复核失败')
  }
}
async function loadLeads(){leadLoading.value=true;try{const [leadResult,appointmentResult]=await Promise.all([listMallLeads({page:'1',pageSize:'50'}),mallAuth.hasPermission('mall.appointments.manage') ? listMallAppointments({page:'1',pageSize:'50'}) : Promise.resolve({items:[],total:0})]);leads.value=leadResult.items;appointments.value=appointmentResult.items}catch(e){error.value=e instanceof Error?e.message:'线索加载失败'}finally{leadLoading.value=false}}
watch(workspace,value=>{if(value==='appointments')void loadAppointments();if(value==='consignment')void loadConsignments();if(value==='leads')void loadLeads()})
const isVehicleSale = computed(() => true)
const businessTypes:Array<{value:SalesBusinessType;label:string}>=[{value:'new_vehicle_sale',label:'新车销售'},{value:'used_vehicle_sale',label:'二手车销售'},{value:'consignment_sale',label:'寄售成交'}]
const statusOptions:Array<{value:SalesOrderStatus;label:string}>=[{value:'draft',label:'草稿'},{value:'pending_payment',label:'待支付'},{value:'paid',label:'已支付'},{value:'delivered',label:'已交付'},{value:'completed',label:'已完成'},{value:'cancelled',label:'已取消'},{value:'refunded',label:'已退款'}]
const route = useRoute(), router = useRouter(), page = ref(1), total = ref(0)
const rows=ref<SalesOrder[]>([]),loading=ref(false),saving=ref(false),error=ref(''),createVisible=ref(false),query=reactive<{businessType?:SalesBusinessType;status?:SalesOrderStatus;keyword:string}>({keyword:''}),form=reactive({buyerAccountId:'',businessType:'new_vehicle_sale' as SalesBusinessType,resourceId:'',channelCode:'',totalYuan:0,feeName:'成交价',saleMode:'stock',brandModelProfileId:''})
const labelOf=(items:Array<{value:string;label:string}>,value:string)=>items.find(item=>item.value===value)?.label??value
async function load(){if(!mallAuth.sales.read)return;loading.value=true;error.value='';try{const result=await listSalesOrders({...query,businessType:query.businessType||undefined,status:query.status||undefined,keyword:query.keyword||undefined,page:String(page.value),pageSize:'20'});rows.value=result.items;total.value=result.total}catch(e){error.value=e instanceof Error?e.message:'销售订单加载失败'}finally{loading.value=false}}
async function create(){if(!mallAuth.sales.manage||saving.value)return;if(!(form.businessType==='new_vehicle_sale' && form.saleMode==='preorder') && !form.resourceId){ElMessage.warning('请从车辆库选择车辆');return;}saving.value=true;try{await createSalesOrder({businessType:form.businessType,buyerAccountId:form.buyerAccountId,saleMode:form.businessType==='new_vehicle_sale'?form.saleMode:'stock',brandModelProfileId:form.businessType==='new_vehicle_sale' && form.saleMode==='preorder'?form.brandModelProfileId:undefined,resourceId:form.businessType==='new_vehicle_sale' && form.saleMode==='preorder'?undefined:form.resourceId||undefined,totalAmountCents:Math.round(form.totalYuan*100),resourceSnapshot:{resourceId:form.resourceId},attributionSnapshot:form.channelCode.trim()?{channelCode:form.channelCode.trim()}:{},feeSnapshot:[{id:'sale-total',feeType:'sale_total',name:form.feeName||'成交价',amountCents:Math.round(form.totalYuan*100),excludeFromCommission:false}]});createVisible.value=false;ElMessage.success('销售订单已创建');await load()}catch(e){ElMessage.error(e instanceof Error?e.message:'销售订单创建失败')}finally{saving.value=false}}
const vehicleLinkVisible = ref(false), vehicleLinkSaving = ref(false), vehicleLinkOrder = ref<SalesOrder>()
const vehicleLinkForm = reactive({ vehicleId: '', reason: '' })
function openVehicleLink(row: SalesOrder) { if (!mallAuth.sales.manage) return; vehicleLinkOrder.value = row; vehicleLinkForm.vehicleId = ''; vehicleLinkForm.reason = ''; vehicleLinkVisible.value = true }
async function saveVehicleLink() {
  if (!mallAuth.sales.manage) return
  if (vehicleLinkSaving.value || !vehicleLinkOrder.value) return
  if (!vehicleLinkForm.vehicleId || !vehicleLinkForm.reason.trim()) { ElMessage.warning('请选择车辆并填写核对说明'); return }
  vehicleLinkSaving.value = true
  try { await linkPreorderVehicle(vehicleLinkOrder.value.id, { vehicleId: vehicleLinkForm.vehicleId, reason: vehicleLinkForm.reason.trim() }); vehicleLinkVisible.value = false; ElMessage.success('交付车辆已关联，请继续锁车'); await load() }
  catch (e) { ElMessage.error(e instanceof Error ? e.message : '关联失败，请重试') }
  finally { vehicleLinkSaving.value = false }
}
const reserving = ref('')
async function reserve(row: SalesOrder) {
  if (!mallAuth.sales.manage || reserving.value) return
  try {
    await ElMessageBox.confirm('确认锁定该订单的真实车辆？默认占用24小时，已有收款的占用需人工处理。', '锁定车辆', { confirmButtonText: '确认锁车', cancelButtonText: '返回', type: 'warning' })
    reserving.value = row.id
    const result = await reserveSalesVehicle(row.id)
    ElMessage.success(`车辆已锁定，到期时间：${new Date(result.expiresAt).toLocaleString('zh-CN')}`)
    await load()
  } catch (e) {
    if (e !== 'cancel' && e !== 'close') error.value = e instanceof Error ? e.message : '锁车失败，请刷新后重试'
  } finally { reserving.value = '' }
}
const completingOrder = ref(false)
async function completeOrder(row: SalesOrder) {
  if (!mallAuth.sales.complete || completingOrder.value || row.status !== 'delivered') return
  completingOrder.value = true
  try {
    const reference = await ElMessageBox.prompt(`订单 ${row.orderNo}，请填写完成凭证编号`, '完成销售订单', {
      confirmButtonText: '继续',
      cancelButtonText: '返回',
      inputValidator: value => {
        const length = value?.trim().length ?? 0
        return (length >= 3 && length <= 120) || '请输入 3 至 120 字的凭证编号'
      }
    })
    const remark = await ElMessageBox.prompt(`订单 ${row.orderNo}，凭证 ${reference.value.trim()}。请核对实际办理结果并填写说明。`, '确认完成销售订单', {
      confirmButtonText: '确认完成',
      cancelButtonText: '返回',
      inputValidator: value => !!value?.trim() || '请填写办理说明'
    })
    await completeSalesOrder(row.id, { reference: reference.value.trim(), evidence: { source: 'pc', remark: remark.value.trim() } })
    ElMessage.success('销售订单已完成')
    await load()
  } catch (e) {
    if (e !== 'cancel' && e !== 'close') ElMessage.error(e instanceof Error ? e.message : '完成销售订单失败')
  } finally {
    completingOrder.value = false
  }
}
async function move(row:SalesOrder,status:SalesOrderStatus){if(!mallAuth.sales.manage)return;try{await changeSalesOrderStatus(row.id,status,status==='cancelled'?'运营取消销售订单':'资料审核通过，进入待支付');ElMessage.success('状态已更新');await load()}catch(e){error.value=e instanceof Error?e.message:'状态更新失败'}}
async function recordPayment(row:SalesOrder){if(!mallAuth.sales.payment)return;try{const reference=window.prompt('请输入支付流水号');if(!reference)return;const amount=window.prompt(`请输入本次支付金额（元），剩余 ${(row.totalAmountCents-row.paidAmountCents)/100}`);if(!amount)return;await recordSalesPayment(row.id,{reference,amountCents:Math.round(Number(amount)*100),evidence:{source:'admin'}});ElMessage.success('支付已登记');await load()}catch(e){error.value=e instanceof Error?e.message:'支付登记失败'}}
async function recordRefund(row:SalesOrder){if(!mallAuth.sales.refund)return;try{const reference=window.prompt('请输入退款流水号');if(!reference)return;const amount=window.prompt(`请输入本次退款金额（元），可退 ${(row.paidAmountCents-row.refundedAmountCents)/100}`);if(!amount)return;await recordSalesRefund(row.id,{reference,amountCents:Math.round(Number(amount)*100),evidence:{source:'admin'}});ElMessage.success('退款已登记');await load()}catch(e){error.value=e instanceof Error?e.message:'退款登记失败'}}
function search(){page.value=1;void load()}
watch(() => form.businessType, () => { form.resourceId = '' })
function openCreate(){if(!mallAuth.sales.manage)return;form.resourceId='';form.buyerAccountId='';form.businessType=query.businessType || 'new_vehicle_sale';createVisible.value=true}
function selectBusiness(value:string|number){void router.replace({path:'/mall',query:value==='all'?{}:{businessType:String(value)}})}
watch(() => route.query.businessType, value => {
  query.businessType = businessTypes.find(item => item.value === value)?.value
  if (mallAuth.sales.read) search()
  else if (mallAuth.hasPermission('mall.listings.view')) void loadListings()
  else if (mallAuth.hasPermission('mall.leads.manage')) void loadLeads()
  else if (mallAuth.hasPermission('mall.consignments.view')) void loadConsignments()
  else if (mallAuth.hasPermission('mall.appointments.manage')) void loadAppointments()
}, {immediate:true})
function refreshWorkspace(){if(workspace.value==='appointments')void loadAppointments();else if(workspace.value==='listings')void loadListings();else if(workspace.value==='leads')void loadLeads();else if(workspace.value==='consignment')void loadConsignments();else void load()}
</script>
<style scoped>
.sales-page {
  display: grid;
  gap: 16px;
  min-width: 0;
  color: var(--dd-ink);
  background: var(--dd-bg);
}

.page-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.page-header h2 {
  margin: 0;
  font-size: var(--dd-pc-title);
  line-height: 1.25;
}

.page-header p,
.workspace-note {
  margin: 0;
  color: var(--dd-text-secondary);
}

.page-header p {
  margin-top: 8px;
}

.sales-tabs :deep(.el-tabs__header) {
  margin-bottom: 0;
}

.sales-tabs :deep(.el-tabs__item.is-active),
.sales-tabs :deep(.el-tabs__item:hover) {
  color: var(--dd-nav);
}

.workspace-stack,
.workspace-card {
  display: grid;
  gap: 16px;
  min-width: 0;
}

.workspace-card {
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}

.workspace-card h3 {
  margin: 0;
  font-size: var(--dd-pc-section);
}

.workspace-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.workspace-toolbar .el-button + .el-button {
  margin-left: 0;
}

.workspace-toolbar .el-select {
  width: 180px;
  max-width: 100%;
}

.workspace-toolbar .el-input {
  width: 240px;
  max-width: 100%;
}

.workspace-card :deep(.el-table) {
  --el-table-border-color: var(--dd-line);
  --el-table-header-bg-color: var(--dd-line-soft);
  --el-table-header-text-color: var(--dd-text-secondary);
  --el-table-row-hover-bg-color: var(--dd-teal-50);
  width: 100%;
  font-size: var(--dd-pc-body);
}

.workspace-card :deep(.el-table th.el-table__cell) {
  font-size: var(--dd-pc-support);
}

.workspace-card :deep(.el-button.is-link:not(.el-button--warning, .el-button--danger)) {
  --el-button-text-color: var(--dd-nav);
  --el-button-hover-text-color: var(--dd-link);
}

.status-pill {
  display: inline-block;
  padding: 2px 8px;
  border-radius: var(--dd-radius-sm);
  background: var(--dd-line-soft);
  color: var(--dd-text-secondary);
  font-size: var(--dd-pc-support);
}

.status-pill[data-status="pending_payment"],
.status-pill[data-status="requested"] {
  background: var(--dd-warning-soft);
  color: var(--dd-warning);
}

.status-pill[data-status="paid"],
.status-pill[data-status="completed"] {
  background: var(--dd-success-soft);
  color: var(--dd-success);
}

.status-pill[data-status="delivered"],
.status-pill[data-status="confirmed"] {
  background: var(--dd-teal-100);
  color: var(--dd-nav);
}

.workspace-card .el-pagination {
  flex-wrap: wrap;
  justify-content: flex-end;
  height: auto;
  row-gap: 8px;
}

.editor-form .el-select,
.editor-form .el-input {
  width: 100%;
}
</style>

<template>
  <section class="sales-page">
    <header class="page-header"><div><h2>商城交易管理</h2><p>按新车、二手车、寄售和配件管理销售交易；收付款及分润统一进入财务台账。</p></div><el-button :loading="loading" @click="load">刷新</el-button></header>
    <el-alert title="当前已接入销售订单登记。新车/二手车上架、寄售接车授权与车主结算、配件商品库存和发货尚待接入，暂不能在此发布商品。" type="info" :closable="false" />
    <el-tabs :model-value="query.businessType || 'all'" @update:model-value="selectBusiness">
      <el-tab-pane label="全部交易" name="all" />
      <el-tab-pane v-for="item in businessTypes" :key="item.value" :label="item.label" :name="item.value" />
    </el-tabs>
    <p v-if="query.businessType === 'consignment_sale'">寄售成交款、车主应付、平台佣金分别核算；本表金额为订单款，不代表平台收入或车主已到账。</p>
    <el-form inline><el-select v-model="query.status" clearable placeholder="状态"><el-option v-for="item in statusOptions" :key="item.value" :label="item.label" :value="item.value"/></el-select><el-input v-model="query.keyword" clearable placeholder="订单号或资源编号"/><el-button type="primary" @click="search">查询</el-button><el-button @click="openCreate">新建订单</el-button></el-form>
    <el-alert v-if="error" type="error" :title="error" :closable="false"/>
    <el-table v-loading="loading" :data="rows"><el-table-column prop="orderNo" label="订单号" min-width="250"/><el-table-column label="业务线" width="110"><template #default="{row}">{{ labelOf(businessTypes,row.businessType) }}</template></el-table-column><el-table-column label="金额" width="120"><template #default="{row}">¥{{ (row.totalAmountCents/100).toFixed(2) }}</template></el-table-column><el-table-column label="已支付/已退款" width="150"><template #default="{row}">¥{{ (row.paidAmountCents/100).toFixed(2) }} / ¥{{ (row.refundedAmountCents/100).toFixed(2) }}</template></el-table-column><el-table-column label="状态" width="110"><template #default="{row}">{{ labelOf(statusOptions,row.status) }}</template></el-table-column><el-table-column label="操作" width="300"><template #default="{row}"><el-button v-if="row.status==='draft'" link @click="move(row,'pending_payment')">进入待支付</el-button><el-button v-if="['pending_payment','paid'].includes(row.status) && row.paidAmountCents<row.totalAmountCents" link type="primary" @click="recordPayment(row)">登记支付</el-button><el-button v-if="['paid','delivered','completed'].includes(row.status) && row.refundedAmountCents<row.paidAmountCents" link type="warning" @click="recordRefund(row)">登记退款</el-button><el-button v-if="['draft','pending_payment'].includes(row.status)" link type="danger" @click="move(row,'cancelled')">取消</el-button></template></el-table-column></el-table>
    <el-pagination v-model:current-page="page" :page-size="20" :total="total" layout="prev,pager,next,total" @current-change="load" />
    <el-dialog v-model="createVisible" title="新建销售交易订单" width="620px"><el-form label-width="110px"><el-form-item label="业务线"><el-select v-model="form.businessType"><el-option v-for="item in businessTypes" :key="item.value" :label="item.label" :value="item.value"/></el-select></el-form-item><el-form-item v-if="isVehicleSale" label="车辆库"><VehicleLibrarySelect v-model="form.resourceId" /></el-form-item><el-form-item v-else label="商品编号"><el-input v-model="form.resourceId"/></el-form-item><el-form-item label="分销渠道码"><el-input v-model="form.channelCode" placeholder="可选，使用已配置渠道码"/></el-form-item><el-form-item label="成交金额（元）"><el-input-number v-model="form.totalYuan" :min="0" :precision="2"/></el-form-item><el-form-item label="收费项名称"><el-input v-model="form.feeName"/></el-form-item><el-alert title="收费项默认参与分润；渠道主体和比例由服务端按有效渠道码解析，不在此页面手填。" type="info" :closable="false"/></el-form><template #footer><el-button @click="createVisible=false">取消</el-button><el-button type="primary" :loading="saving" @click="create">保存</el-button></template></el-dialog>
  </section>
</template>
<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { changeSalesOrderStatus, createSalesOrder, listSalesOrders, recordSalesPayment, recordSalesRefund, type SalesBusinessType, type SalesOrder, type SalesOrderStatus } from '../../../api/sales-orders'
import VehicleLibrarySelect from '@/modules/vehicles/components/VehicleLibrarySelect.vue'
const isVehicleSale = computed(() => ['new_vehicle_sale','used_vehicle_sale','consignment_sale'].includes(form.businessType))
const businessTypes:Array<{value:SalesBusinessType;label:string}>=[{value:'new_vehicle_sale',label:'新车销售'},{value:'used_vehicle_sale',label:'二手车销售'},{value:'consignment_sale',label:'寄售成交'},{value:'marketplace',label:'商城商品'},{value:'accessory',label:'配件'}]
const statusOptions:Array<{value:SalesOrderStatus;label:string}>=[{value:'draft',label:'草稿'},{value:'pending_payment',label:'待支付'},{value:'paid',label:'已支付'},{value:'delivered',label:'已交付'},{value:'completed',label:'已完成'},{value:'cancelled',label:'已取消'},{value:'refunded',label:'已退款'}]
const route = useRoute(), router = useRouter(), page = ref(1), total = ref(0)
const rows=ref<SalesOrder[]>([]),loading=ref(false),saving=ref(false),error=ref(''),createVisible=ref(false),query=reactive<{businessType?:SalesBusinessType;status?:SalesOrderStatus;keyword:string}>({keyword:''}),form=reactive({businessType:'new_vehicle_sale' as SalesBusinessType,resourceId:'',channelCode:'',totalYuan:0,feeName:'成交价'})
const labelOf=(items:Array<{value:string;label:string}>,value:string)=>items.find(item=>item.value===value)?.label??value
async function load(){loading.value=true;error.value='';try{const result=await listSalesOrders({...query,businessType:query.businessType||undefined,status:query.status||undefined,keyword:query.keyword||undefined,page:String(page.value),pageSize:'20'});rows.value=result.items;total.value=result.total}catch(e){error.value=e instanceof Error?e.message:'销售订单加载失败'}finally{loading.value=false}}
async function create(){if(saving.value)return;if(isVehicleSale.value && !form.resourceId){ElMessage.warning('请从车辆库选择车辆');return;}saving.value=true;try{await createSalesOrder({businessType:form.businessType,resourceId:form.resourceId||undefined,totalAmountCents:Math.round(form.totalYuan*100),resourceSnapshot:{resourceId:form.resourceId},attributionSnapshot:form.channelCode.trim()?{channelCode:form.channelCode.trim()}:{},feeSnapshot:[{id:'sale-total',feeType:'sale_total',name:form.feeName||'成交价',amountCents:Math.round(form.totalYuan*100),excludeFromCommission:false}]});createVisible.value=false;ElMessage.success('销售订单已创建');await load()}catch(e){error.value=e instanceof Error?e.message:'销售订单创建失败'}finally{saving.value=false}}
async function move(row:SalesOrder,status:SalesOrderStatus){try{await changeSalesOrderStatus(row.id,status,status==='cancelled'?'运营取消销售订单':'资料审核通过，进入待支付');ElMessage.success('状态已更新');await load()}catch(e){error.value=e instanceof Error?e.message:'状态更新失败'}}
async function recordPayment(row:SalesOrder){try{const reference=window.prompt('请输入支付流水号');if(!reference)return;const amount=window.prompt(`请输入本次支付金额（元），剩余 ${(row.totalAmountCents-row.paidAmountCents)/100}`);if(!amount)return;await recordSalesPayment(row.id,{reference,amountCents:Math.round(Number(amount)*100),evidence:{source:'admin'}});ElMessage.success('支付已登记');await load()}catch(e){error.value=e instanceof Error?e.message:'支付登记失败'}}
async function recordRefund(row:SalesOrder){try{const reference=window.prompt('请输入退款流水号');if(!reference)return;const amount=window.prompt(`请输入本次退款金额（元），可退 ${(row.paidAmountCents-row.refundedAmountCents)/100}`);if(!amount)return;await recordSalesRefund(row.id,{reference,amountCents:Math.round(Number(amount)*100),evidence:{source:'admin'}});ElMessage.success('退款已登记');await load()}catch(e){error.value=e instanceof Error?e.message:'退款登记失败'}}
function search(){page.value=1;void load()}
watch(() => form.businessType, () => { form.resourceId = '' })
function openCreate(){form.resourceId='';form.businessType=query.businessType || 'new_vehicle_sale';createVisible.value=true}
function selectBusiness(value:string|number){void router.replace({path:'/mall',query:value==='all'?{}:{businessType:String(value)}})}
watch(() => route.query.businessType, value => {
  query.businessType = businessTypes.find(item => item.value === value)?.value
  search()
}, {immediate:true})
</script>
<style scoped>.sales-page{display:grid;gap:18px;padding:24px}.page-header{display:flex;justify-content:space-between;align-items:flex-start}.page-header h2,.page-header p{margin:0}.page-header p{margin-top:8px;color:var(--dd-muted)}.el-form{gap:10px}.el-select{width:180px}.el-input{width:240px}</style>

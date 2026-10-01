<template>
  <section class="page">
    <div class="page-header"><div><h1>服务中心</h1><p class="intro">合作服务预约与统一履约工单在同一条服务链路中查看。预约创建后自动生成工单，验收结果回写原服务单。</p></div><el-button type="primary" @click="createWorkOrder">新增服务工单</el-button></div>
    <el-tabs v-model="tab" @tab-change="load">
      <el-tab-pane label="服务预约" name="orders"><el-table :data="orders" v-loading="loading"><el-table-column prop="serviceNo" label="服务单号"/><el-table-column label="服务项目"><template #default="{row}">{{ serviceLabels[row.serviceCode || ''] || row.serviceCode || '服务项目' }}</template></el-table-column><el-table-column label="来源"><template #default="{row}">{{ row.source === 'partner' ? '合作方提交' : '平台录入' }}</template></el-table-column><el-table-column label="统一工单"><template #default="{row}">{{ row.workOrderNo || '待生成' }}</template></el-table-column><el-table-column label="状态"><template #default="{row}">{{ orderStatusLabels[row.status] || row.status }}</template></el-table-column></el-table></el-tab-pane>
      <el-tab-pane label="履约工单" name="work-orders"><el-table :data="workOrders" v-loading="loading"><el-table-column prop="workOrderNo" label="工单号"/><el-table-column label="服务项目"><template #default="{row}">{{ serviceLabels[row.serviceCode || row.serviceType] || row.serviceCode || row.serviceType }}</template></el-table-column><el-table-column label="来源"><template #default="{row}">{{ sourceLabels[row.sourceType || ''] || row.sourceType || '人工创建' }} · {{ row.sourceNo || '' }}</template></el-table-column><el-table-column label="状态"><template #default="{row}">{{ workOrderStatusLabels[row.status] || row.status }}</template></el-table-column><el-table-column label="执行主体"><template #default="{row}">{{ row.assigneeId ? '已指派' : '待指派' }}</template></el-table-column></el-table></el-tab-pane>
    </el-tabs>
  </section>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { listCooperationServices, type CooperationServiceOrder } from '../../api/cooperation'
import { listServiceWorkOrders, type ServiceWorkOrder } from '../../api/service-work-orders'
const tab=ref<'orders'|'work-orders'>('orders'), loading=ref(false), orders=ref<CooperationServiceOrder[]>([]), workOrders=ref<ServiceWorkOrder[]>([])
const router = useRouter()
function createWorkOrder(){ void router.push('/cooperation/service-work-orders?create=1') }
const serviceLabels:Record<string,string>={handover:'取还车服务',parking:'停车服务',cleaning:'整备清洁',repair:'维修处理',maintenance:'维修保养',inspection:'巡检'}
const sourceLabels:Record<string,string>={cooperation_service_order:'合作服务预约',after_sale:'订单售后',manual:'人工创建'}
const orderStatusLabels:Record<string,string>={pending:'待确认',confirmed:'已确认',in_progress:'履约中',completed:'已完成',rejected:'已驳回',withdrawn:'已撤回'}
const workOrderStatusLabels:Record<string,string>={pending_source:'待生成执行',published:'待接单',accepted:'已接单',pending_acceptance:'待验收',returned_for_rework:'整改中',completed:'已完成',cancelled:'已取消'}
async function load(){loading.value=true;try{if(tab.value==='orders')orders.value=(await listCooperationServices('',1)).items;else workOrders.value=(await listServiceWorkOrders(1)).items}catch(error){ElMessage.error(error instanceof Error ? error.message : '加载服务列表失败，请稍后重试')}finally{loading.value=false}}
onMounted(load)
</script>
<style scoped>.page{padding:24px}.page-header{display:flex;justify-content:space-between;align-items:flex-start}.intro{color:#64748b;margin:8px 0 20px}</style>

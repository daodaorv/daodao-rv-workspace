<template>
  <section class="page">
    <h1>服务履约中心</h1>
    <p v-if="canPurchase">按订单预约服务：外部订单为平台应收，平台订单为合作门店应付。采购询价选定后进入采购履约，再查看关联履约工单。</p>
    <p v-else-if="canDispatch">查看履约工单，跟进执行、证据及验收进度。</p>
    <el-tabs v-if="tabs.length" :model-value="tab" @tab-click="syncTab">
      <el-tab-pane v-for="item in tabs" :key="item.value" :name="item.value" :label="item.label" />
    </el-tabs>
    <CooperationServicesPage v-if="tab === 'orders' && canPurchase" />
    <ServiceInquiriesPanel v-if="tab === 'inquiries' && canPurchase" />
    <ProcurementFulfillmentsPanel v-if="tab === 'procurements' && canPurchase" />
    <ServiceWorkOrdersPanel v-if="tab === 'work-orders' && canDispatch" />
    <el-empty v-if="!tabs.length" description="暂无服务履约权限" />
  </section>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router'
import { useAuthStore } from '../../stores/auth'
import { cooperationManagementEnabled } from '../../config/business-features'
import CooperationServicesPage from './CooperationServicesPage.vue'
import ServiceInquiriesPanel from './components/ServiceInquiriesPanel.vue'
import ProcurementFulfillmentsPanel from './components/ProcurementFulfillmentsPanel.vue'
import ServiceWorkOrdersPanel from './components/ServiceWorkOrdersPanel.vue'
const auth = useAuthStore(), route = useRoute(), router = useRouter()
const canPurchase = computed(() => cooperationManagementEnabled && auth.hasPermission('cooperation.services.manage'))
const canDispatch = computed(() => auth.hasPermission('fulfillment.dispatch'))
const tabs = computed(() => [
  ...(canPurchase.value ? [{ value: 'orders', label: '服务预约' }, { value: 'inquiries', label: '采购询价' }, { value: 'procurements', label: '采购履约' }] : []),
  ...(canDispatch.value ? [{ value: 'work-orders', label: '履约工单' }] : []),
])
const tab = ref('')
watch([() => route.query.tab, tabs], () => {
  const requested = String(route.query.tab || '')
  tab.value = tabs.value.find(item => item.value === requested)?.value || tabs.value[0]?.value || ''
}, { immediate: true })
function syncTab(pane: { props: { name?: string | number } }) {
  const query: LocationQueryRaw = { ...route.query, tab: String(pane.props.name || tab.value) }
  delete query.sourceNo
  void router.replace({ query })
}
</script>
<style scoped>.page{padding:24px;min-width:0;max-width:100%;box-sizing:border-box}.page>p{color:#64748b}.page :deep(section){min-width:0;max-width:100%;box-sizing:border-box}.page :deep(.toolbar),.page :deep(.filters){display:flex;flex-wrap:wrap;gap:12px;margin:16px 0;min-width:0}.page :deep(.toolbar .el-input),.page :deep(.filters .el-input){width:200px;max-width:100%}.page :deep(.el-dialog){max-width:calc(100vw - 32px)}.page :deep(.el-dialog__body){max-height:calc(100vh - 180px);overflow-y:auto}.page :deep(.el-table){width:100%;min-width:0;max-width:100%}.page :deep(.table-scroll){min-width:0;max-width:100%;overflow-x:auto}.page :deep(.el-pagination){flex-wrap:wrap}@media(max-width:640px){.page{padding:12px}.page :deep(.service-page),.page :deep(.page){padding:0}}</style>

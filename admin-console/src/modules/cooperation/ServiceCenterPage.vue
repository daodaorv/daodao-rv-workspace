<template>
  <section class="page">
    <h1>服务履约中心</h1>
    <p>服务预约为合作方应收；平台采购验收形成供应商应付；整备与维修共用工单流程。</p>
    <el-tabs v-if="tabs.length" v-model="tab" @tab-change="syncTab">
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
import { useRoute, useRouter } from 'vue-router'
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
function syncTab() { void router.replace({ query: { ...route.query, tab: tab.value } }) }
</script>
<style scoped>.page{padding:24px;min-width:0;overflow-x:auto}.page>p{color:#64748b}.page :deep(.toolbar),.page :deep(.filters){display:flex;flex-wrap:wrap;gap:12px;margin:16px 0}.page :deep(.el-dialog__body){max-height:calc(100vh - 180px);overflow-y:auto}.page :deep(.el-table){min-width:980px}.page :deep(.table-scroll){min-width:0;overflow-x:auto}</style>

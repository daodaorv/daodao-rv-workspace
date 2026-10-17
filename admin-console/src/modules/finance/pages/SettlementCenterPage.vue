<template>
  <section class="settlement-center">
    <p>按资金用途处理：合作服务收款、合作方分润、供应商应付。各类账单分别核算和复核。</p>
    <el-tabs :model-value="activeTab" @update:model-value="changeTab">
      <el-tab-pane v-for="item in tabs" :key="item.key" :name="item.key" :label="item.label" />
    </el-tabs>
    <CooperationFinancePage v-if="activeTab === 'receivables'" />
    <CommissionSettlementPage v-else-if="activeTab === 'commission'" :key="'commission-'+String(route.query.panel || '')" mode="commission" :initial-tab="route.query.panel === 'statements' ? 'statements' : 'plans'" />
    <CommissionSettlementPage v-else-if="activeTab === 'suppliers'" key="suppliers" mode="suppliers" />
    <el-empty v-else description="当前账号暂无已启用的结算业务权限" />
  </section>
</template>
<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../../../stores/auth'
import { authorizedSettlementTabs } from '../settlement-navigation'
import { cooperationManagementEnabled } from '../../../config/business-features'
const CooperationFinancePage = defineAsyncComponent(() => import('../../cooperation/CooperationFinancePage.vue'))
const CommissionSettlementPage = defineAsyncComponent(() => import('../../cooperation/CommissionSettlementPage.vue'))
const route = useRoute(), router = useRouter(), auth = useAuthStore()
const tabs = computed(() => authorizedSettlementTabs(auth.permissionSet, cooperationManagementEnabled, import.meta.env.VITE_COMMISSION_MANAGEMENT_ENABLED === 'true'))
const activeTab = computed(() => tabs.value.find(item => item.key === route.query.tab)?.key ?? tabs.value[0]?.key ?? '')
function changeTab(tab: string | number) { void router.replace({ path: '/finance/settlements', query: { tab: String(tab) } }) }
</script>
<style scoped>.settlement-center{padding:20px}.settlement-center>p{color:var(--dd-muted);line-height:1.7}</style>

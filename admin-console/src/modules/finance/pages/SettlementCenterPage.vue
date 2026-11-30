<template>
  <section class="settlement-center">
    <el-tabs class="settlement-tabs" :model-value="activeTab" @update:model-value="changeTab">
      <el-tab-pane v-for="item in tabs" :key="item.key" :name="item.key" :label="item.label" />
    </el-tabs>
    <div class="settlement-panel">
      <CooperationFinancePage v-if="activeTab === 'receivables'" />
      <CommissionSettlementPage v-else-if="activeTab === 'commission'" :key="'commission-'+String(route.query.panel || '')" mode="commission" :initial-tab="route.query.panel === 'statements' ? 'statements' : 'plans'" />
      <el-empty v-else description="当前账号暂无已启用的结算业务权限" />
    </div>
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
<style scoped>
.settlement-center {
  min-width: 0;
  color: var(--dd-ink);
}

.settlement-panel {
  min-width: 0;
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}

.settlement-tabs :deep(.el-tabs__header) { margin-bottom: 12px; }
.settlement-center :deep(.el-tabs__item.is-active),
.settlement-center :deep(.el-tabs__item:hover) { color: var(--dd-nav); }
.settlement-center :deep(.el-tabs__active-bar) { background-color: var(--dd-nav); }
.settlement-panel :deep(section.page) { padding: 0; }
.settlement-panel :deep(section.page > h2) {
  margin: 0 0 12px;
  font-size: var(--dd-pc-title);
}
.settlement-panel :deep(.el-table) {
  --el-table-header-bg-color: var(--dd-line-soft);
  --el-table-header-text-color: var(--dd-text-secondary);
  --el-table-text-color: var(--dd-ink);
}
.settlement-panel :deep(.el-table th) { font-size: var(--dd-pc-support); }
</style>

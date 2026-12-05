<template>
  <section class="workbench">
    <RentalSettlementNotice />
    <h1>分润与结算</h1>
    <nav aria-label="分润与结算">
      <router-link v-for="panel in panels" :key="panel.path" :to="'/finance/rental-settlements/' + panel.path">{{ panel.label }}</router-link>
    </nav>
    <RentalCommissionPlans v-if="active === 'plans'" />
    <RentalOrderSplits v-else-if="active === 'orders'" :key="$route.fullPath" />
    <RentalReconciliation v-else :key="$route.fullPath" />
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import RentalSettlementNotice from './RentalSettlementNotice.vue'
import RentalCommissionPlans from './RentalCommissionPlans.vue'
import RentalOrderSplits from './RentalOrderSplits.vue'
import RentalReconciliation from './RentalReconciliation.vue'

const route = useRoute()
const active = computed(() => route.params.panel || 'plans')
const panels = [
  { path: 'plans', label: 'B端分润方案' },
  { path: 'orders', label: '订单分账' },
  { path: 'reconciliation', label: '结算明细与导出' },
]
</script>

<style scoped>
.workbench { padding: 24px; color: #2d2d2d; background: #fff8f0; }
nav { display: flex; flex-wrap: wrap; gap: 10px; padding-bottom: 16px; }
nav a { padding: 8px 12px; color: #055e6b; border-bottom: 2px solid transparent; }
nav .router-link-active { border-color: #ff8a1f; font-weight: 600; }
</style>

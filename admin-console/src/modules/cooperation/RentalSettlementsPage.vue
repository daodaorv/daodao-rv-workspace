<template>
  <section class="workbench">
    <RentalSettlementNotice v-if="rentalCommissionEnabled" />
    <h1>{{ rentalCommissionEnabled ? '分润与结算' : '租赁对账' }}</h1>
    <nav v-if="rentalCommissionEnabled" aria-label="分润与结算">
      <router-link v-for="panel in panels" :key="panel.path" :to="'/finance/rental-settlements/' + panel.path">{{ panel.label }}</router-link>
    </nav>
    <RentalCommissionPlans v-if="rentalCommissionEnabled && active === 'plans'" />
    <RentalOrderSplits v-else-if="rentalCommissionEnabled && active === 'orders'" :key="$route.fullPath" />
    <RentalReconciliation v-else-if="rentalReconciliationEnabled && active === 'reconciliation'" :key="$route.fullPath" />
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { rentalCommissionEnabled, rentalReconciliationEnabled } from '@/config/business-features'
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
.workbench { padding: 24px; color: var(--dd-ink); background: var(--dd-bg); }
nav { display: flex; flex-wrap: wrap; gap: 10px; padding-bottom: 16px; }
nav a { padding: 8px 12px; color: var(--dd-teal-700); border-bottom: 2px solid transparent; }
nav .router-link-active { border-color: var(--dd-teal-700); background: var(--dd-teal-100); font-weight: 600; }
</style>

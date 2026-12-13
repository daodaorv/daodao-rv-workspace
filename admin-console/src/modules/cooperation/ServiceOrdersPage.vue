<template>
  <section>
    <h1>服务单</h1>
    <PartnerHandoffPage v-if="auth.hasPermission('handoff.orders.self')" />
    <template v-else>
      <el-radio-group v-if="(canRead || canCreate) && canManage" v-model="panel" aria-label="业务类型">
        <el-radio-button value="orders">取还车服务单</el-radio-button>
        <el-radio-button value="applications">合作申请</el-radio-button>
      </el-radio-group>
      <template v-if="(canRead || canCreate) && (!canManage || panel==='orders')">
        <HandoffExternalOrderForm v-if="canCreate" label="新增服务单" @created="listVersion++" />
        <HandoffOrderList v-if="canRead" :key="listVersion" embedded />
      </template>
      <CooperationServiceOrdersPage v-else-if="canManage" />
    </template>
  </section>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { cooperationServiceEnabled, handoffServicesEnabled } from '@/config/business-features'
import HandoffExternalOrderForm from '@/modules/value-fees/pages/HandoffExternalOrderForm.vue'
import HandoffOrderList from '@/modules/value-fees/pages/HandoffOrderList.vue'
import CooperationServiceOrdersPage from './CooperationServiceOrdersPage.vue'
import PartnerHandoffPage from './PartnerHandoffPage.vue'

const auth = useAuthStore()
const panel = ref(useRoute().query.partnerId ? 'applications' : 'orders')
const listVersion = ref(0)
const canCreate = computed(() => handoffServicesEnabled && auth.hasPermission('handoff.orders.create'))
const canRead = computed(() => handoffServicesEnabled && (auth.hasPermission('handoff.orders.view') || auth.hasPermission('handoff.finance.view')))
const canManage = computed(() => cooperationServiceEnabled && auth.hasPermission('cooperation.partners.manage'))
</script>

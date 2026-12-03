<template>
  <section class="settlement-center">
    <el-empty description="当前账号暂无已启用的结算业务权限" />
  </section>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { rentalCommissionEnabled } from '@/config/business-features'
import { settlementDestination } from '../settlement-navigation'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
onMounted(() => {
  const path = settlementDestination(auth.permissionSet, rentalCommissionEnabled, route.query.tab, route.query.panel)
  if (path) void router.replace(path)
})
</script>

<style scoped>
.settlement-center { min-width: 0; padding: 20px; color: var(--dd-ink); }
</style>

<template>
  <el-table v-loading="loading" :data="vehicles" row-key="id" class="vehicle-library-table" border empty-text="暂无车辆数据">
    <el-table-column label="车辆" min-width="240"><template #default="{ row }"><strong>{{ row.name }}</strong><small class="muted">{{ row.brand }} {{ row.model }}</small><small class="muted">{{ row.licensePlate || '未录入车牌' }}</small></template></el-table-column>
    <el-table-column label="门店" min-width="160"><template #default="{ row }">{{ row.store.name }}</template></el-table-column>
    <el-table-column label="来源" min-width="130"><template #default="{ row }">{{ getVehicleSourceTypeLabel(row.sourceType) }}</template></el-table-column>
    <el-table-column v-if="rentalCommissionEnabled" label="来源主体" min-width="110"><template #default="{ row }">{{ sourceOwners.find(owner => owner.id === row.sourceOwnerId)?.label || '—' }}</template></el-table-column>
    <el-table-column v-if="rentalCommissionEnabled" label="合作方式与已保存价格" min-width="170"><template #default="{ row }">
      <template v-if="row.cooperationTerms?.mode === 'points'">按订单分润点 · {{ row.cooperationTerms.platformBasisPoints / 100 }}%</template>
      <template v-else-if="row.cooperationTerms?.mode === 'floor'">按天底价 · {{ row.cooperationTerms.dailyCents / 100 }} 元</template>
      <template v-else-if="row.sourceType === 'hosting'">{{ hostingRatio(row) }}</template>
      <template v-else-if="row.sourceType === 'partner'">待填写</template><template v-else>—</template>
    </template></el-table-column>
    <el-table-column v-if="rentalCommissionEnabled" label="当前档期" min-width="105"><template #default="{ row }">{{ currentSchedule[row.id] || '待查询' }}</template></el-table-column>
    <el-table-column label="证照" min-width="220"><template #default="{ row }"><span>{{ row.operationCertificateNo || '未录入运营证' }}</span><small class="muted">保险 {{ row.insuranceStatus || '-' }} / 年检 {{ row.inspectionExpireAt || '-' }}</small></template></el-table-column>
    <el-table-column label="品牌型号日租基础价" min-width="148" align="right"><template #default="{ row }">¥{{ (row.rentalBasePriceCents / 100).toFixed(2) }}</template></el-table-column>
    <el-table-column :label="rentalCommissionEnabled ? '上架状态' : '状态'" min-width="100"><template #default="{ row }"><el-tag round :type="row.status === 'available' ? 'success' : ['rented', 'in_use'].includes(row.status || '') ? 'info' : 'warning'">{{ vehicleStatusLabel(row.status) }}</el-tag></template></el-table-column>
    <el-table-column label="车联网" min-width="190"><template #default="{ row }"><el-tag round :type="row.summary.telematicsReadiness.ready ? 'success' : 'warning'">{{ row.summary.telematicsReadiness.ready ? '设备就绪' : '待联调' }}</el-tag><small class="muted">{{ row.telematicsProvider || '未选服务商' }} / {{ row.telematicsDeviceId || '未绑定设备' }}</small></template></el-table-column>
    <el-table-column label="摘要" min-width="210"><template #default="{ row }"><div>锁定 {{ row.summary.activeLockCount }} / 订单 {{ row.summary.orderCount }} / 托管 {{ row.summary.hostingBindingCount }}</div><small class="muted">里程 {{ row.summary.latestMileage === null ? '暂无' : `${row.summary.latestMileage} 公里` }}<template v-if="row.summary.riskAlerts.length"> / 提示 {{ row.summary.riskAlerts.length }}</template></small></template></el-table-column>
    <el-table-column label="操作" min-width="220" fixed="right"><template #default="{ row }"><el-button link type="primary" @click="$emit('detail', row)">详情</el-button><el-button link type="primary" @click="$emit('profile', row)">编辑</el-button><el-button link type="warning" :loading="activeVehicleId === row.id" @click="$emit('operations', row)">运营处置</el-button><template v-if="rentalCommissionEnabled"><el-button link type="primary" @click="$emit('operations', row)">上架或下架</el-button><router-link :to="{ path: '/finance/rental-settlements/orders', query: { vehicleId: row.id } }">查看该车分账</router-link></template></template></el-table-column>
  </el-table>
</template>

<script setup lang="ts">
import { rentalCommissionEnabled } from '@/config/business-features'
import type { AdminVehicleRecord } from '@/api/types/vehicles'
import { getVehicleSourceTypeLabel } from '../admin-vehicles-page-logic'
const vehicleStatusLabel = (status?: string | null) => ({
  available: rentalCommissionEnabled ? '已上架' : '可租',
  locked: '锁定待交付',
  in_use: '订单使用中',
  maintenance: '维修维保',
  cleaning: '整备清洁',
  offline: rentalCommissionEnabled ? '未上架' : '暂停下线',
  retired: '正式退役',
  rented: '订单使用中',
  inactive: '已停用',
  in_transit: '调拨在途'
} as Record<string, string>)[status || ''] || (status ? '待核对' : '未设置')

defineProps<{ vehicles: AdminVehicleRecord[]; loading: boolean; activeVehicleId: string; sourceOwners: Array<{id: string; label: string}>; currentSchedule: Record<string, string> }>()
function hostingRatio(vehicle: AdminVehicleRecord) {
  const binding = vehicle.hostingBindings?.find(item => item.status === 'active' && item.accountId === vehicle.sourceOwnerId)
  return typeof binding?.revenueSharePercent === 'number' ? '车主锁定 ' + binding.revenueSharePercent + '%' : '待填写'
}

defineEmits<{ detail: [vehicle: AdminVehicleRecord]; profile: [vehicle: AdminVehicleRecord]; operations: [vehicle: AdminVehicleRecord] }>()
</script>

<style scoped>
.vehicle-library-table {
  --el-table-header-bg-color: var(--dd-line-soft);
  --el-table-header-text-color: var(--dd-text-secondary);
  --el-table-text-color: var(--dd-ink);
}

.vehicle-library-table :deep(th) { font-size: var(--dd-pc-support); }
.muted { display: block; color: var(--dd-text-secondary); font-size: var(--dd-pc-support); line-height: var(--dd-leading-body); }
</style>

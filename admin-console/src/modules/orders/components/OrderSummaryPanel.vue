<template>
  <div class="summary-row"><el-tag :type="statusTagType(detail)">{{ statusName(detail) }}</el-tag><el-tag v-if="detail.archivedAt" type="info" effect="plain">已归档</el-tag><strong>{{ detail.vehicleName || detail.vehicle?.name || '--' }}</strong><span>{{ formatAmount(detail.actualAmount) }}</span></div>
  <el-descriptions :column="2" border>
    <el-descriptions-item label="订单号">{{ detail.orderNo }}</el-descriptions-item><el-descriptions-item label="创建时间">{{ formatDateTime(detail.createdAt) }}</el-descriptions-item>
    <el-descriptions-item label="库存确认">{{ detail.inventoryDecisionStatus === 'confirmed' ? '已确认' : detail.inventoryDecisionStatus === 'rejected' ? '已拒绝' : '待确认' }}</el-descriptions-item><el-descriptions-item label="支付截止">{{ formatDateTime(detail.paymentDeadline || undefined) }}</el-descriptions-item>
    <el-descriptions-item v-if="detail.archivedAt" label="归档时间">{{ formatDateTime(detail.archivedAt) }}</el-descriptions-item><el-descriptions-item v-if="detail.archivedAt" label="归档人">{{ detail.archivedById || '--' }}</el-descriptions-item><el-descriptions-item v-if="detail.archivedAt" label="归档原因" :span="2">{{ detail.archiveReason || '--' }}</el-descriptions-item>
    <el-descriptions-item label="取车门店">{{ detail.pickupStoreName || detail.pickupStore?.name || '--' }}</el-descriptions-item><el-descriptions-item label="还车门店">{{ detail.returnStoreName || detail.returnStore?.name || '--' }}</el-descriptions-item><el-descriptions-item label="预计取车时间">{{ formatDateTime(detail.pickupTime) }}</el-descriptions-item><el-descriptions-item label="预计还车时间">{{ formatDateTime(detail.returnTime) }}</el-descriptions-item><el-descriptions-item label="联系人">{{ detail.contactName || '--' }}</el-descriptions-item><el-descriptions-item label="联系电话">{{ detail.contactPhone || '--' }}</el-descriptions-item>
    <el-descriptions-item label="租金">{{ formatAmount(detail.rentalFee) }}</el-descriptions-item>
    <template v-if="detail.feeItems?.length">
      <el-descriptions-item v-for="group in feeGroups" :key="group.name" :label="`${group.name}小计`">{{ formatAmount(group.amount) }}</el-descriptions-item>
      <el-descriptions-item v-for="item in detail.feeItems" :key="item.feeId || item.name" :label="`${feeGroupName(item.feeType)} · ${item.name}`">{{ formatAmount(feeItemAmount(item)) }}</el-descriptions-item>
    </template>
    <template v-else>
      <el-descriptions-item v-if="detail.storeServiceFee" label="门店服务 · 门店服务费">{{ formatAmount(detail.storeServiceFee) }}</el-descriptions-item>
      <el-descriptions-item v-if="detail.crossStoreReturnFee" label="门店服务 · 异地还车费">{{ formatAmount(detail.crossStoreReturnFee) }}</el-descriptions-item>
      <el-descriptions-item v-if="detail.insuranceFee" label="保障服务 · 保险费用">{{ formatAmount(detail.insuranceFee) }}</el-descriptions-item>
      <el-descriptions-item v-if="detail.serviceFee" label="增值服务 · 服务费用">{{ formatAmount(detail.serviceFee) }}</el-descriptions-item>
    </template>
    <el-descriptions-item label="押金">{{ formatAmount(detail.depositAmount) }}（不计入应付）</el-descriptions-item><el-descriptions-item label="订单总额">{{ formatAmount(detail.totalAmount) }}</el-descriptions-item><el-descriptions-item label="当前应付">{{ formatAmount(detail.actualAmount) }}</el-descriptions-item>
    <el-descriptions-item label="净收款">{{ formatAmount(detail.paymentReconciliation?.netPaidAmount) }}</el-descriptions-item><el-descriptions-item label="待补款">{{ formatAmount(detail.paymentReconciliation?.topUpAmount) }}</el-descriptions-item><el-descriptions-item label="待退款">{{ formatAmount(detail.paymentReconciliation?.refundAmount) }}</el-descriptions-item><el-descriptions-item label="违章押金">{{ formatAmount(detail.paymentReconciliation?.violationDepositAmount) }}（不计入应付）</el-descriptions-item>
    <el-descriptions-item label="车辆品牌">{{ detail.vehicle?.brand || detail.vehicleBrand || '--' }}</el-descriptions-item><el-descriptions-item label="车辆型号">{{ detail.vehicle?.model || '--' }}</el-descriptions-item>
    <el-descriptions-item label="当前交付车牌号" :span="2">
      {{ plate || '未登记' }}
      <el-button v-if="canRegisterPlate" link type="primary" @click="editPlate">补录车牌</el-button>
    </el-descriptions-item>
    <el-descriptions-item label="车辆规格" :span="2">{{ detail.vehicle?.specifications?.seats || '--' }} 座 / {{ detail.vehicle?.specifications?.fuelType || '--' }} / {{ detail.vehicle?.specifications?.transmission || '--' }}</el-descriptions-item><el-descriptions-item label="备注" :span="2">{{ detail.remarks || '无' }}</el-descriptions-item>
    <el-descriptions-item v-if="detail.pricingSnapshot?.baseFees?.crossStoreReturn" label="异地还车内部计算依据" :span="2">
      驾车路线 {{ detail.pricingSnapshot.baseFees.crossStoreReturn.distanceKm }} 公里 × {{ formatAmount(detail.pricingSnapshot.baseFees.crossStoreReturn.perKmFeeCents / 100) }}／公里；金额 {{ formatAmount(detail.pricingSnapshot.baseFees.crossStoreReturn.amountCents / 100) }}
    </el-descriptions-item>
  </el-descriptions>
  <el-dialog v-model="plateEditorVisible" title="补录车牌" width="min(420px, calc(100vw - 32px))" :close-on-click-modal="!plateSaving" :close-on-press-escape="!plateSaving" :show-close="!plateSaving">
    <el-form @submit.prevent="savePlate">
      <el-form-item label="车牌号">
        <el-input v-model="plateDraft" aria-label="车牌号" maxlength="20" :disabled="plateSaving" placeholder="请输入当前交付车辆的车牌号" />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button :disabled="plateSaving" @click="plateEditorVisible = false">取消</el-button>
      <el-button type="primary" :loading="plateSaving" :disabled="!plateDraft.trim()" @click="savePlate">保存车牌</el-button>
    </template>
  </el-dialog>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { registerOrderVehiclePlate } from '@/api/order-vehicle-plate'
import type { OrderRecord } from '@/api/types/orders'
import { useAuthStore } from '@/stores/auth'
const props = defineProps<{ detail: OrderRecord; formatAmount: (value?: number) => string; formatDateTime: (value?: string) => string; formatBookingExtras: (detail: OrderRecord) => { insuranceLabel: string; servicesLabel: string }; statusTagType: (detail: string | Pick<OrderRecord, 'status'>) => string | undefined; statusName: (detail: string | Pick<OrderRecord, 'status'>) => string }>()
const emit = defineEmits<{ plateSaved: [] }>()
const auth = useAuthStore()
const plateEditorVisible = ref(false)
const plateSaving = ref(false)
const plateDraft = ref('')
const plateTarget = ref<{ orderId: string; vehicleId: string }>()
const currentVehicleId = computed(() => props.detail.vehicleId || props.detail.vehicle?.id)
const registeredPlate = ref<{ vehicleId: string; licensePlate: string }>()
const plate = computed(() => props.detail.vehicle?.licensePlate?.trim() || (
  registeredPlate.value?.vehicleId === currentVehicleId.value ? registeredPlate.value?.licensePlate : ''
))
const canRegisterPlate = computed(() => Boolean(
  currentVehicleId.value && !plate.value && !props.detail.archivedAt &&
  props.detail.cancellationRequestStatus !== 'pending' && props.detail.canReviewInventory !== false &&
  ['pending', 'paid', 'confirmed', 'ready'].includes(typeof props.detail.status === 'string' ? props.detail.status : props.detail.status.code) &&
  auth.hasPermission('orders.decision.review')
))

function editPlate() {
  if (!currentVehicleId.value) return
  plateTarget.value = { orderId: props.detail.id, vehicleId: currentVehicleId.value }
  plateDraft.value = ''
  plateEditorVisible.value = true
}

async function savePlate() {
  const target = plateTarget.value
  const licensePlate = plateDraft.value.trim()
  if (!target || !licensePlate || plateSaving.value || !canRegisterPlate.value) return
  if (target.orderId !== props.detail.id || target.vehicleId !== currentVehicleId.value) {
    plateEditorVisible.value = false
    ElMessage.warning('交付车辆已变化，请重新打开补录窗口')
    return
  }
  plateSaving.value = true
  try {
    registeredPlate.value = await registerOrderVehiclePlate(target.orderId, target.vehicleId, licensePlate)
    plateEditorVisible.value = false
    ElMessage.success('车牌已登记')
    emit('plateSaved')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '车牌登记失败')
  } finally {
    plateSaving.value = false
  }
}
const feeGroupName = (feeType?: string) => ({ basic_service: '门店服务', protection_service: '保障服务', value_added_service: '增值服务', other_service: '其他服务' })[feeType as 'basic_service' | 'protection_service' | 'value_added_service' | 'other_service'] || (['门店服务', '保障服务', '增值服务', '其他服务'].includes(feeType || '') ? feeType : '其他服务')
const feeItemAmount = (item: NonNullable<OrderRecord['feeItems']>[number]) => Number(item.amount ?? ((item.amountCents || 0) / 100))
const feeGroups = computed(() => ['门店服务', '保障服务', '增值服务', '其他服务'].map(name => ({ name, amount: (props.detail.feeItems || []).filter(item => feeGroupName(item.feeType) === name).reduce((sum, item) => sum + feeItemAmount(item), 0) })).filter(group => group.amount > 0))
</script>

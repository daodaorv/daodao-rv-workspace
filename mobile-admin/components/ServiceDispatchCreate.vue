<template>
  <view class="card direction-b-screen service-order-screen">
    <picker :range="types" range-key="name" :value="typeIndex" @change="changeType"
      ><view class="service-order-field service-order-picker">服务项目：{{ types[typeIndex].name }}</view></picker
    >
    <ServiceDispatchChoice kind="store" label="门店" prompt="请选择工单门店" @select="chooseStore" />
    <template v-if="store">
      <ServiceDispatchChoice
        :key="vehicleKey"
        kind="vehicle"
        label="车辆"
        prompt="关联车辆（选填）"
        :store-id="store.id"
        @select="(row) => (vehicle = row)"
      />
      <button v-if="vehicle" class="action service-order-secondary" size="mini" @tap="clearVehicle">清除关联车辆</button>
      <template v-if="serviceCode === 'cleaning'">
        <picker :range="availablePackages" range-key="label" @change="choosePackage"
          ><view class="service-order-field service-order-picker">{{ selectedPackage?.label || '请选择固定整备套餐' }}</view></picker
        >
        <view v-if="!availablePackages.length">当前门店暂无可选整备套餐</view>
        <view v-for="item in selectedPackage?.items || []" :key="item.code"
          >{{ item.name }} · {{ item.required ? '必做' : '选做' }}</view
        >
      </template>
      <ServiceDispatchChoice
        v-else
        kind="executor"
        label="执行主体"
        prompt="请选择执行主体"
        :service-code="serviceCode"
        :store-id="store.id"
        @select="(row) => (executor = row)"
      />
    </template>
    <input class="service-order-field" v-model="sourceNo" maxlength="120" placeholder="关联单号（必填）" />
    <textarea class="service-order-field" v-model="manualReason" maxlength="500" placeholder="人工补录原因（必填）" />
    <textarea class="service-order-field" v-model="requirement" maxlength="2000" placeholder="作业要求" />
    <view v-for="fee in fees" :key="fee.code">
      <view>{{ fee.name }}（元）</view
      ><input
        class="service-order-field"
        v-model="fee.amount"
        type="digit"
        :disabled="fee.code === 'executor_fee' && serviceCode === 'cleaning'"
      />
      <view class="service-order-switch"><switch :checked="fee.excluded" @change="fee.excluded = $event.detail.value" />不参与分润</view>
    </view>
    <view class="service-order-title">发布金额：{{ displayedTotal }} 元</view>
    <view v-if="error" class="error">{{ error }}</view>
    <button class="action action-primary" :disabled="busy" @tap="submit">确认发布</button>
  </view>
</template>
<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { getSessionAccountId, request } from '../utils/api.js'
import ServiceDispatchChoice from './ServiceDispatchChoice.vue'
const formOwner = getSessionAccountId()
let mounted = true
onBeforeUnmount(() => { mounted = false })
const currentForm = () => mounted && !!formOwner && getSessionAccountId() === formOwner
const emit = defineEmits(['saved'])
const types = [
  { code: 'cleaning', name: '整备清洁' },
  { code: 'repair', name: '维修' },
  { code: 'maintenance', name: '维保' },
  { code: 'inspection', name: '验车' }
]
const typeIndex = ref(0),
  serviceCode = computed(() => types[typeIndex.value].code)
const store = ref(null),
  vehicle = ref(null),
  executor = ref(null),
  selectedPackage = ref(null),
  packages = ref([]),
  vehicleVersion = ref(0)
const vehicleKey = computed(() => `${store.value?.id}-${vehicleVersion.value}`)
const sourceNo = ref(''),
  manualReason = ref(''),
  requirement = ref(''),
  busy = ref(false),
  error = ref('')
const availablePackages = computed(() =>
  packages.value.filter((p) => p.storeScopeMode === 'all_stores' || p.storeIds?.includes(store.value?.id))
)
const fees = ref([
  { code: 'executor_fee', name: '执行人员服务费', amount: '0', excluded: true },
  { code: 'platform_service_fee', name: '平台服务费', amount: '0', excluded: false },
  { code: 'material_fee', name: '材料费', amount: '0', excluded: true }
])
const toCents = (raw) =>
  /^\d{1,8}(\.\d{1,2})?$/.test(String(raw).trim()) ? Math.round(Number(raw) * 100) : NaN
const total = computed(() => fees.value.reduce((sum, f) => sum + toCents(f.amount), 0))
const displayedTotal = computed(() =>
  Number.isSafeInteger(total.value) ? (total.value / 100).toFixed(2) : '待核对'
)
function clearVehicle() {
  vehicle.value = null
  vehicleVersion.value++
}
function resetService() {
  executor.value = null
  selectedPackage.value = null
  fees.value.forEach((f) => {
    f.amount = '0'
  })
}
function chooseStore(row) {
  if (row.id !== store.value?.id) {
    clearVehicle()
    resetService()
    store.value = row
  }
}
function changeType(event) {
  typeIndex.value = Number(event.detail.value)
  resetService()
}
function choosePackage(event) {
  selectedPackage.value = availablePackages.value[Number(event.detail.value)]
  fees.value[0].amount = (selectedPackage.value.fixedAmountCents / 100).toFixed(2)
}
async function loadPackages() {
  packages.value = (
    await request('/ops/v1/service-packages', { data: { serviceCode: 'cleaning', status: 'active' } })
  ).map((p) => ({ ...p, label: `${p.name} · 第${p.version}版 · ¥${(p.fixedAmountCents / 100).toFixed(2)}` }))
}
onMounted(async () => {
  try {
    await loadPackages()
  } catch (cause) {
    error.value = cause.message
  }
})
async function submit() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    if (!store.value || !sourceNo.value.trim() || !manualReason.value.trim())
      throw new Error('请选择门店，填写关联单号和人工补录原因')
    if (serviceCode.value === 'cleaning' && !selectedPackage.value)
      throw new Error('请选择当前门店的固定整备套餐')
    if (serviceCode.value !== 'cleaning' && !executor.value) throw new Error('请选择执行主体')
    if (!Number.isSafeInteger(total.value) || total.value > 2147483647)
      throw new Error('请核对各项费用，金额须为非负数且最多两位小数')
    const stamp = Date.now()
    const feeSnapshot = fees.value.map((f) => ({
      id: `${f.code}-${stamp}`,
      feeType: f.code,
      name: f.name,
      amountCents: toCents(f.amount),
      excludeFromCommission: f.excluded
    }))
    const data = {
      serviceType: serviceCode.value,
      storeId: store.value.id,
      ...(vehicle.value ? { vehicleId: vehicle.value.id } : {}),
      ...(serviceCode.value === 'cleaning'
        ? { packageId: selectedPackage.value.id }
        : { executorDirectoryId: executor.value.id }),
      sourceNo: sourceNo.value.trim(),
      requirementSnapshot: {
        copy: requirement.value.trim(),
        manualReason: manualReason.value.trim(),
        relatedNo: sourceNo.value.trim()
      },
      publishedAmountCents: total.value,
      executorAmountCents: feeSnapshot[0].amountCents,
      platformFeeCents: feeSnapshot[1].amountCents,
      materialAmountCents: feeSnapshot[2].amountCents,
      feeSnapshot
    }
    const confirmed = await new Promise((resolve) =>
      uni.showModal({
        title: '发布服务工单',
        content: `${store.value.name} · ${types[typeIndex.value].name}，发布金额 ¥${displayedTotal.value}。确认发布？`,
        success: (r) => resolve(r.confirm),
        fail: () => resolve(false)
      })
    )
    if (!confirmed || !currentForm()) return
    await request('/ops/v1/service-work-orders', { method: 'POST', data })
    if (!currentForm()) return
    uni.showToast({ title: '已发布工单' })
    emit('saved')
  } catch (cause) {
    error.value = cause.message || '工单发布失败'
  } finally {
    busy.value = false
  }
}
</script>

<style scoped src="../styles/service-work-orders-direction-b.css"></style>

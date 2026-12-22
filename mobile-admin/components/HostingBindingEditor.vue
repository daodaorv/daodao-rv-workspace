<template>
  <view class="operation-panel">
    <view class="title">{{ binding ? '编辑托管绑定' : '新建托管绑定' }}</view>
    <view class="section-title">车主：{{ owner?.nickname || '请选择' }}</view>
    <input v-model="ownerPhone" maxlength="11" type="number" placeholder="输入车主完整手机号" />
    <button class="action" size="mini" :disabled="busy" @tap="findOwner">核对车主</button>
    <view class="section-title">车辆：{{ vehicle?.name || '请选择' }}</view>
    <input v-model="vehicleKeyword" maxlength="80" placeholder="输入车型名称或车牌" />
    <button class="action" size="mini" :disabled="busy" @tap="findVehicles">查找车辆</button>
    <view v-if="vehicles.length">
      <button class="action" v-for="item in vehicles" :key="item.id" size="mini" :disabled="busy" @tap="chooseVehicle(item)">{{ item.name }} · {{ item.licensePlate || '待上牌' }} · {{ item.store.name }}</button>
    </view>
    <input v-model="form.plateNumber" maxlength="40" placeholder="绑定车牌" />
    <picker :range="sourceOptions" range-key="label" @change="form.sourceType = sourceOptions[Number($event.detail.value)].key"><view>来源：{{ label(sourceOptions, form.sourceType) }}</view></picker>
    <picker :range="statuses" range-key="label" @change="form.status = statuses[Number($event.detail.value)].key"><view>运营状态：{{ label(statuses, form.status) }}</view></picker>
    <input v-model="form.location" maxlength="120" placeholder="所在位置" />
    <input v-model="form.insuranceStatus" maxlength="120" placeholder="保险状态" />
    <input v-model="form.contractNo" maxlength="80" placeholder="合同编号" />
    <picker :range="contracts" range-key="label" @change="form.contractStatus = contracts[Number($event.detail.value)].key"><view>合同状态：{{ label(contracts, form.contractStatus) }}</view></picker>
    <picker v-for="field in dates" :key="field.key" mode="date" :value="form[field.key]" @change="setDate(field.key, $event.detail.value)"><view>{{ field.label }}：{{ form[field.key] || '未填写' }}</view></picker>
    <view v-if="binding">{{ binding.revenueSharePercent == null ? '原合同未记录比例' : `原合同分成 ${binding.revenueSharePercent}%` }}</view>
    <picker v-else :range="plans" range-key="label" @change="form.revenueSharePercent = plans[Number($event.detail.value)]?.key">
      <view>{{ plans.find(plan => plan.key === form.revenueSharePercent)?.label || '请选择托管方案' }}</view>
    </picker>
    <textarea v-model="form.reason" maxlength="200" placeholder="填写办理原因" />
    <view v-if="error" class="error">{{ error }}</view>
    <button class="action action-primary" :loading="busy" :disabled="busy" @tap="save">保存绑定</button>
    <button class="action" size="mini" :disabled="busy" @tap="$emit('close')">取消</button>
  </view>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { request } from '../utils/api.js'

const { binding } = defineProps({ binding: { type: Object, default: null } })
const emit = defineEmits(['saved', 'close'])
const base = '/ops/v1/hosting/vehicle-bindings'
const plans = [
  { key: 30, label: 'A 方案 · 车主分成 30% · 叨叨房车承担维保' },
  { key: 40, label: 'B 方案 · 车主分成 40% · 车主承担维保' }
]
const statuses = [{ key: 'pending', label: '待完善' }, { key: 'active', label: '运营中' }, { key: 'paused', label: '暂停' }]
if (binding?.status === 'terminated') statuses.push({ key: 'terminated', label: '已终止' })
const contracts = [{ key: 'draft', label: '草稿' }, { key: 'active', label: '有效' }, { key: 'paused', label: '暂停' }, { key: 'terminated', label: '终止' }, { key: 'expired', label: '到期' }]
const sources = [{ key: 'owner_car', label: '车主自有车' }, { key: 'owner_car_application', label: '自有车申请入库' }]
const sourceOptions = computed(() => binding?.sourceType && !sources.some(item => item.key === binding.sourceType) ? [...sources, { key: binding.sourceType, label: '原绑定来源' }] : sources)
const dates = [{ key: 'nextMaintenanceAt', label: '下次维保' }, { key: 'contractSignedAt', label: '合同签署日期' }, { key: 'contractStartDate', label: '合同开始日期' }, { key: 'contractEndDate', label: '合同结束日期' }]
const label = (options, key) => options.find(item => item.key === key)?.label || '待核查'
const beijingDate = value => value ? new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 10) : ''
const dateFields = Object.fromEntries(dates.map(({ key }) => [key, beijingDate(binding?.[key])]))
const form = reactive({ ...dateFields, plateNumber: binding?.plateNumber || '', status: binding?.status || 'active', sourceType: binding?.sourceType || 'owner_car', location: binding?.location || '', insuranceStatus: binding?.insuranceStatus || '', contractNo: binding?.contractNo || '', contractStatus: binding?.contractStatus || 'active', revenueSharePercent: binding?.revenueSharePercent == null ? '' : String(binding.revenueSharePercent), reason: '' })
const owner = ref(binding?.account || null), vehicle = ref(binding?.vehicle || null)
const ownerPhone = ref(''), vehicleKeyword = ref(''), vehicles = ref([])
const busy = ref(false), error = ref('')
const editedDates = new Set()
function setDate(key, value) { form[key] = value; editedDates.add(key) }

async function run(operation) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try { await operation() }
  catch (cause) { error.value = cause.message || '操作失败，请重试' }
  finally { busy.value = false }
}
function findOwner() {
  return run(async () => {
    if (!/^1[3-9]\d{9}$/.test(ownerPhone.value)) throw new Error('请输入完整的有效手机号')
    owner.value = null
    owner.value = await request(base + '/owner-lookup', { method: 'POST', data: { phone: ownerPhone.value } })
    ownerPhone.value = ''
  })
}
function findVehicles() {
  return run(async () => {
    const keyword = vehicleKeyword.value.trim()
    if (!keyword) throw new Error('请输入车辆名称或车牌')
    vehicles.value = await request(`${base}/vehicle-options?keyword=${encodeURIComponent(keyword)}`)
    if (!vehicles.value.length) throw new Error('未找到匹配车辆')
  })
}
function chooseVehicle(item) {
  vehicle.value = item
  form.plateNumber = item.licensePlate || ''
  vehicles.value = []
  vehicleKeyword.value = ''
}
function save() {
  return run(async () => {
    if (!owner.value?.id || !vehicle.value?.id || !form.plateNumber.trim() || !form.reason.trim()) throw new Error('请选择车主和车辆，并填写车牌和原因')
    if (form.contractStartDate && form.contractEndDate && form.contractEndDate <= form.contractStartDate) throw new Error('合同结束日期应晚于开始日期')
    const { revenueSharePercent, ...data } = form
    if (!binding && !plans.some(plan => plan.key === revenueSharePercent)) throw new Error('请选择托管方案，车主分成仅支持 30% 或 40%')
    for (const field of dates) {
      if (editedDates.has(field.key) && data[field.key]) data[field.key] += 'T00:00:00+08:00'
      else delete data[field.key]
    }
    await request(binding ? `${base}/${encodeURIComponent(binding.id)}` : base, { method: binding ? 'PATCH' : 'POST', data: {
      ...data, accountId: owner.value.id, vehicleId: vehicle.value.id,
      ...(!binding ? { revenueSharePercent } : {}),
      ...(binding ? { expectedUpdatedAt: binding.updatedAt } : {})
    } })
    emit('saved')
  })
}
</script>

<style scoped>
.title { font-weight: 600; margin-bottom: 18rpx; }
textarea { box-sizing: border-box; width: 100%; height: 130rpx; }
.error { color: var(--dd-danger); margin: 12rpx 0; }
</style>
<style scoped src="../styles/operations-direction-b.css"></style>

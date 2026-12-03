<template>
  <view class="card">
    <button class="action" size="mini" :disabled="checking" @tap="checkAll">检查可出租车辆价格覆盖</button>
    <view v-if="coverageError" class="error">{{ coverageError }}</view>
    <view v-if="overall">
      <view>车辆 {{ overall.totalVehicles }} 辆，检查 {{ overall.totalDays }} 天，缺价 {{ overall.missingCount }} 项</view>
      <view v-for="item in overall.missing.slice(0, visibleMissing)" :key="item.vehicleId + item.date">{{ item.vehicleName }} · {{ item.date }} · {{ item.reason }}</view>
      <button class="action" v-if="visibleMissing < overall.missing.length" size="mini" @tap="visibleMissing += 20">查看更多缺价记录</button>
    </view>
    <view class="section-title">逐日报价预览</view>
    <input v-model="keyword" placeholder="输入车辆名称或车牌" confirm-type="search" @confirm="search" />
    <button class="action" size="mini" @tap="search">查找车辆</button>
    <picker v-if="vehicles.length" :range="vehicles" range-key="label" @change="selectVehicle"><view>{{ selected?.label || '请选择车辆' }}</view></picker>
    <button class="action" v-if="vehiclePage < vehiclePages" size="mini" @tap="find(vehiclePage + 1)">更多车辆</button>
    <picker mode="date" :value="start" @change="start = $event.detail.value"><view>起始日期：{{ start || '请选择' }}</view></picker>
    <picker mode="date" :value="end" :start="start" @change="end = $event.detail.value"><view>结束日期：{{ end || '请选择' }}</view></picker>
    <button class="action" :class="{ 'action-primary': !editingRule }" size="mini" :disabled="!selected || !start || !end || busy" @tap="calculate">检查覆盖并计算</button>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-if="missing.length">缺价日期：{{ missing.join('、') }}</view>
    <view v-if="quote">
      <view>租期 {{ quote.rentalDays }} 天，车辆租金 {{ money(quote.rentalFeeCents) }} 元</view>
      <view v-for="day in quote.days" :key="day.date" class="day">
        <view>{{ day.date }} · {{ branches[day.branch] }} · {{ money(day.finalDailyPriceCents) }} 元</view>
        <view v-if="day.branch === 'standard'">基础价 {{ money(day.basePriceCents) }} 元，城市系数 {{ day.cityFactorBasisPoints / 10000 }}，时段系数 {{ day.timeFactorBasisPoints / 10000 }}，城市调价 {{ money(day.cityAdjustmentCents) }} 元</view>
        <view v-if="day.branch === 'replacement'">特殊替换价 {{ money(day.replacementCents) }} 元</view>
        <view>车辆调价 {{ money(day.vehicleAdjustmentCents) }} 元</view>
      </view>
    </view>
  </view>
</template>
<script setup>
import { ref, watch } from 'vue'
import { request } from '../utils/api.js'
defineProps({ editingRule: Boolean })
const keyword = ref(''), vehicles = ref([]), selected = ref(null), vehiclePage = ref(0), vehiclePages = ref(0)
const start = ref(''), end = ref(''), quote = ref(null), missing = ref([]), error = ref(''), busy = ref(false)
const branches = { standard: '普通公式', replacement: '特殊替换', frozen: '锁定价' }
const overall = ref(null), checking = ref(false), coverageError = ref(''), visibleMissing = ref(20)
async function checkAll() {
  if (checking.value) return
  checking.value = true; coverageError.value = ''; overall.value = null; visibleMissing.value = 20
  try { overall.value = await request('/ops/v1/vehicle-price-strategy/coverage/all') }
  catch (cause) { coverageError.value = cause.message }
  finally { checking.value = false }
}
const money = cents => (cents / 100).toFixed(2)
let searchVersion = 0, quoteVersion = 0, filter = ''
function resetQuote() { quoteVersion++; quote.value = null; missing.value = []; error.value = ''; busy.value = false }
watch([selected, start, end], resetQuote, { flush: 'sync' })
function selectVehicle(event) { selected.value = vehicles.value[Number(event.detail.value)] }
function search() {
  filter = keyword.value.trim(); vehicles.value = []; selected.value = null; vehiclePage.value = 0; vehiclePages.value = 0
  return find(1)
}
async function find(page) {
  const current = ++searchVersion
  try {
    const result = await request('/ops/v1/vehicles', { data: { keyword: filter, businessForm: 'rental', page, pageSize: 20 } })
    if (current !== searchVersion) return
    vehicles.value = [...vehicles.value, ...result.vehicles.map(row => ({ id: row.id, label: `${row.name} · ${row.licensePlate || row.store.name}` }))]
    if (page === 1) selected.value = vehicles.value[0] || null
    vehiclePage.value = result.pagination.current; vehiclePages.value = result.pagination.pages
    error.value = vehicles.value.length ? '' : '没有符合条件的租赁车辆'
  } catch (cause) { if (current === searchVersion) error.value = cause.message }
}
async function calculate() {
  resetQuote()
  if (!selected.value || !start.value || !end.value) return
  if (end.value < start.value) { error.value = '结束日期不能早于起始日期'; return }
  const current = quoteVersion
  const data = { vehicleId: selected.value.id, startDate: start.value, endDate: end.value }
  busy.value = true
  try {
    const base = '/ops/v1/vehicle-price-strategy'
    const coverage = await request(base + '/coverage', { data })
    if (current !== quoteVersion) return
    if (!coverage.covered) { missing.value = coverage.missingDates; return }
    const result = await request(base + '/preview', { data })
    if (current === quoteVersion) quote.value = result
  } catch (cause) { if (current === quoteVersion) error.value = cause.message }
  finally { if (current === quoteVersion) busy.value = false }
}
</script>
<style scoped>
.card {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}
.action {
  align-self: flex-start;
}
.action-primary {
  width: 100%;
}
input,
textarea,
picker > view:not(.card) {
  box-sizing: border-box;
  width: 100%;
  min-height: 96rpx;
  padding: 16rpx 20rpx;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
  color: var(--dd-ink);
}
input:focus,
textarea:focus {
  border-color: var(--dd-action-primary);
}
.day {
  padding: 12rpx 0;
  border-top: 1px solid var(--dd-line);
}
</style>

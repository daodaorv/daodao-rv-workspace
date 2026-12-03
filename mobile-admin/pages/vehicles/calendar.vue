<template>
  <view class="screen direction-b-screen">
    <view class="card">
      <picker mode="date" :value="start" @change="start = $event.detail.value"><view>开始日期：{{ start }}</view></picker>
      <picker mode="date" :value="end" @change="end = $event.detail.value"><view>结束日期：{{ end }}</view></picker>
      <template v-if="scope === 'platform'">
        <picker :range="cities" range-key="name" :value="cityIndex" @change="changeCity"><view>城市：{{ cities[cityIndex].name }}</view></picker>
        <picker :range="stores" range-key="name" :value="storeIndex" @change="storeId = stores[Number($event.detail.value)].id"><view>门店：{{ stores[storeIndex].name }}</view></picker>
      </template>
      <view v-if="scope === 'store'">查询范围：本店车辆</view>
      <button class="action action-primary" @tap="load">查询日历</button>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
    <button class="action action-secondary" v-if="retry" size="mini" @tap="load">重新查询</button>
    <view v-if="loading">正在读取车辆使用日历</view>
    <template v-if="calendar && focusedVehicleId">
      <view v-if="focusedVehicle" class="card">
        <view>{{ focusedVehicle.name }} · {{ focusedVehicle.licensePlate || '车牌待登记' }}</view>
        <view>{{ focusedVehicle.storeName }} · {{ calendar.startDate }} 至 {{ calendar.endDate }}</view>
        <view v-for="entry in focusedVehicle.days" :key="entry.date" class="record">
          {{ entry.date }} · {{ states.find(state => state.code === entry.status)?.label || '状态待核查' }}
        </view>
        <button size="mini" @tap="openVehicle(focusedVehicle.id)">查看车辆档案</button>
      </view>
      <view v-else class="card">当前范围内没有该车档期，请核对门店和车辆。</view>
      <button size="mini" @tap="focusedVehicleId = ''">查看车辆库全部档期</button>
    </template>
    <template v-else-if="calendar">
      <view class="card">
        <view>{{ calendar.startDate }} 至 {{ calendar.endDate }}</view>
        <view>车辆 {{ calendar.summary.vehicleCount }} 辆 · 利用率 {{ calendar.summary.utilizationRate }}%</view>
        <view>订单占用 {{ calendar.summary.occupiedDays }} / 总车日 {{ calendar.summary.totalVehicleDays }}</view>
        <view class="metrics"><text v-for="state in states" :key="state.code">{{ state.label }} {{ calendar.summary[state.summary] }} 车日</text></view>
      </view>
      <view class="card">
        <picker :range="sections" :value="section" @change="changeSection"><view>查看：{{ sections[section] }}</view></picker>
      </view>
      <view v-if="section === 1" class="card">
        <view v-for="item in calendar.summary.utilizationBreakdown" :key="item.status">{{ item.label }}：{{ item.days }} 车日（{{ item.percentage }}%）</view>
        <view v-for="store in calendar.summary.storeBreakdown" :key="store.storeId" class="record">
          <view>{{ store.storeName }} · {{ store.vehicleCount }} 辆 · 利用率 {{ store.utilizationRate }}%</view>
          <view class="metrics"><text v-for="item in store.utilizationBreakdown" :key="item.status">{{ item.label }} {{ item.days }} 车日</text></view>
        </view>
        <view v-for="alert in calendar.summary.storeRiskAlerts" :key="alert.storeId + alert.code" class="record">{{ alert.message }}（{{ alert.value }}% / 阈值 {{ alert.threshold }}%）</view>
      </view>
      <view v-if="section === 2" class="card">
        <view v-if="!calendar.summary.vehicleUtilization.length">暂无车辆利用率记录</view>
        <view v-for="row in calendar.summary.vehicleUtilization.slice(0, shown)" :key="row.vehicleId" class="record">
          <view>{{ row.vehicleName }} · {{ row.licensePlate || '车牌待登记' }} · {{ row.storeName }}</view>
          <view>订单占用率 {{ row.utilizationRate }}% · 可租率 {{ row.availableRate }}% · 非订单占用率 {{ row.nonOrderBlockedRate }}%</view>
          <view>订单 {{ row.occupiedDays }} / 可租 {{ row.availableDays }} / 非订单占用 {{ row.nonOrderBlockedDays }} 车日</view>
        </view>
        <button class="action action-secondary" v-if="shown < calendar.summary.vehicleUtilization.length" size="mini" @tap="shown += 20">显示更多车辆</button>
      </view>
      <view v-if="section === 3" class="card">
        <view>调拨 {{ flow.transferCount }} 次 · {{ flow.vehicleCount }} 辆 · {{ flow.routeCount }} 条路线 · 在途 {{ flow.inTransitVehicleDays }} 车日</view>
        <view v-for="item in flow.statusBreakdown" :key="item.status">{{ item.label }}：{{ item.count }} 次（{{ item.percentage }}%）</view>
        <view v-for="route in flow.routeRecords.slice(0, shown)" :key="route.routeKey" class="record">
          <view>{{ route.routeLabel }} · {{ route.transferCount }} 次 · {{ route.vehicleCount }} 辆 · 在途 {{ route.inTransitVehicleDays }} 车日</view>
          <view>已排期 {{ route.plannedTransferCount }} · 未排期 {{ route.missingScheduleCount }} · 当日完成 {{ route.sameDayCompletedCount }} · 提前完成 {{ route.earlyCompletedCount }} · 跨日 {{ route.extendedTransferCount }}</view>
          <view class="metrics"><text v-for="item in route.statusBreakdown" :key="item.status">{{ item.label }} {{ item.count }} 次</text></view>
        </view>
        <button class="action action-secondary" v-if="shown < flow.routeRecords.length" size="mini" @tap="shown += 20">显示更多路线</button>
      </view>
      <view v-if="section === 0 && !calendar.vehicles.length">当前范围内暂无车辆</view>
      <template v-else-if="section === 0">
        <view class="card">
          <picker :range="calendar.days" range-key="date" :value="dayIndex" @change="dayIndex = Number($event.detail.value)"><view>查看日期：{{ day.date }}</view></picker>
          <view class="metrics"><text v-for="state in states" :key="state.code">{{ state.label }} {{ day[state.count] }} 辆</text></view>
        </view>
        <view v-for="item in visibleVehicles" :key="item.row.id" class="card">
          <view>{{ item.row.name }} · {{ item.row.licensePlate || '车牌待登记' }}</view>
          <view>{{ item.row.cityName }} · {{ item.row.storeName }}</view>
          <view>{{ item.state }} · {{ item.source }}</view>
          <button class="action action-secondary" size="mini" @tap="openVehicle(item.row.id)">查看车辆档案</button>
        </view>
        <button class="action action-secondary" v-if="shown < calendar.vehicles.length" size="mini" @tap="shown += 20">显示更多车辆</button>
      </template>
    </template>
  </view>
</template>
<script setup>
import { computed, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { request, requireSession } from '../../utils/api.js'

const states = [
  { code: 'available', label: '可租', count: 'available', summary: 'availableDays' },
  { code: 'occupied', label: '订单占用', count: 'occupied', summary: 'occupiedDays' },
  { code: 'in_transit', label: '调拨在途', count: 'inTransit', summary: 'inTransitDays' },
  { code: 'maintenance', label: '维修整备', count: 'maintenance', summary: 'maintenanceDays' },
  { code: 'locked', label: '运营锁定', count: 'locked', summary: 'lockedDays' },
  { code: 'offline', label: '下线', count: 'offline', summary: 'offlineDays' },
  { code: 'in_use', label: '使用中', count: 'inUse', summary: 'inUseDays' },
]
const sources = { order: '订单记录', transfer: '调拨记录', lock: '锁车记录', vehicle: '车辆状态' }
const dateKey = time => new Date(time).toISOString().slice(0, 10)
const dayMs = 86400000
const today = Date.now() + 8 * 3600000
const start = ref(dateKey(today))
const end = ref(dateKey(today + 6 * dayMs))
const calendar = ref(null)
const focusedVehicleId = ref('')
const focusedVehicle = computed(() => calendar.value?.vehicles.find(vehicle => vehicle.id === focusedVehicleId.value))
const scope = ref('')
const directory = ref([])
const cityId = ref('')
const storeId = ref('')
const all = { id: '', name: '全部' }
const cities = computed(() => [all, ...new Map(directory.value.map(s => [s.cityId, { id: s.cityId, name: s.cityName }])).values()])
const stores = computed(() => [all, ...directory.value.filter(s => !cityId.value || s.cityId === cityId.value)])
const cityIndex = computed(() => Math.max(0, cities.value.findIndex(c => c.id === cityId.value)))
const storeIndex = computed(() => Math.max(0, stores.value.findIndex(s => s.id === storeId.value)))
const dayIndex = ref(0)
const day = computed(() => calendar.value?.days[dayIndex.value])
const sections = ['逐日车辆', '门店利用率', '车辆利用率', '调拨路线']
const section = ref(0)
const flow = computed(() => calendar.value?.summary.transferFlowSummary)
const shown = ref(20)
const visibleVehicles = computed(() => (calendar.value?.vehicles || []).slice(0, shown.value).map(row => {
  const entry = row.days.find(record => record.date === day.value?.date)
  return { row, state: states.find(s => s.code === entry?.status)?.label || '状态待核查', source: sources[entry?.source] || '来源待核查' }
}))
const error = ref('')
const loading = ref(false)
const retry = ref(false)
let version = 0
function changeSection(event) {
  section.value = Number(event.detail.value)
  shown.value = 20
}
function changeCity(event) {
  cityId.value = cities.value[Number(event.detail.value)].id
  storeId.value = ''
}
async function load() {
  const current = ++version
  const previousDay = day.value?.date
  calendar.value = null
  retry.value = false
  loading.value = false
  error.value = ''
  if (!requireSession()) return
  const span = Date.parse(end.value) - Date.parse(start.value)
  if (!Number.isFinite(span) || span < 0 || span >= 62 * dayMs) {
    error.value = '请选择有效日期范围，含首尾最多 62 天'
    return
  }
  loading.value = true
  try {
    const data = { startDate: start.value, endDate: end.value }
    if (scope.value === 'platform' && cityId.value) data.cityId = cityId.value
    if (scope.value === 'platform' && storeId.value) data.storeId = storeId.value
    const result = await request('/ops/v1/vehicles/inventory-calendar', { data })
    if (current !== version) return
    scope.value = result.scopeType
    directory.value = result.scopeStores
    if (data.cityId && !directory.value.some(store => store.cityId === data.cityId) || data.storeId && !directory.value.some(store => store.id === data.storeId)) {
      cityId.value = ''
      storeId.value = ''
      return load()
    }
    dayIndex.value = Math.max(0, result.days.findIndex(d => d.date === previousDay))
    shown.value = 20
    calendar.value = result
  } catch (cause) {
    if (current !== version) return
    if ([401, 403].includes(cause.statusCode)) { scope.value = ''; directory.value = []; cityId.value = ''; storeId.value = '' }
    error.value = cause.message
    retry.value = true
  } finally { if (current === version) loading.value = false }
}
function openVehicle(id) { uni.navigateTo({ url: '/pages/vehicles/detail?id=' + encodeURIComponent(id) }) }
onLoad(options => {
  focusedVehicleId.value = typeof options?.vehicleId === 'string' ? options.vehicleId : ''
})
onShow(load)
</script>
<style scoped>
.direction-b-screen .card > input,
.direction-b-screen .card > picker,
.direction-b-screen .card > label input {
  box-sizing: border-box;
  min-height: 88rpx;
  padding: 16rpx 0;
  margin-bottom: 12rpx;
  border-bottom: 1px solid var(--dd-line);
}

.direction-b-screen .card > .action-primary {
  margin-top: 16rpx;
}
.record { padding: 15rpx 0; border-top: 1px solid var(--dd-line-soft); }
.metrics { display: flex; flex-wrap: wrap; gap: 8rpx 22rpx; margin-top: 12rpx; }

.direction-b-screen .action-secondary {
  display: inline-flex;
  margin: 8rpx 12rpx 8rpx 0;
  font-size: var(--dd-mobile-support);
}
</style>

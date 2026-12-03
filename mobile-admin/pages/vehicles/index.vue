<template>
  <view class="screen direction-b-screen">
    <form class="card" @submit="search">
      <input v-model="keyword" maxlength="100" confirm-type="search" placeholder="车辆名称、车牌、品牌、型号或编号" @confirm="search" />
      <picker :range="statuses" range-key="name" :value="statusIndex" @change="statusIndex = Number($event.detail.value)"><view>车辆状态：{{ statuses[statusIndex].name }}</view></picker>
      <picker :range="forms" range-key="name" :value="formIndex" @change="formIndex = Number($event.detail.value)"><view>业务形态：{{ forms[formIndex].name }}</view></picker>
      <template v-if="scopeType === 'platform'">
        <picker :range="cities" range-key="name" :value="cityIndex" @change="changeCity"><view>城市：{{ cities[cityIndex].name }}</view></picker>
        <picker :range="stores" range-key="name" :value="storeIndex" @change="storeId = stores[Number($event.detail.value)].id"><view>门店：{{ stores[storeIndex].name }}</view></picker>
      </template>
      <view v-else-if="scopeType === 'store'">查询范围：本店车辆</view>
      <button class="action action-primary" form-type="submit">查询车辆</button>
    </form>
    <button class="action action-secondary" v-if="scopeType" size="mini" @tap="openIntake">新增车辆入库</button>
    <view v-if="page">共 {{ total }} 辆</view>
    <view v-for="row in rows" :key="row.id" class="card">
      <view>{{ row.name }} · {{ row.licensePlate || '车牌待登记' }}</view>
      <view>{{ row.store.name }} · {{ label(vehicleStatuses, row.status) }}</view>
      <button class="action action-secondary" size="mini" @tap="open(row.id)">查看车辆档案</button>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
    <button class="action action-secondary" v-if="error" size="mini" :disabled="loading" @tap="load(failedPage)">重新查询</button>
    <view v-else-if="loading">正在查询车辆</view>
    <view v-else-if="!rows.length">暂无符合条件的车辆</view>
    <button class="action action-secondary" v-else-if="page < pages" size="mini" @tap="load(page + 1)">加载更多车辆</button>
  </view>
</template>
<script setup>
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { request, requireSession } from '../../utils/api.js'
import { label, vehicleForms, vehicleStatuses } from '../../utils/vehicle-profile.mjs'
const options = labels => [{ id: '', name: '全部' }, ...Object.entries(labels).map(([id, name]) => ({ id, name }))]
const statuses = options(vehicleStatuses)
const forms = options(vehicleForms)
const keyword = ref('')
const statusIndex = ref(0)
const formIndex = ref(0)
const storeId = ref('')
const cityId = ref('')
const directory = ref([])
const cities = computed(() => [{ id: '', name: '全部' }, ...new Map(directory.value.map(store => [store.cityId, { id: store.cityId, name: store.cityName }])).values()])
const stores = computed(() => [{ id: '', name: '全部' }, ...directory.value.filter(store => !cityId.value || store.cityId === cityId.value)])
const scopeType = ref('')
const cityIndex = computed(() => Math.max(0, cities.value.findIndex(city => city.id === cityId.value)))
const storeIndex = computed(() => Math.max(0, stores.value.findIndex(store => store.id === storeId.value)))
const rows = ref([])
const total = ref(0)
const page = ref(0)
const pages = ref(0)
const failedPage = ref(1)
const loading = ref(false)
const error = ref('')
let filters = {}
let version = 0
function changeCity(event) {
  cityId.value = cities.value[Number(event.detail.value)].id
  storeId.value = ''
}
function search() {
  filters = Object.fromEntries(Object.entries({ keyword: keyword.value.trim(), status: statuses[statusIndex.value].id, businessForm: forms[formIndex.value].id,
    cityId: scopeType.value === 'platform' ? cityId.value : '', storeId: scopeType.value === 'platform' ? storeId.value : '',
  }).filter(([, value]) => value))
  return load(1)
}
async function load(nextPage) {
  if ((loading.value && nextPage !== 1) || !requireSession()) return
  const current = ++version
  if (nextPage === 1) { rows.value = []; page.value = 0; pages.value = 0; total.value = 0 }
  error.value = ''
  loading.value = true
  try {
    const result = await request('/ops/v1/vehicles', { data: { ...filters, page: nextPage, pageSize: 20 } })
    if (current !== version) return
    scopeType.value = result.scopeType
    directory.value = result.scopeStores
    const validCity = id => !id || directory.value.some(store => store.cityId === id)
    const validStore = id => !id || directory.value.some(store => store.id === id)
    if (!validCity(cityId.value)) cityId.value = ''
    if (!validStore(storeId.value)) storeId.value = ''
    if (!validCity(filters.cityId) || !validStore(filters.storeId)) {
      if (!validCity(filters.cityId)) delete filters.cityId
      if (!validStore(filters.storeId)) delete filters.storeId
      return load(1)
    }
    const merged = new Map(rows.value.map(row => [row.id, row]))
    for (const row of result.vehicles) merged.set(row.id, row)
    rows.value = [...merged.values()]
    page.value = result.pagination.current
    pages.value = result.pagination.pages
    total.value = result.pagination.total
  } catch (cause) {
    if (current !== version) return
    if (cause.statusCode === 403) { rows.value = []; scopeType.value = ''; directory.value = []; total.value = 0; page.value = 0 }
    failedPage.value = page.value ? nextPage : 1
    error.value = cause.message
  } finally { if (current === version) loading.value = false }
}
function open(id) { uni.navigateTo({ url: '/pages/vehicles/detail?id=' + encodeURIComponent(id) }) }
function openIntake() { uni.navigateTo({ url: '/pages/vehicles/intake' }) }
onShow(() => load(1))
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

.direction-b-screen .action-secondary {
  display: inline-flex;
  margin: 8rpx 12rpx 8rpx 0;
  font-size: var(--dd-mobile-support);
}
</style>

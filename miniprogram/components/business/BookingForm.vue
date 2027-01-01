<template>
  <view class="booking-form-card">
    <view class="form-header">
      <view class="tab-item active">国内租车</view>
      <view class="all-stores-link" hover-class="all-stores-link--hover" @tap.stop="goToAllStores">
        <text class="all-stores-link__text">全部门店</text>
        <u-icon name="arrow-right" size="12" color="var(--dd-nav)" />
      </view>
    </view>

    <view class="location-section">
      <view class="section-header">
        <text class="section-label">取车</text>
        <view class="diff-switch" @tap.stop="toggleDifferentLocation">
          <text class="diff-switch__text" :class="{ active: isDifferentLocation }">异地还车</text>
          <u-icon
            :name="isDifferentLocation ? 'checkmark-circle-fill' : 'checkmark-circle'"
            :color="isDifferentLocation ? 'var(--dd-nav)' : 'var(--dd-text-muted)'"
            size="18"
          />
        </view>
      </view>

      <view class="selector-row">
        <view class="selector selector--city" @tap.stop="openCityPicker('pickup')">
          <text class="selector__value" :class="{ placeholder: !pickupCity }">
            {{ pickupCity || '选择城市' }}
          </text>
        </view>
        <view class="selector selector--store" @tap.stop="openStorePicker('pickup')">
          <text class="selector__value" :class="{ placeholder: !pickupStore }">
            {{ pickupStore || '选择门店' }}
          </text>
        </view>
      </view>
    </view>

    <view v-if="isDifferentLocation" class="location-section">
      <view class="section-header">
        <text class="section-label">还车</text>
      </view>

      <view class="selector-row">
        <view class="selector selector--city" @tap.stop="openCityPicker('return')">
          <text class="selector__value" :class="{ placeholder: !returnCity }">
            {{ returnCity || '选择城市' }}
          </text>
        </view>
        <view class="selector selector--store" @tap.stop="openStorePicker('return')">
          <text class="selector__value" :class="{ placeholder: !returnStore }">
            {{ returnStore || '选择门店' }}
          </text>
        </view>
      </view>
    </view>

    <view class="divider-line"></view>

    <view class="date-row" @tap="openDatePicker">
      <view class="date-block">
        <text class="date-block__label">取车时间</text>
        <view class="date-block__main">
          <text class="date-block__date">{{ formatDisplayDate(pickupDate) }}</text>
        </view>
        <view class="date-block__detail">
          <text class="date-block__week">{{ formatWeekday(pickupDate) }}</text>
          <text class="date-block__time">{{ pickupTime }}</text>
        </view>
      </view>

      <view class="duration-box">
        <view class="duration-box__line"></view>
        <text class="duration-box__badge">{{ duration }} 天</text>
        <view class="duration-box__line"></view>
      </view>

      <view class="date-block date-block--right">
        <text class="date-block__label">还车时间</text>
        <view class="date-block__main">
          <text class="date-block__date">{{ formatDisplayDate(returnDate) }}</text>
        </view>
        <view class="date-block__detail">
          <text class="date-block__week">{{ formatWeekday(returnDate) }}</text>
          <text class="date-block__time">{{ returnTime }}</text>
        </view>
      </view>
    </view>

    <button class="submit-btn" hover-class="submit-btn-hover" @tap="handleSearch">找房车</button>

    <CityStorePicker
      ref="cityStorePicker"
      :type="pickerType"
      :title="pickerTitle"
      :data="pickerData"
      :selected-id="currentSelectedId"
      :city-id="currentPickerCityId"
      :user-location="userLocation"
      @confirm="onPickerConfirm"
    />
  </view>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import CityStorePicker from './CityStorePicker.vue'
import { getCities, getStores } from '@/api/store'
import { isNetworkUnavailableError } from '@/utils/network-error'
import { logger } from '@/utils/logger'
import { findNearestStore, reverseGeocode, sortStoresByDistance, sortStoresByName } from '@/utils/location'

dayjs.locale('zh-cn')

interface LocationPoint {
  lat: number
  lng: number
}

interface CityOption {
  id: string
  name: string
  storeCount?: number
}

interface StoreOption {
  id: string
  name: string
  address?: string
  cityId?: string
  latitude?: number
  longitude?: number
  supportsCrossStoreReturn?: boolean
}

interface DatePickerPayload {
  pickupDate: string
  returnDate: string
  time?: string
}

interface DateConfirmPayload {
  pickupDate?: string
  returnDate?: string
  pickupTime?: string
  returnTime?: string
  time?: string
}

interface SearchPayload {
  pickupCity: string
  pickupCityId: string
  pickupStore: string
  pickupStoreId: string
  pickupDate: string
  pickupTime: string
  returnDate: string
  returnTime: string
  isDifferentLocation: boolean
  returnCity: string
  returnCityId: string
  returnStore: string
  returnStoreId: string
  duration: number
}

type PickerType = 'city' | 'store'
type PickerTarget = 'pickup' | 'return'

const DEFAULT_CITY_NAME = '北京'
const DEFAULT_PICKUP_TIME = '10:00'
const STORAGE_KEY = 'booking_form_data'

const props = defineProps<{
  initialLocation?: LocationPoint | null
  initialCity?: string
}>()

const emit = defineEmits<{
  (event: 'search', params: SearchPayload): void
  (event: 'open-date-picker', data: DatePickerPayload): void
}>()

const cities = ref<CityOption[]>([])
const storeMap = ref<Record<string, StoreOption[]>>({})

const pickupCity = ref('')
const pickupCityId = ref('')
const pickupStore = ref('')
const pickupStoreId = ref('')

const returnCity = ref('')
const returnCityId = ref('')
const returnStore = ref('')
const returnStoreId = ref('')

const pickupDate = ref('')
const pickupTime = ref(DEFAULT_PICKUP_TIME)
const returnDate = ref('')
const returnTime = ref(DEFAULT_PICKUP_TIME)

const isDifferentLocation = ref(false)
const userLocation = ref<LocationPoint | null>(null)

const cityStorePicker = ref<InstanceType<typeof CityStorePicker> | null>(null)
const pickerType = ref<PickerType>('city')
const pickerTitle = ref('')
const pickerData = ref<Array<CityOption | StoreOption>>([])
const currentPickerTarget = ref<PickerTarget>('pickup')
const currentSelectedId = ref('')
const currentPickerCityId = computed(() =>
  currentPickerTarget.value === 'pickup' ? pickupCityId.value : returnCityId.value
)

const duration = computed(() => {
  if (!pickupDate.value || !returnDate.value) {
    return 1
  }

  const start = dayjs(`${pickupDate.value} ${pickupTime.value}`)
  const end = dayjs(`${returnDate.value} ${returnTime.value}`)
  const diffHours = end.diff(start, 'hour')
  return Math.max(1, Math.ceil(diffHours / 24))
})

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeCityList(payload: unknown): CityOption[] {
  const list = Array.isArray(payload) ? payload : []
  return list
    .filter((item): item is Record<string, unknown> => isRecord(item))
    .map((item) => ({
      id: typeof item.id === 'string' ? item.id : '',
      name: typeof item.name === 'string' ? item.name : '',
      storeCount: typeof item.storeCount === 'number' ? item.storeCount : undefined
    }))
    .filter((item) => item.id && item.name)
}

function normalizeStoreList(payload: unknown): StoreOption[] {
  const sourceList = Array.isArray(payload)
    ? payload
    : isRecord(payload) && Array.isArray(payload.list)
      ? payload.list
      : []

  return sourceList
    .filter((item): item is Record<string, unknown> => isRecord(item))
    .map((item) => ({
      id: typeof item.id === 'string' ? item.id : '',
      name: typeof item.name === 'string' ? item.name : '',
      address: typeof item.address === 'string' ? item.address : undefined,
      cityId: typeof item.cityId === 'string' ? item.cityId : undefined,
      latitude: typeof item.latitude === 'number' ? item.latitude : undefined,
      longitude: typeof item.longitude === 'number' ? item.longitude : undefined,
      supportsCrossStoreReturn: item.supportsCrossStoreReturn === true
    }))
    .filter((item) => item.id && item.name)
}

function getSafeStores(cityId: string) {
  const stores = storeMap.value[cityId]
  return Array.isArray(stores) ? stores : []
}

function resolveDefaultCity() {
  const trimmedInitialCity = props.initialCity?.trim()
  if (trimmedInitialCity) {
    const matchedCity = cities.value.find((item) => item.name === trimmedInitialCity)
    if (matchedCity) {
      return matchedCity
    }
  }

  const preferredCity = cities.value.find((item) => item.name === DEFAULT_CITY_NAME)
  return preferredCity ?? cities.value[0] ?? null
}

function ensureDefaultDates(force = false) {
  if (!force && pickupDate.value && returnDate.value) {
    return
  }

  const pickup = dayjs().add(2, 'hour')
  const dropoff = pickup.add(2, 'day')

  pickupDate.value = pickup.format('YYYY-MM-DD')
  returnDate.value = dropoff.format('YYYY-MM-DD')
  pickupTime.value = pickupTime.value || DEFAULT_PICKUP_TIME
  returnTime.value = returnTime.value || pickupTime.value || DEFAULT_PICKUP_TIME
}

function syncReturnLocationToPickup() {
  returnCity.value = pickupCity.value
  returnCityId.value = pickupCityId.value
  returnStore.value = pickupStore.value
  returnStoreId.value = pickupStoreId.value
}

function resolvePreferredStore(cityId: string) {
  const cityStores = getSafeStores(cityId)
  if (cityStores.length === 0) {
    return null
  }

  if (userLocation.value) {
    return findNearestStore(cityStores, userLocation.value)
  }

  const [store] = sortStoresByName(cityStores)
  return store ?? null
}

async function loadStoreOptions() {
  try {
    const cityList = await getCities()
    cities.value = normalizeCityList(cityList)

    const storeEntries = await Promise.allSettled(
      cities.value.map(async (city) => {
        const stores = await getStores(city.id, { supportsCrossStoreReturn: false })
        return [city.id, normalizeStoreList(stores)] as const
      })
    )

    storeMap.value = Object.fromEntries(
      storeEntries
        .filter((entry): entry is PromiseFulfilledResult<readonly [string, StoreOption[]]> => entry.status === 'fulfilled')
        .map((entry) => entry.value)
    )
  } catch (error) {
    logger.error('加载城市和门店数据失败', error)
    cities.value = []
    storeMap.value = {}

    if (!isNetworkUnavailableError(error)) {
      uni.showToast({
        title: '门店数据加载失败',
        icon: 'none'
      })
    }
  }
}

async function initDefaultLocation() {
  const defaultCity = resolveDefaultCity()

  if (!defaultCity) {
    ensureDefaultDates(true)
    return
  }

  pickupCity.value = defaultCity.name
  pickupCityId.value = defaultCity.id

  const preferredStore = resolvePreferredStore(defaultCity.id)
  if (preferredStore) {
    pickupStore.value = preferredStore.name
    pickupStoreId.value = preferredStore.id
  } else {
    pickupStore.value = ''
    pickupStoreId.value = ''
  }

  syncReturnLocationToPickup()
  ensureDefaultDates(true)
  saveToStorage()
}

async function updateNearestStoreIfNeeded() {
  if (!userLocation.value || !pickupCityId.value) {
    return
  }

  try {
    const cityName = await reverseGeocode(userLocation.value.lat, userLocation.value.lng)
    if (cityName && cityName !== pickupCity.value) {
      const matchedCity = cities.value.find((item) => item.name === cityName)
      if (matchedCity) {
        pickupCity.value = matchedCity.name
        pickupCityId.value = matchedCity.id
      }
    }

    const preferredStore = resolvePreferredStore(pickupCityId.value)
    if (preferredStore && preferredStore.id !== pickupStoreId.value) {
      pickupStore.value = preferredStore.name
      pickupStoreId.value = preferredStore.id
      if (!isDifferentLocation.value) {
        syncReturnLocationToPickup()
      }
      saveToStorage()
    }
  } catch (error) {
    logger.warn('更新最近门店失败，继续使用当前选项', error)
  }
}

function formatDisplayDate(date: string) {
  return date ? dayjs(date).format('MM月D日') : '请选择日期'
}

function formatWeekday(date: string) {
  return date ? dayjs(date).format('ddd') : ''
}

function goToAllStores() {
  const cityId = pickupCityId.value.trim()
  const url = cityId
    ? `/pages/business/store/list?cityId=${encodeURIComponent(cityId)}`
    : '/pages/business/store/list'
  uni.navigateTo({ url })
}

function openCityPicker(target: PickerTarget) {
  currentPickerTarget.value = target
  pickerType.value = 'city'
  pickerTitle.value = target === 'pickup' ? '选择取车城市' : '选择还车城市'
  pickerData.value = cities.value
  currentSelectedId.value = target === 'pickup' ? pickupCityId.value : returnCityId.value
  cityStorePicker.value?.open()
}

function openStorePicker(target: PickerTarget) {
  const cityId = target === 'pickup' ? pickupCityId.value : returnCityId.value
  if (!cityId) {
    uni.showToast({
      title: '请先选择城市',
      icon: 'none'
    })
    return
  }

  const cityStores = getSafeStores(cityId).filter((store) => target === 'pickup' || store.supportsCrossStoreReturn)
  currentPickerTarget.value = target
  pickerType.value = 'store'
  pickerTitle.value = target === 'pickup' ? '选择取车门店' : '选择还车门店'
  pickerData.value = userLocation.value ? sortStoresByDistance(cityStores, userLocation.value) : sortStoresByName(cityStores)
  currentSelectedId.value = target === 'pickup' ? pickupStoreId.value : returnStoreId.value
  cityStorePicker.value?.open()
}

function onPickerConfirm(item: CityOption | StoreOption) {
  if (!item?.id || !item?.name) {
    return
  }

  if (pickerType.value === 'city') {
    if (currentPickerTarget.value === 'pickup') {
      pickupCity.value = item.name
      pickupCityId.value = item.id

      const preferredStore = resolvePreferredStore(item.id)
      pickupStore.value = preferredStore?.name ?? ''
      pickupStoreId.value = preferredStore?.id ?? ''

      if (!isDifferentLocation.value) {
        syncReturnLocationToPickup()
      }
    } else {
      returnCity.value = item.name
      returnCityId.value = item.id

      const preferredStore = resolvePreferredStore(item.id)
      returnStore.value = preferredStore?.name ?? ''
      returnStoreId.value = preferredStore?.id ?? ''
    }
  } else if (currentPickerTarget.value === 'pickup') {
    pickupStore.value = item.name
    pickupStoreId.value = item.id

    if (!isDifferentLocation.value) {
      syncReturnLocationToPickup()
    }
  } else {
    returnStore.value = item.name
    returnStoreId.value = item.id
  }

  saveToStorage()
}

function openDatePicker() {
  emit('open-date-picker', {
    pickupDate: pickupDate.value,
    returnDate: returnDate.value,
    time: pickupTime.value
  })
}

function onDateConfirm(data: DateConfirmPayload) {
  pickupDate.value = data.pickupDate || pickupDate.value
  returnDate.value = data.returnDate || returnDate.value

  const nextPickupTime = data.pickupTime || data.time || pickupTime.value || DEFAULT_PICKUP_TIME
  const nextReturnTime = data.returnTime || data.time || returnTime.value || nextPickupTime

  pickupTime.value = nextPickupTime
  returnTime.value = nextReturnTime
  saveToStorage()
}

function toggleDifferentLocation() {
  isDifferentLocation.value = !isDifferentLocation.value
  if (!isDifferentLocation.value) {
    syncReturnLocationToPickup()
  } else if (!returnCityId.value || !returnStoreId.value) {
    syncReturnLocationToPickup()
  }
  saveToStorage()
}

function handleSearch() {
  if (!pickupCityId.value || !pickupStoreId.value) {
    uni.showToast({
      title: '请选择取车城市和门店',
      icon: 'none'
    })
    return
  }

  if (!pickupDate.value || !returnDate.value) {
    uni.showToast({
      title: '请选择取还车时间',
      icon: 'none'
    })
    return
  }

  if (isDifferentLocation.value && (!returnCityId.value || !returnStoreId.value)) {
    uni.showToast({
      title: '请选择还车城市和门店',
      icon: 'none'
    })
    return
  }

  const params: SearchPayload = {
    pickupCity: pickupCity.value,
    pickupCityId: pickupCityId.value,
    pickupStore: pickupStore.value,
    pickupStoreId: pickupStoreId.value,
    pickupDate: pickupDate.value,
    pickupTime: pickupTime.value,
    returnDate: returnDate.value,
    returnTime: returnTime.value,
    isDifferentLocation: isDifferentLocation.value,
    returnCity: isDifferentLocation.value ? returnCity.value : pickupCity.value,
    returnCityId: isDifferentLocation.value ? returnCityId.value : pickupCityId.value,
    returnStore: isDifferentLocation.value ? returnStore.value : pickupStore.value,
    returnStoreId: isDifferentLocation.value ? returnStoreId.value : pickupStoreId.value,
    duration: duration.value
  }

  emit('search', params)
}

function saveToStorage() {
  uni.setStorageSync(STORAGE_KEY, {
    pickupCity: pickupCity.value,
    pickupCityId: pickupCityId.value,
    pickupStore: pickupStore.value,
    pickupStoreId: pickupStoreId.value,
    pickupDate: pickupDate.value,
    pickupTime: pickupTime.value,
    returnDate: returnDate.value,
    returnTime: returnTime.value,
    isDifferentLocation: isDifferentLocation.value,
    returnCity: returnCity.value,
    returnCityId: returnCityId.value,
    returnStore: returnStore.value,
    returnStoreId: returnStoreId.value
  })
}

function loadFromStorage() {
  const raw = uni.getStorageSync(STORAGE_KEY)
  if (!isRecord(raw)) {
    return false
  }

  pickupCity.value = typeof raw.pickupCity === 'string' ? raw.pickupCity : ''
  pickupCityId.value = typeof raw.pickupCityId === 'string' ? raw.pickupCityId : ''
  pickupStore.value = typeof raw.pickupStore === 'string' ? raw.pickupStore : ''
  pickupStoreId.value = typeof raw.pickupStoreId === 'string' ? raw.pickupStoreId : ''
  pickupDate.value = typeof raw.pickupDate === 'string' ? raw.pickupDate : ''
  pickupTime.value = typeof raw.pickupTime === 'string' && raw.pickupTime ? raw.pickupTime : DEFAULT_PICKUP_TIME
  returnDate.value = typeof raw.returnDate === 'string' ? raw.returnDate : ''
  returnTime.value = typeof raw.returnTime === 'string' && raw.returnTime ? raw.returnTime : DEFAULT_PICKUP_TIME
  isDifferentLocation.value = raw.isDifferentLocation === true
  returnCity.value = typeof raw.returnCity === 'string' ? raw.returnCity : ''
  returnCityId.value = typeof raw.returnCityId === 'string' ? raw.returnCityId : ''
  returnStore.value = typeof raw.returnStore === 'string' ? raw.returnStore : ''
  returnStoreId.value = typeof raw.returnStoreId === 'string' ? raw.returnStoreId : ''

  if (!isDifferentLocation.value) {
    syncReturnLocationToPickup()
  }

  ensureDefaultDates()
  return Boolean(pickupCityId.value || pickupStoreId.value)
}

watch(
  () => props.initialLocation,
  async (nextLocation) => {
    if (!nextLocation) {
      return
    }

    userLocation.value = nextLocation
    await updateNearestStoreIfNeeded()
  }
)

onMounted(async () => {
  await loadStoreOptions()
  const hasCachedSelection = loadFromStorage()

  if (props.initialLocation) {
    userLocation.value = props.initialLocation
  }

  if (!hasCachedSelection || !pickupCityId.value) {
    await initDefaultLocation()
  } else if (userLocation.value) {
    await updateNearestStoreIfNeeded()
  }
})

defineExpose({
  onDateConfirm
})
</script>

<style scoped lang="scss">
.booking-form-card {
  background: var(--dd-surface);
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius-lg);
  padding: 24rpx;
  box-shadow: var(--dd-shadow-card);
}

.form-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16rpx;
}

.all-stores-link {
  display: inline-flex;
  align-items: center;
  gap: 4rpx;
  padding: 8rpx 12rpx;
  border-radius: 999rpx;
  color: var(--dd-nav);
}

.all-stores-link--hover {
  background: var(--dd-teal-50);
}

.all-stores-link__text {
  font-size: 26rpx;
  font-weight: 500;
  color: var(--dd-nav);
}

.tab-item {
  position: relative;
  font-size: 36rpx;
  font-weight: 700;
  color: $uni-text-color;
  padding-bottom: 12rpx;
}

.tab-item::after {
  content: '';
  position: absolute;
  left: 0;
  bottom: 0;
  width: 44rpx;
  height: 6rpx;
  border-radius: 999rpx;
  background: $uni-color-primary;
}

.location-section + .location-section {
  margin-top: 24rpx;
}

.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12rpx;
}

.section-label {
  font-size: 24rpx;
  color: $uni-text-color-secondary;
}

.diff-switch {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  padding: 8rpx 14rpx;
  border-radius: 999rpx;
  background: $uni-bg-color;
}

.diff-switch__text {
  font-size: 24rpx;
  color: $uni-text-color-secondary;
}

.diff-switch__text.active {
  color: var(--dd-nav);
  font-weight: 600;
}

.selector-row {
  display: flex;
  align-items: stretch;
  width: 100%;
  min-width: 0;
  border-radius: 16rpx;
  background: $uni-bg-color;
  overflow: hidden;
}

.selector {
  display: flex;
  align-items: center;
  box-sizing: border-box;
  min-width: 0;
  min-height: 92rpx;
  padding: 0 24rpx;
}

.selector--city {
  flex: 0 0 30%;
  position: relative;
}

.selector--city::after {
  content: '';
  position: absolute;
  right: 0;
  top: 50%;
  width: 1px;
  height: 28rpx;
  background: var(--dd-line);
  transform: translateY(-50%);
}

.selector--store {
  flex: 1;
  min-width: 0;
}

.selector__value {
  display: block;
  max-width: 100%;
  font-size: 30rpx;
  color: $uni-text-color;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.selector__value.placeholder {
  color: $uni-text-color-placeholder;
}

.divider-line {
  height: 1rpx;
  margin: 20rpx 0;
  background: $uni-border-color-light;
}

.date-row {
  display: flex;
  align-items: flex-start;
  gap: 8rpx;
  margin-bottom: 24rpx;
}

.date-block {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.date-block--right {
  align-items: flex-end;
  text-align: right;
}

.date-block__label {
  font-size: 22rpx;
  color: $uni-text-color-secondary;
  margin-bottom: 6rpx;
}

.date-block__main {
  display: flex;
  min-width: 0;
}

.date-block__detail {
  display: flex;
  align-items: center;
  gap: 8rpx;
  min-width: 0;
  margin-top: 6rpx;
  white-space: nowrap;
}

.date-block__date {
  font-size: 34rpx;
  font-weight: 700;
  color: $uni-text-color;
  font-family: 'DIN Alternate', sans-serif;
  white-space: nowrap;
}

.date-block__week,
.date-block__time {
  font-size: 24rpx;
  color: $uni-text-color-secondary;
}

.duration-box {
  display: flex;
  flex: 0 0 96rpx;
  align-items: center;
  gap: 4rpx;
  margin-top: 40rpx;
  min-width: 0;
}

.duration-box__line {
  flex: 1;
  height: 1rpx;
  background: var(--dd-line);
}

.duration-box__badge {
  flex-shrink: 0;
  padding: 6rpx 10rpx;
  border-radius: 999rpx;
  background: $uni-bg-color;
  font-size: 22rpx;
  color: $uni-text-color-secondary;
}

.submit-btn {
  height: 96rpx;
  line-height: 96rpx;
  border: none;
  border-radius: $uni-radius-btn;
  background: var(--dd-action-primary);
  color: var(--dd-action-primary-text);
  font-size: var(--dd-mini-button);
  font-weight: 700;
}
.submit-btn:not([disabled]):hover,
.submit-btn:not([disabled]):active,
.submit-btn-hover {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}

.submit-btn::after {
  border: none;
}

</style>

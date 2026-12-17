<template>
  <view class="screen direction-b-screen">
    <MediaSourcePicker ref="mediaPicker" />
    <view v-if="error" class="error">{{ error }}</view>
    <template v-if="schedule">
      <view class="card">
        <view class="section-title">车辆排期 · {{ schedule.storeName }} · {{ schedule.status }}</view>
        <view>租赁记录按约定取还车门店展示，实际位置以交接和调拨为准。</view>
        <button class="action" :disabled="busy" @tap="openSchedule(scheduleId)">刷新排期</button>
        <button class="action" :disabled="busy" @tap="schedule = null">返回套餐列表</button>
      </view>
      <view v-for="item in schedule.items" :key="item.key" class="card">
        <view class="section-title">{{ item.kind }} · {{ item.status }}</view>
        <view>{{ item.from }} → {{ item.to }}</view>
        <view>{{ item.range }}</view>
        <view v-if="item.deadline">截止时间：{{ item.deadline }}</view>
        <view v-if="item.offerId === scheduleId">当前套餐</view>
        <button v-if="item.orderId" class="action" @tap="openOrder(item.orderId)">查看订单 {{ item.orderNo }}</button>
      </view>
      <view v-if="!schedule.items.length" class="card">暂无排期记录</view>
    </template>
    <template v-else-if="!draft">
      <view class="card">
        <input v-model.trim="keyword" placeholder="搜索套餐编号、线路、车辆或门店" />
        <picker :range="statuses" range-key="label" :value="filter" @change="filter = Number($event.detail.value)">
          <view>{{ statuses[filter].label }}</view>
        </picker>
        <button class="action" :disabled="busy" @tap="search(1)">查询套餐</button>
        <button class="action" :disabled="busy" @tap="openExceptions">特惠还车异常</button>
        <button class="action action-primary" :disabled="busy" @tap="edit()">新建套餐</button>
      </view>
      <view v-for="offer in offers" :key="offer.id" class="card">
        <view class="section-title">{{ offer.route.from }} → {{ offer.route.to }} · {{ offer.active ? '已启用' : '已停用' }}</view>
        <view>套餐编号 {{ offer.id }}</view>
        <view>{{ offer.vehicle.name }} · {{ offer.rentalDays }} 天 · ¥{{ offer.packagePrice }}</view>
        <view>总名额 {{ offer.totalQuota }}，已占 {{ offer.bookedCount }}，剩余 {{ offer.remainingQuota }}</view>
        <view>{{ offer.saleReason || '可预订，具体日期以车辆排期为准' }}</view>
        <button class="action" size="mini" :disabled="busy" @tap="edit(offer)">查看与编辑</button>
        <button class="action" size="mini" :disabled="busy" @tap="openSchedule(offer.id)">车辆排期与关联订单</button>
      </view>
      <button class="action" v-if="page < pages" :disabled="busy" @tap="search(page + 1)">加载更多套餐</button>
      <view v-if="!busy && !offers.length && !error">暂无套餐</view>
    </template>
    <template v-else>
      <view class="card">
        <view class="section-title">{{ id ? '编辑套餐' : '新建套餐' }}</view>
        <view>套餐编号 {{ id || '保存时自动生成' }}</view>
        <button class="action" :disabled="busy" @tap="openSelector('pickup')">取车门店 · {{ pickupStore?.name || '请选择' }}</button>
        <view>{{ pickupStore?.cityName || '出发城市' }} → {{ destinations || '请选择还车门店' }}</view>
        <button class="action" :disabled="busy || !draft.pickupStoreId" @tap="openSelector('vehicles')">{{ vehicleName || '选择车辆' }}</button>
        <view>候选还车门店（点击移除）</view>
        <button class="action" v-for="store in returns" :key="store.id" :disabled="busy" size="mini" @tap="removeStore(store.id)">{{ store.name }} ×</button>
        <button class="action" :disabled="busy || !draft.vehicleId" @tap="openSelector('returns')">添加还车门店</button>
        <view v-if="selector" class="card">
          <input v-model.trim="term" :placeholder="selector === 'vehicles' ? '搜索车辆名称或车牌' : '搜索门店名称'" />
          <button class="action" :disabled="busy" @tap="resources(1)">搜索</button>
          <button class="action" v-for="option in options" :key="option.id" :disabled="busy" size="mini" @tap="selectOption(option)">
            {{ option.name }} {{ option.licensePlate || '' }} {{ option.cityName }}
          </button>
          <view v-if="!busy && !options.length">{{ selector === 'vehicles' && !term && !more ? '该门店暂无可选租赁车辆' : '本页暂无符合条件的选项' }}</view>
          <button class="action" v-if="more" :disabled="busy" @tap="resources(resourcePage + 1)">更多选项</button>
          <button class="action" :disabled="busy" @tap="selector = ''">收起选择</button>
        </view>
      </view>
      <view class="card">
        <view class="section-title">取车时间与套餐价格</view>
        <label v-for="field in dates" :key="field.key">{{ field.label }}
          <picker mode="date" :disabled="busy" :value="draft[field.key]" @change="changeDate(field.key, $event.detail.value)">
            <view>{{ draft[field.key] || '选择日期' }}</view>
          </picker>
        </label>
        <label>固定租期（1 至 30 天）<input v-model="draft.rentalDays" :disabled="busy" type="number" /></label>
        <view v-if="estimatePending">正在计算套餐原价</view>
        <view v-if="estimateError" class="error">{{ estimateError }}</view>
        <view>区间平均日租金 {{ quote ? '¥' + quote.averageDailyPrice : '待计算' }}</view>
        <view>套餐原价 {{ quote ? '¥' + quote.originalPrice : '待计算' }}</view>
        <label>特惠套餐售价（元）<input v-model="draft.packagePrice" :disabled="busy" type="number" /></label>
        <view>优惠金额 {{ discount === null ? '待计算' : '¥' + discount }}</view>
        <label>总名额（已占 {{ booked }}）<input v-model="draft.totalQuota" :disabled="busy" type="number" /></label>
        <label>排序<input v-model="draft.sort" :disabled="busy" type="number" /></label>
      </view>
      <view class="card">
        <view class="section-title">小程序内容预览 · 通用模板第 {{ terms.version }} 版</view>
        <picker v-if="returns.length > 1" :range="returns" range-key="name" :disabled="busy" :value="returnIndex" @change="returnIndex = Number($event.detail.value)"><view>预览还车门店 {{ selectedReturn?.name }}</view></picker>
        <view>套餐售价 ¥{{ draft.packagePrice }}<text v-if="quote"> · 套餐原价 ¥{{ quote.originalPrice }}</text><text v-if="discount > 0"> · 优惠 ¥{{ discount }}</text></view>
        <view>{{ rendered.announcement }}</view>
        <view class="section-title">套餐包含</view>
        <view v-for="(line, i) in rendered.includes" :key="i">{{ line }}</view>
        <view class="section-title">预订须知</view>
        <view v-for="(line, i) in rendered.notices" :key="i">{{ line }}</view>
        <view>通用模板由电脑管理端统一维护</view>
      </view>
      <view class="card">
        <view class="section-title">套餐图片与发布</view>
        <button v-if="!id" class="action" :disabled="busy" @tap="save(true)">保存停用草稿并添加图片</button>
        <view v-else>
          <button class="action" v-for="media in mediaTypes" :key="media.key" :disabled="busy" size="mini" @tap="upload(media.key)">{{ media.label }}</button>
          <view v-for="item in mediaItems" :key="item.purpose + item.assetId">
            <image style="width: 100%; height: 280rpx" v-if="item.purpose !== 'video'" mode="aspectFit" :src="item.url" />
            <view>{{ item.filename }}</view>
            <button class="action" size="mini" :disabled="busy" @tap="unlinkMedia(item)">移除引用</button>
          </view>
        </view>
        <label>启用套餐<switch :disabled="busy" :checked="draft.active" @change="draft.active = $event.detail.value" /></label>
        <view v-if="error" class="error">{{ error }}</view>
        <button class="action action-primary" :disabled="busy" @tap="save()">保存套餐</button>
        <button v-if="id && error" class="action" :disabled="busy" @tap="edit({id: id})">放弃本次修改并重新读取</button>
        <button v-if="newDraft" class="action" :disabled="busy" @tap="discard">放弃修改并解除本次图片引用（保留停用草稿）</button>
        <button class="action" :disabled="busy" @tap="closeForm">返回列表</button>
      </view>
    </template>
  </view>
</template>
<script setup>
import { saveMediaSource } from '../../utils/media-source.js'
import MediaSourcePicker from '../../components/MediaSourcePicker.vue'
import { computed, ref, watch } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
const mediaPicker = ref(null)
const mediaItems = ref([])
const base = '/ops/v1/special-offers'
const dates = [
  { key: 'availableStartDate', label: '可取车起始日期' },
  { key: 'availableEndDate', label: '可取车截止日期' }
]
const statuses = [
  { label: '全部状态', value: '' },
  { label: '已启用', value: 'active' },
  { label: '已停用', value: 'inactive' }
]
const mediaTypes = [
  { key: 'cover', label: '选择封面' },
  { key: 'gallery', label: '添加相册图片' }
]
const offers = ref([]),
  keyword = ref(''),
  filter = ref(0),
  page = ref(1),
  pages = ref(0),
  busy = ref(false),
  error = ref(''),
  draft = ref(null),
  id = ref('')
const vehicleName = ref(''),
  pickupStore = ref(null),
  returns = ref([]),
  terms = ref(null),
  booked = ref(0),
  selector = ref(''),
  term = ref(''),
  options = ref([]),
  more = ref(false),
  resourcePage = ref(1)
let applied = {}, owner = ''
const draftReferences = new Map()
async function run(action) {
  if (busy.value || !requireSession()) return
  busy.value = true
  error.value = ''
  try {
    await action()
  } catch (cause) {
    if (cause.statusCode === 401 || cause.statusCode === 403) {
      offers.value = []
      schedule.value = null
      pages.value = 0
    }
    error.value = cause.message || '请求失败'
  } finally {
    busy.value = false
  }
}
async function list(n) {
  if (n === 1) applied = { keyword: keyword.value, status: statuses[filter.value].value }
  const r = await request(base, { data: { ...applied, page: n, pageSize: 20 } })
  offers.value = n === 1 ? r.offers : [...offers.value, ...r.offers]
  page.value = n
  pages.value = r.pagination.pages
}
function search(n) {
  return run(() => list(n))
}

const version = ref(''), newDraft = ref(false), schedule = ref(null), scheduleId = ref('')
const returnIndex = ref(0), result = ref(null)
const estimateError = ref(''), estimatePending = ref(false)
const selectedReturn = computed(() => returns.value[returnIndex.value])
const destinations = computed(() => [...new Set(returns.value.map(s => s.cityName).filter(Boolean))].join('、'))
const rendered = computed(() => {
  const values = {
    租期天数: draft.value.rentalDays, 套餐价: draft.value.packagePrice,
    取车门店: pickupStore.value?.name || '待选择', 还车门店: selectedReturn.value?.name || '待选择'
  }
  const format = text => text.replace(/\{([^{}]+)\}/g, (_, key) => values[key])
  return {
    announcement: format(terms.value.announcement),
    includes: terms.value.packageIncludes.map(item => format(item.name) + ' · ' + format(item.description)),
    notices: terms.value.bookingNotices.map(format)
  }
})
const estimateInput = computed(() => {
  const { vehicleId, pickupStoreId, availableStartDate, availableEndDate, rentalDays } = draft.value || {}
  const days = Number(rentalDays)
  if (!vehicleId || !pickupStoreId || !availableStartDate || !availableEndDate || availableStartDate > availableEndDate || !Number.isInteger(days) || days < 1 || days > 30) return null
  return { vehicleId, pickupStoreId, availableStartDate, availableEndDate, rentalDays: days }
})
const estimateKey = computed(() => JSON.stringify(estimateInput.value))
const quote = computed(() => result.value?.key === estimateKey.value ? result.value.data : null)
const discount = computed(() => quote.value && Number(draft.value?.packagePrice) > 0
  ? Math.max(0, Math.round(quote.value.originalPrice * 100) - Math.round(Number(draft.value.packagePrice) * 100)) / 100
  : null)
watch(estimateKey, (key, _, onCleanup) => {
  result.value = null
  estimateError.value = ''
  const data = estimateInput.value
  estimatePending.value = Boolean(data)
  if (!data) return
  let stale = false
  const timer = setTimeout(async () => {
    try {
      const estimate = await request(base + '/estimate', { method: 'POST', data })
      if (!stale && key === estimateKey.value) result.value = { key, data: estimate }
    } catch (cause) {
      if (!stale && key === estimateKey.value) estimateError.value = cause.message || '套餐原价计算失败'
    } finally {
      if (!stale && key === estimateKey.value) estimatePending.value = false
    }
  }, 250)
  onCleanup(() => {
    stale = true
    clearTimeout(timer)
  })
})
function changeDate(key, value) {
  draft.value[key] = value
}
function edit(offer) {
  return run(async () => {
    const path = offer ? base + '/' + encodeURIComponent(offer.id) : ''
    const [o, template, media] = await Promise.all([path ? request(path) : null, request(base + '/template'), path ? request(path + '/assets') : []])
    id.value = o?.id || ''
    version.value = o?.updatedAt || ''
    newDraft.value = false
    draftReferences.clear()
    booked.value = o?.bookedCount || 0
    terms.value = template
    mediaItems.value = media
    selector.value = ''
    vehicleName.value = o?.vehicle.name || ''
    pickupStore.value = o?.pickupStore || null
    returns.value = o?.returnStores || []
    returnIndex.value = 0
    draft.value = {
      vehicleId: o?.vehicle.id || '', pickupStoreId: o?.pickupStore.id || '',
      packagePrice: o?.packagePrice ?? 1, rentalDays: o?.rentalDays ?? 1,
      totalQuota: o?.totalQuota ?? 1, sort: o?.sort ?? 0,
      availableStartDate: o?.availableTimeRange.start || '', availableEndDate: o?.availableTimeRange.end || '',
      active: o?.active ?? false
    }
  })
}
function openSelector(mode) {
  selector.value = mode
  term.value = ''
  options.value = []
  more.value = false
  return resources(1)
}
function eligible(store) {
  return !returns.value.some(s => s.id === store.id) && (store.cityId === pickupStore.value?.cityId || store.supportsCrossStoreReturn)
}
function resources(n) {
  return run(async () => {
    const vehicles = selector.value === 'vehicles'
    const data = { kind: vehicles ? 'vehicles' : 'stores', keyword: term.value, page: n, pageSize: 30 }
    if (vehicles) data.pickupStoreId = draft.value.pickupStoreId
    const r = await request(base + '/options', { data })
    const items = selector.value === 'returns' ? r.items.filter(eligible) : r.items
    options.value = n === 1 ? items : [...options.value, ...items]
    more.value = n < r.pagination.pages
    resourcePage.value = n
  })
}
function choose(o) {
  if (selector.value === 'pickup') {
    if (draft.value.pickupStoreId !== o.id) {
      draft.value.pickupStoreId = o.id
      draft.value.vehicleId = ''
      vehicleName.value = ''
      returns.value = []
      returnIndex.value = 0
    }
    pickupStore.value = o
  } else if (selector.value === 'vehicles') {
    draft.value.vehicleId = o.id
    vehicleName.value = [o.name, o.licensePlate].filter(Boolean).join(' · ')
  } else if (eligible(o)) {
    returns.value.push(o)
  }
  selector.value = ''
}
function selectOption(option) {
  const changedPickup = selector.value === 'pickup' && draft.value.pickupStoreId !== option.id
  choose(option)
  if (changedPickup) return openSelector('vehicles')
}
function removeStore(storeId) {
  returns.value = returns.value.filter(s => s.id !== storeId)
  returnIndex.value = 0
}
function save(stay = false) {
  return run(async () => {
    const data = { ...draft.value, active: stay ? false : draft.value.active, returnStoreIds: returns.value.map(s => s.id) }
    if (!data.vehicleId || !data.pickupStoreId || !data.returnStoreIds.length) throw new Error('请选择取车门店、车辆和还车门店')
    if (!data.availableStartDate || !data.availableEndDate || data.availableStartDate > data.availableEndDate) throw new Error('请核对取车日期范围')
    for (const field of ['packagePrice', 'rentalDays', 'totalQuota', 'sort']) {
      if (!/^\d+$/.test(String(data[field])) || !Number.isSafeInteger(Number(data[field]))) throw new Error('请输入有效的非负整数')
      data[field] = Number(data[field])
    }
    if (!data.packagePrice || !data.rentalDays || data.rentalDays > 30) throw new Error('请输入正整数套餐价和 1 至 30 天的租期')
    if (data.totalQuota < booked.value || (data.active && !data.totalQuota)) throw new Error('名额不能少于已占数量，启用时须大于零')
    if (id.value) data.expectedUpdatedAt = version.value
    const saved = await request(id.value ? base + '/' + encodeURIComponent(id.value) : base, { method: id.value ? 'PATCH' : 'POST', data })
    if (stay) {
      id.value = saved.id
      version.value = saved.updatedAt
      newDraft.value = true
      draft.value.active = false
    } else {
      draft.value = null
      await list(1)
    }
    uni.showToast({ title: stay ? '已保存停用草稿' : '套餐已保存' })
  })
}
function closeForm() {
  error.value = ''
  draft.value = null
  if (newDraft.value) return search(1)
}
function discard() {
  if (!newDraft.value) return
  return run(async () => {
    await request(base + '/' + encodeURIComponent(id.value) + '/discard', {
      method: 'POST', data: { expectedUpdatedAt: version.value, referenceIds: [...draftReferences.values()] }
    })
    draftReferences.clear()
    draft.value = null
    await list(1)
  })
}
function localTime(value) {
  return value ? new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ') : '待确认'
}
function openSchedule(offerId) {
  return run(async () => {
    const data = await request(base + '/' + encodeURIComponent(offerId) + '/schedule')
    scheduleId.value = offerId
    schedule.value = { ...data, items: data.items.map((item, key) => ({
      ...item, key, range: localTime(item.start) + ' 至 ' + localTime(item.end),
      deadline: item.dueAt ? localTime(item.dueAt) : ''
    })) }
  })
}
function openOrder(orderId) {
  uni.navigateTo({ url: '/pages/orders/detail?id=' + encodeURIComponent(orderId) })
}
function openExceptions() {
  uni.setStorageSync('specialOfferExceptionsAccount', getSessionAccountId())
  uni.switchTab({ url: '/pages/orders/index', fail: () => uni.removeStorageSync('specialOfferExceptionsAccount') })
}
function removeReference(item) {
  return request(mediaPath() + '/' + encodeURIComponent(item.assetId) + '?purpose=' + encodeURIComponent(item.purpose), { method: 'DELETE' })
}
function mediaPath() {
  return base + '/' + encodeURIComponent(id.value) + '/assets'
}
async function loadMedia() {
  mediaItems.value = await request(mediaPath())
}
function unlinkMedia(item) {
  return run(async () => {
    await removeReference(item)
    draftReferences.delete(item.purpose + ':' + item.assetId)
    await loadMedia()
  })
}
function upload(purpose) {
  return run(async () => {
    const source = await mediaPicker.value.choose('image', id.value)
    if (!source) return
    const asset = await saveMediaSource(mediaPath() + '/upload?purpose=' + purpose, source)
    if (newDraft.value && asset.referenceId) draftReferences.set(purpose + ':' + asset.assetId, asset.referenceId)
    await loadMedia()
    uni.showToast({ title: '图片已添加' })
  })
}
onShow(() => {
  const account = getSessionAccountId()
  if (owner !== account) {
    owner = account
    offers.value = []
    draft.value = null
    schedule.value = null
    draftReferences.clear()
    keyword.value = ''
    filter.value = 0
    pages.value = 0
  }
  if (schedule.value) return openSchedule(scheduleId.value)
  if (!draft.value) return search(1)
})
</script>

<style scoped>
.card {
  overflow-wrap: anywhere;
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
input:focus {
  border-color: var(--dd-action-primary);
}
</style>

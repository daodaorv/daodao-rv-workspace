<template>
  <view class="screen direction-b-screen">
    <MediaSourcePicker ref="mediaPicker" />
    <view v-if="error" class="error">{{ error }}</view>
    <template v-if="!draft">
      <view class="card">
        <input v-model.trim="keyword" placeholder="搜索线路、车辆或门店" />
        <picker :range="statuses" range-key="label" @change="filter = Number($event.detail.value)">
          <view>{{ statuses[filter].label }}</view>
        </picker>
        <button class="action" :disabled="busy" @tap="search(1)">查询套餐</button>
        <button class="action action-primary" :disabled="busy" @tap="edit()">新建套餐</button>
      </view>
      <view v-for="offer in offers" :key="offer.id" class="card"
        ><view class="section-title">{{ offer.route.from }} → {{ offer.route.to }} · {{ offer.active ? '已启用' : '已停用' }}</view
        ><view>{{ offer.vehicle.name }} · {{ offer.rentalDays }} 天 · ¥{{ offer.packagePrice }}</view
        ><view>已预订 {{ offer.bookedCount }}，剩余 {{ offer.remainingQuota }}</view
        ><button class="action" size="mini" :disabled="busy" @tap="edit(offer)">查看与编辑</button></view
      >
      <button class="action" v-if="page < pages" :disabled="busy" @tap="search(page + 1)">加载更多套餐</button
      ><view v-if="!busy && !offers.length && !error">暂无套餐</view>
    </template>
    <view v-else class="card">
      <label v-for="field in fields" :key="field.key"
        >{{ field.label }}<input v-model="draft[field.key]" :type="field.numeric ? 'number' : 'text'"
      /></label>
      <label v-for="field in dates" :key="field.key"
        >{{ field.label
        }}<picker mode="date" @change="draft[field.key] = $event.detail.value"
          ><view>{{ draft[field.key] || '选择日期' }}</view></picker
        ></label
      >
      <view>车辆：{{ vehicleName || '待选择' }}</view
      ><view>取车门店：{{ pickupName || '待选择' }}</view
      ><view>候选还车门店：</view
      ><button class="action" v-for="store in returns" :key="store.id" size="mini" @tap="removeStore(store.id)">
        {{ store.name }} ×
      </button>
      <view
        ><button class="action"
          v-for="mode in modes"
          :key="mode.key"
          size="mini"
          :disabled="busy"
          @tap="openSelector(mode.key)"
        >
          {{ mode.label }}
        </button></view
      >
      <view v-if="selector" class="card"
        ><input v-model.trim="term" placeholder="搜索名称或车牌" /><button class="action"
          :disabled="busy"
          @tap="resources(1)"
        >
          搜索</button
        ><button class="action" v-for="option in options" :key="option.id" size="mini" @tap="choose(option)">
          {{ option.name }} {{ option.licensePlate || '' }}</button
        ><button class="action" v-if="more" :disabled="busy" @tap="resources(resourcePage + 1)">更多选项</button
        ><button class="action" @tap="selector = ''">收起选择</button></view
      >
      <label>套餐公告<textarea v-model="draft.announcement" maxlength="200" /></label
      ><label>套餐包含（每行填写名称 | 说明）<textarea v-model="includesText" maxlength="4000" /></label
      ><label>预订须知（每行一条）<textarea v-model="notices" maxlength="2500" /></label>
      <label>启用套餐<switch :checked="draft.active" @change="draft.active = $event.detail.value" /></label>
      <view v-if="id"
        ><button class="action"
          v-for="media in mediaTypes"
          :key="media.key"
          :disabled="busy"
          size="mini"
          @tap="upload(media.key)"
        >
          {{ media.label }}
        </button></view
      >
      <view v-for="item in mediaItems" :key="item.purpose + item.assetId">
        {{ item.filename }}
        <button class="action" size="mini" :disabled="busy" @tap="unlinkMedia(item)">移除引用</button>
      </view>
      <button class="action action-primary" :disabled="busy" @tap="save">保存套餐</button
      ><button class="action" :disabled="busy" @tap="draft = null">返回列表</button>
    </view>
  </view>
</template>
<script setup>
import { saveMediaSource } from '../../utils/media-source.js'
import MediaSourcePicker from '../../components/MediaSourcePicker.vue'
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { request, requireSession } from '../../utils/api.js'
const mediaPicker = ref(null)
const mediaItems = ref([])
const base = '/ops/v1/special-offers'
const fields = Object.entries({
  routeKey: '线路编号',
  routeFrom: '出发地',
  routeTo: '目的地',
  packagePrice: '套餐价（元）',
  originalPrice: '原价（元）',
  rentalDays: '租期天数',
  totalQuota: '总名额',
  sort: '排序'
}).map(([key, label], i) => ({ key, label, numeric: i >= 3 }))
const dates = [
  { key: 'availableStartDate', label: '可取车起始日期' },
  { key: 'availableEndDate', label: '可取车截止日期' }
]
const modes = [
  { key: 'vehicles', label: '选择车辆' },
  { key: 'pickup', label: '选择取车门店' },
  { key: 'returns', label: '添加还车门店' }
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
  pickupName = ref(''),
  returns = ref([]),
  includesText = ref(''),
  notices = ref(''),
  selector = ref(''),
  term = ref(''),
  options = ref([]),
  more = ref(false),
  resourcePage = ref(1)
let applied = {}
async function run(action) {
  if (busy.value || !requireSession()) return
  busy.value = true
  error.value = ''
  try {
    await action()
  } catch (cause) {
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
function edit(offer) {
  return run(async () => {
    const o = offer ? await request(base + '/' + encodeURIComponent(offer.id)) : null
    id.value = o?.id || ''
    mediaItems.value = []
    if (id.value) await loadMedia()
    selector.value = ''
    vehicleName.value = o?.vehicle.name || ''
    pickupName.value = o?.pickupStore.name || ''
    returns.value = o?.returnStores || []
    notices.value = (o?.bookingNotices || []).join('\n')
    includesText.value = (o?.packageIncludes || [])
      .map((item) => item.name + ' | ' + item.description)
      .join('\n')
    draft.value = {
      routeKey: o?.routeKey || '',
      routeFrom: o?.route.from || '',
      routeTo: o?.route.to || '',
      vehicleId: o?.vehicle.id || '',
      pickupStoreId: o?.pickupStore.id || '',
      packagePrice: o?.packagePrice ?? 1,
      originalPrice: o?.originalPrice ?? 0,
      rentalDays: o?.rentalDays ?? 1,
      totalQuota: o?.totalQuota ?? 1,
      sort: o?.sort ?? 0,
      availableStartDate: o?.availableTimeRange.start || '',
      availableEndDate: o?.availableTimeRange.end || '',
      announcement: o?.announcement || '',
      active: o?.active ?? false
    }
  })
}
function openSelector(mode) {
  selector.value = mode
  term.value = ''
  options.value = []
  more.value = false
  resources(1)
}
function resources(n) {
  return run(async () => {
    const r = await request(base + '/resources', {
      data: { kind: selector.value === 'vehicles' ? 'vehicles' : 'stores', keyword: term.value, page: n }
    })
    options.value = n === 1 ? r.items : [...options.value, ...r.items]
    more.value = r.more
    resourcePage.value = n
  })
}
function choose(o) {
  if (selector.value === 'vehicles') {
    draft.value.vehicleId = o.id
    vehicleName.value = o.name
    draft.value.pickupStoreId = o.storeId
    pickupName.value = o.store?.name || ''
  } else if (selector.value === 'pickup') {
    draft.value.pickupStoreId = o.id
    pickupName.value = o.name
  } else if (!returns.value.some((s) => s.id === o.id)) {
    returns.value.push(o)
  }
  selector.value = ''
}
function removeStore(storeId) {
  returns.value = returns.value.filter((s) => s.id !== storeId)
}
function save() {
  return run(async () => {
    const lines = (text) =>
      text
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
    const packageIncludes = lines(includesText.value).map((line) => {
      const i = line.indexOf('|')
      if (i < 1 || !line.slice(i + 1).trim()) throw new Error('请按名称 | 说明填写套餐包含')
      return { name: line.slice(0, i).trim(), description: line.slice(i + 1).trim() }
    })
    const data = {
      ...draft.value,
      packageIncludes,
      bookingNotices: lines(notices.value),
      returnStoreIds: returns.value.map((s) => s.id)
    }
    await request(id.value ? base + '/' + encodeURIComponent(id.value) : base, {
      method: id.value ? 'PATCH' : 'POST',
      data
    })
    draft.value = null
    await list(1)
    uni.showToast({ title: '套餐已保存' })
  })
}
function mediaPath() {
  return base + '/' + encodeURIComponent(id.value) + '/assets'
}
async function loadMedia() {
  mediaItems.value = await request(mediaPath())
}
function unlinkMedia(item) {
  return run(async () => {
    await request(mediaPath() + '/' + encodeURIComponent(item.assetId) + '?purpose=' + encodeURIComponent(item.purpose), { method: 'DELETE' })
    await loadMedia()
  })
}
function upload(purpose) {
  return run(async () => {
    const source = await mediaPicker.value.choose('image', draft.value?.routeKey)
    if (!source) return
    await saveMediaSource(mediaPath() + '/upload?purpose=' + purpose, source)
    await loadMedia()
    uni.showToast({ title: '图片已添加' })
  })
}
onShow(() => {
  if (!draft.value) search(1)
})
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
</style>

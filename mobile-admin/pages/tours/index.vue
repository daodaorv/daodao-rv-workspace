<template>
  <view class="screen direction-b-screen operation-screen">
    <view v-if="identityError" class="error">{{ identityError }}</view>
    <view class="card">
      <view v-if="canBook || canManage" class="mode-tabs">
        <button v-if="canBook" class="action" :class="{ 'mode-selected': mode === 'bookings' }" :aria-pressed="mode === 'bookings'" @tap="choose('bookings')">旅游订单</button>
        <button v-if="canManage" class="action" :class="{ 'mode-selected': mode === 'products' }" :aria-pressed="mode === 'products'" @tap="choose('products')">旅游产品</button>
      </view>
      <form v-if="mode" @submit="load(1)">
        <input v-if="mode === 'products'" v-model.trim="keyword" placeholder="线路名称或目的地" />
        <input v-else v-model.trim="tourId" placeholder="旅游产品编号（选填）" />
        <picker v-if="mode === 'bookings'" :range="batchFilters" range-key="name" :value="batchFilter" @change="batchFilter = Number($event.detail.value)"><view>团期状态：{{ batchFilters[batchFilter].name }}</view></picker>
        <picker :range="states" range-key="name" :value="filter" @change="filter = Number($event.detail.value)"><view>筛选状态：{{ states[filter].name }}</view></picker>
        <button class="action" :class="{ 'action-primary': !detail && !creating }" form-type="submit" :disabled="busy">查询</button>
      </form>
    </view>
    <TourCreate v-if="mode === 'products' && canManage" :primary="!detail" @editing="creating = $event" @created="load(1)" />
    <view v-if="error" class="error">{{ error }}</view><view v-if="busy">正在处理</view><view v-else-if="mode && !rows.length">暂无符合条件的记录</view>
    <view v-for="row in rows" :key="row.id" class="card">
      <template v-if="mode === 'bookings'">
        <view class="section-title">{{ row.tourTitle }} · {{ row.statusText }}</view><view>订单号：{{ row.orderNo }}</view><view>团期：{{ row.batchDate }} · {{ row.batchStatusText }}</view>
        <view>成人 {{ row.adults }} 人 · 儿童 {{ row.children }} 人 · 实付 ¥{{ row.actualAmount }}</view>
        <view>联系人：{{ row.contactName }} {{ row.contactPhone }}</view>
        <TourRefunds :booking="row" :manage="canManage" @changed="load(1)" />
        <button class="action" v-if="canManage && next[row.status] && next[row.status].code === row.batchStatus" size="mini" :disabled="busy" @tap="advance(row)">{{ next[row.status].name }}</button>
      </template>
      <template v-else>
        <view class="section-title">{{ row.title }} · {{ row.status === 'active' ? '已上架' : '已下架' }}</view><view>{{ row.destination }} · {{ row.days }} 天 · ¥{{ row.minPrice }} 起</view>
        <button class="action" size="mini" :disabled="busy" @tap="openProduct(row.id)">查看线路和团期</button>
        <template v-if="detail?.id === row.id">
          <label>成人价（元）<input v-model="detail.pricePerPerson" type="digit" /></label>
          <label>儿童价（元）<input v-model="detail.childPrice" type="digit" /></label>
          <label>最低成团人数<input v-model="detail.minPeople" type="number" /></label>
          <label>最多报名人数<input v-model="detail.maxPeople" type="number" /></label>
          <label>线路公告<textarea v-model="detail.announcement" /></label>
          <label>热门线路<switch :checked="detail.isHot" @change="detail.isHot = $event.detail.value" /></label>
          <label v-for="field in textFields" :key="field.key">{{ field.label }}（每行一条）<textarea v-model="textDraft[field.key]" /></label>
          <view>取消规则</view><view v-for="(policy, i) in detail.cancellationPolicy" :key="i"><input v-model.trim="policy.condition" placeholder="适用条件" /><input v-model.trim="policy.result" placeholder="处理结果" /><button class="action" size="mini" @tap="detail.cancellationPolicy.splice(i,1)">移除此规则</button></view>
          <button class="action" size="mini" @tap="addPolicy">添加取消规则</button>
          <label>上架销售<switch :checked="detail.status === 'active'" @change="detail.status = $event.detail.value ? 'active' : 'inactive'" /></label>
          <button class="action action-primary" :disabled="busy" @tap="saveProduct">保存产品</button>
          <TourImages :tour="detail" @images="applyImages" />
          <view v-for="batch in detail.batches" :key="batch.id" class="card"><view>已报名 {{ batch.currentPeople }} 人</view>
            <picker mode="date" :value="batch.departureDate" @change="batch.departureDate = $event.detail.value"><view>出发日期：{{ batch.departureDate }}</view></picker>
            <picker :range="batches" range-key="name" :value="batchIndex(batch.status)" @change="batch.status = batches[Number($event.detail.value)].code"><view>团期状态：{{ batchLabel(batch.status) }}</view></picker>
            <label>人数上限<input v-model="batch.maxPeople" type="number" /></label><button class="action" size="mini" :disabled="busy" @tap="saveBatch(batch)">保存团期</button>
            <TourCalendar :key="batch.id" :batch="batch" :tour="detail" />
          </view>
        </template>
      </template>
    </view>
    <button class="action" v-if="page < pages" size="mini" :disabled="busy" @tap="load(page + 1)">更多订单</button>
  </view>
</template>
<script setup>
import TourRefunds from '../../components/TourRefunds.vue'
import TourCreate from '../../components/TourCreate.vue'
import TourCalendar from '../../components/TourCalendar.vue'
import TourImages from '../../components/TourImages.vue'
import { computed, ref, watch } from 'vue'
import { request } from '../../utils/api.js'
import { useStaffIdentity } from '../../utils/staff-identity.js'
const { identity, identityError } = useStaffIdentity()
const canBook = computed(() => identity.value?.isPlatform && identity.value.permissions.includes('tour.bookings.view'))
const canManage = computed(() => identity.value?.isPlatform && identity.value.permissions.includes('tour.resources.manage'))
const options = pairs => pairs.map(([code, name]) => ({ code, name }))
const bookings = options([['','全部'],['pending_payment','待支付'],['paid','已付款'],['confirmed','已确认'],['departed','已出发'],['completed','已完成'],['cancelled','已取消']])
const products = options([['all','全部'],['active','已上架'],['inactive','已下架']])
const batches = options([['recruiting','招募中'],['confirmed','已成团'],['departed','已出发'],['completed','已完成'],['cancelled','已取消']])
const batchFilters = [{ code: '', name: '全部' }, ...batches]
const batchFilter = ref(0)
const textFields = [{ key: 'tags', label: '标签' }, { key: 'priceIncludes', label: '费用包含' }, { key: 'priceExcludes', label: '费用不含' }, { key: 'bookingNotices', label: '预订须知' }]
const textDraft = ref({})
function addPolicy() { detail.value.cancellationPolicy.push({ condition: '', result: '' }) }
const next = { paid: { code: 'confirmed', name: '确认成团' }, confirmed: { code: 'departed', name: '确认出发' }, departed: { code: 'completed', name: '完成行程' } }
const mode = ref(''), filter = ref(0), keyword = ref(''), tourId = ref(''), detail = ref(null), rows = ref([]), busy = ref(false), error = ref(''), page = ref(0), pages = ref(0)
const creating = ref(false)
const states = computed(() => mode.value === 'products' ? products : bookings)
let version = 0, applied = {}
const base = '/ops/v1/tours'
function applyImages(result) { if (detail.value?.id === result.id) { detail.value.images = result.images; detail.value.coverImage = result.coverImage } }
function batchIndex(code) { return Math.max(0, batches.findIndex(item => item.code === code)) }
function batchLabel(code) { return batches.find(item => item.code === code)?.name || '待核对' }
function choose(value) { if (value !== 'products') creating.value = false; mode.value = value; filter.value = 0; load(1) }
watch([canManage, canBook], () => {
  if (canBook.value || canManage.value) choose(canBook.value ? 'bookings' : 'products')
  else { version++; rows.value = []; detail.value = null; mode.value = ''; creating.value = false; busy.value = false }
})
async function load(n) {
  const current = ++version, product = mode.value === 'products'
  if (n === 1) { rows.value = []; detail.value = null; page.value = 0; pages.value = 0; applied = { status: states.value[filter.value].code || undefined, ...(product ? { keyword: keyword.value || undefined } : { tourId: tourId.value || undefined, batchStatus: batchFilters[batchFilter.value].code || undefined }) } }
  busy.value = true; error.value = ''
  try {
    const result = await request(product ? base : base + '/bookings', { data: product ? applied : { ...applied, page: n, pageSize: 20 } })
    if (current !== version) return
    rows.value.push(...(product ? result : result.bookings)); page.value = n; pages.value = product ? 1 : result.pagination.pages
  } catch (cause) { if (current === version) error.value = cause.message }
  finally { if (current === version) busy.value = false }
}
async function openProduct(id) {
  const current = ++version; busy.value = true; error.value = ''
  try { const result = await request(base + '/' + encodeURIComponent(id)); if (version === current) { detail.value = result; textDraft.value = Object.fromEntries(textFields.map(field => [field.key, result[field.key].join('\n')])) } }
  catch (cause) { if (version === current) error.value = cause.message }
  finally { if (version === current) busy.value = false }
}
async function patch(path, data, title) {
  if (busy.value) return
  const current = version
  const confirm = await uni.showModal({ title, content: '确认后将同步更新旅游管理记录。' })
  if (!confirm.confirm || current !== version || busy.value) return
  busy.value = true; error.value = ''
  try { await request(base + path, { method: 'PATCH', data }); if (current === version) await load(1) }
  catch (cause) { if (current === version) error.value = cause.message }
  finally { if (current === version) busy.value = false }
}
function advance(row) { const action = next[row.status]; return patch('/bookings/' + encodeURIComponent(row.orderNo) + '/status', { status: action.code }, action.name) }
function saveProduct() {
  const { id, pricePerPerson, childPrice, minPeople, maxPeople, announcement, status, isHot, cancellationPolicy } = detail.value
  if ([pricePerPerson, childPrice, minPeople, maxPeople].some(value => String(value).trim() === '')) { error.value = '请填写价格及成团人数'; return }
  if (cancellationPolicy.some(item => !item.condition || !item.result)) { error.value = '请填全取消规则的条件和处理结果'; return }
  const lists = Object.fromEntries(textFields.map(field => [field.key, textDraft.value[field.key].split('\n').map(line => line.trim()).filter(Boolean)]))
  return patch('/' + encodeURIComponent(id), { ...lists, isHot, cancellationPolicy, pricePerPerson: Number(pricePerPerson), childPrice: Number(childPrice), minPeople: Number(minPeople), maxPeople: Number(maxPeople), announcement, status }, '保存旅游产品')
}
function saveBatch(batch) { return patch('/batches/' + encodeURIComponent(batch.id), { departureDate: batch.departureDate, maxPeople: Number(batch.maxPeople), status: batch.status }, '保存旅游团期') }
</script>

<style scoped src="../../styles/operations-direction-b.css"></style>
<style scoped src="../../styles/tour-mode-tabs.css"></style>

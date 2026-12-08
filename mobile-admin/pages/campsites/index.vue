<template>
  <view class="screen direction-b-screen operation-screen">
    <MediaSourcePicker ref="mediaPicker" />
    <view v-if="canView || canManage" class="mode-tabs">
      <button v-if="canView" class="action" :class="{ 'mode-selected': !resources }" :aria-pressed="!resources" @tap="choose(false)">营地预订</button>
      <button v-if="canManage" class="action" :class="{ 'mode-selected': resources }" :aria-pressed="resources" @tap="choose(true)">营地资源</button>
    </view>
    <view v-if="identityError || error" class="error">{{ identityError || error }}</view>
    <template v-if="canView || canManage">
      <view class="card">
        <button class="action" v-if="resources" :disabled="busy" @tap="create">新建营地</button>
        <input v-if="resources" v-model.trim="keyword" placeholder="营地名称或地址" />
        <picker v-else :range="bookingOptions" range-key="name" :value="campsiteIndex" @change="campsiteIndex = Number($event.detail.value)"><view>营地：{{ bookingOptions[campsiteIndex].name }}</view></picker>
        <picker :range="filters" range-key="name" :value="filterIndex" @change="filterIndex = Number($event.detail.value)"><view>状态：{{ filters[filterIndex].name }}</view></picker>
        <button class="action" :class="{ 'action-primary': !draft }" :disabled="busy" @tap="load(1)">查询列表</button>
      </view>
      <view v-for="item in rows" :key="item.id" class="card">
        <button class="action" v-if="resources" :disabled="busy" @tap="open(item.id)">{{ item.name }}</button>
        <template v-else><view class="section-title">{{ item.campsiteName }} · {{ item.siteTypeName }}</view><view>{{ item.orderNo }} · {{ item.statusText }}</view>
          <view>{{ item.checkInDate.slice(0,10) }} 至 {{ item.checkOutDate.slice(0,10) }} · {{ item.guests }} 人</view>
          <view>{{ item.contactName }} {{ item.contactPhone }}</view>
          <TourRefunds campsite :booking="item" :manage="canManage" @changed="load(1)" />
          <button class="action" v-if="canOperate && item.canOperate && next[item.status]" :disabled="busy" size="mini" @tap="advance(item)">{{ next[item.status].name }}</button>
        </template>
      </view>
      <view v-if="!rows.length && !busy">暂无记录</view><button class="action" v-if="page < pages" :disabled="busy" @tap="load(page + 1)">更多订单</button>
      <view v-if="resources && draft" class="card">
        <label>营地名称<input v-model.trim="draft.name" /></label><label>类型<input v-model.trim="draft.type" /></label><label>地址<input v-model.trim="draft.address" /></label>
        <picker :range="stores" range-key="name" @change="draft.responsibleStoreId = stores[Number($event.detail.value)].id"><view>责任门店：{{ storeName }}</view></picker>
        <template v-if="!draft.id"><label>纬度<input v-model="draft.latitude" type="text" /></label><label>经度<input v-model="draft.longitude" type="text" /></label><label>封面图片地址<input v-model.trim="draft.coverImage" /></label><button class="action" :disabled="busy" size="mini" @tap="chooseCover">选择封面图片</button><image v-if="draft.coverImage" :src="draft.coverImage" mode="aspectFit" /></template>
        <label>营地描述<textarea v-model.trim="draft.description" /></label><label>起价（元）<input v-model="draft.minPrice" type="digit" /></label>
        <label>上架<switch :checked="draft.status === 'active'" @change="draft.status = $event.detail.value ? 'active' : 'inactive'" /></label>
        <label>热门营地<switch :checked="draft.isHot" @change="draft.isHot = $event.detail.value" /></label>
        <template v-if="draft.id">
          <label>公告<textarea v-model.trim="draft.announcement" /></label>
          <label v-for="field in textFields" :key="field.key">{{ field.label }}（每行一项）<textarea v-model="textDraft[field.key]" /></label>
          <view v-for="(item, i) in draft.facilities" :key="i"><label>设施名称<input v-model.trim="item.name" /></label><label>设施图标<input v-model.trim="item.icon" /></label><button class="action" size="mini" @tap="draft.facilities.splice(i, 1)">移除设施</button></view>
          <button class="action" size="mini" @tap="addFacility">新增设施</button>
          <view v-for="(item, i) in draft.cancellationPolicy" :key="i"><label>退订条件<input v-model.trim="item.condition" /></label><label>退订结果<input v-model.trim="item.result" /></label><button class="action" size="mini" @tap="draft.cancellationPolicy.splice(i, 1)">移除退订规则</button></view>
          <button class="action" size="mini" @tap="addPolicy">新增退订规则</button>
        </template>
        <button class="action action-primary" :disabled="busy" @tap="save">保存营地</button>
        <template v-if="draft.id"><TourImages :key="draft.id" campsite :tour="draft" @images="updateImages" />
          <button class="action" :disabled="busy" @tap="addSite">新增营位类型</button>
          <view v-for="site in draft.siteTypes" :key="site.id" class="card"><label>营位名称<input v-model.trim="site.name" /></label><label>营位描述<input v-model.trim="site.description" /></label><label>面积（平方米）<input v-model="site.area" type="number" /></label><label>可住人数<input v-model="site.capacity" type="number" /></label><label>价格（元）<input v-model="site.price" type="digit" /></label><label>库存<input v-model="site.totalStock" type="number" /></label><label>开放营位<switch :checked="site.status === 'active'" @change="site.status = $event.detail.value ? 'active' : 'inactive'" /></label>
            <button class="action" :disabled="busy" @tap="saveSite(site)">保存营位</button><TourCalendar v-if="site.id" campsite :batch="site" :tour="draft" /></view>
        </template>
      </view>
    </template>
  </view>
</template>
<script setup>
import MediaSourcePicker from '../../components/MediaSourcePicker.vue'
import { computed, ref, watch } from 'vue'
import { useStaffIdentity } from '../../utils/staff-identity.js'
import { request, uploadPhoto } from '../../utils/api.js'
import TourImages from '../../components/TourImages.vue'
import TourCalendar from '../../components/TourCalendar.vue'
import TourRefunds from '../../components/TourRefunds.vue'
const mediaPicker = ref(null)
const { identity, identityError } = useStaffIdentity()
const canView = computed(() => identity.value?.permissions.includes('campsite.bookings.view'))
const canManage = computed(() => identity.value?.isPlatform && identity.value.permissions.includes('campsite.resources.manage'))
const canOperate = computed(() => identity.value?.permissions.includes('campsite.bookings.operate'))
const base = '/ops/v1/campsites', next = { paid: { name: '确认预订', status: 'confirmed' }, confirmed: { name: '确认入住', status: 'checked_in' }, checked_in: { name: '确认离营', status: 'checked_out' } }
const resources = ref(false), rows = ref([]), draft = ref(null), stores = ref([]), busy = ref(false), error = ref(''), page = ref(0), pages = ref(0)
const keyword = ref(''), campsiteIndex = ref(0), bookingOptions = ref([{ id: '', name: '全部营地' }]), filterIndex = ref(0)
const resourceStatuses = [{ name: '全部', value: 'all' }, { name: '已上架', value: 'active' }, { name: '已下架', value: 'inactive' }]
const bookingStatuses = Object.entries({ '': '全部', pending_payment: '待支付', paid: '已支付', confirmed: '已确认', checked_in: '已入住', checked_out: '已离营', completed: '已归档', cancelled: '已取消' }).map(([value,name]) => ({ value, name }))
const filters = computed(() => resources.value ? resourceStatuses : bookingStatuses)
let applied = {}
const storeName = computed(() => stores.value.find(store => store.id === draft.value?.responsibleStoreId)?.name || '请选择')
const textFields = [{ key: 'tags', label: '标签' }, { key: 'features', label: '特色' }, { key: 'checkInNotices', label: '入住须知' }]
const textDraft = ref({})
watch(draft, value => { for (const { key } of textFields) textDraft.value[key] = (value?.[key] || []).join('\n') })
function addFacility() { draft.value.facilities.push({ name: '', icon: '' }) }
function addPolicy() { draft.value.cancellationPolicy.push({ condition: '', result: '' }) }
let generation = 0
async function run(operation) {
  if (busy.value) return
  const current = generation; busy.value = true; error.value = ''
  try { await operation(() => current === generation) } catch (cause) { if (current === generation) error.value = cause.message || '营地操作失败' }
  finally { if (current === generation) busy.value = false }
}
function choose(value) { generation++; busy.value = false; resources.value = value; filterIndex.value = 0; keyword.value = ''; campsiteIndex.value = 0; rows.value = []; draft.value = null; page.value = 0; pages.value = 0; load(1) }
watch(identity, current => { if (current && (canView.value || canManage.value)) choose(!canView.value); else { generation++; draft.value = null; rows.value = []; busy.value = false } })
async function fetchPage(n, active) {
  const product = resources.value
  if (n === 1) applied = product ? { status: filters.value[filterIndex.value].value, keyword: keyword.value } : { status: filters.value[filterIndex.value].value, campsiteId: bookingOptions.value[campsiteIndex.value]?.id }
  const response = await request(product ? base : base + '/bookings', { data: product ? applied : { ...applied, page: n, pageSize: 20 } })
  if (!active()) return
  rows.value = [...(n === 1 ? [] : rows.value), ...(product ? response : response.bookings)]; page.value = n; pages.value = product ? 1 : response.pagination.pages
  if (!product && n === 1) {
    const options = await request(base + '/booking-options')
    if (active()) { bookingOptions.value = [{ id: '', name: '全部营地' }, ...options]; campsiteIndex.value = Math.max(0, bookingOptions.value.findIndex(item => item.id === applied.campsiteId)) }
  }
  if (product) { const options = await request(base + '/store-options'); if (active()) stores.value = options }
}
function load(n) { return run(active => fetchPage(n, active)) }
function chooseCover() { return run(async active => {
  const item = draft.value
  const source = await mediaPicker.value.choose('image', item.name)
  if (!source || !active() || draft.value !== item) return
  const asset = source.asset || await uploadPhoto('/ops/v1/campsites/assets/draft', source.file)
  if (active() && draft.value === item) item.coverImage = asset.url
}) }
function create() { draft.value = { name: '', type: '', address: '', latitude: '', longitude: '', coverImage: '', description: '', minPrice: '', status: 'inactive', isHot: false, responsibleStoreId: '' } }
function open(id) { return run(async active => { const result = await request(base + '/' + encodeURIComponent(id)); if (active()) draft.value = result }) }
function updateImages(result) { if (draft.value?.id === result.id) { draft.value.images = result.images; draft.value.coverImage = result.coverImage } }
function save() { return run(async active => {
  const { id, name, type, address, latitude, longitude, coverImage, description, minPrice, status, isHot, responsibleStoreId } = draft.value
  if (!name || !type || !address || !description || !responsibleStoreId || String(minPrice).trim() === '' || (!id && [latitude,longitude,coverImage].some(v => String(v).trim() === ''))) throw Error('请填写营地资料并选择责任门店')
  const result = await request(id ? base + '/' + encodeURIComponent(id) : base, { method: id ? 'PATCH' : 'POST', data: { name, type, address, description, minPrice, status, isHot, responsibleStoreId, ...(id ? { announcement: draft.value.announcement, facilities: draft.value.facilities, cancellationPolicy: draft.value.cancellationPolicy, ...Object.fromEntries(textFields.map(({ key }) => [key, textDraft.value[key].split(/\r?\n/).map(line => line.trim()).filter(Boolean)])) } : { latitude, longitude, coverImage }) } })
  if (active()) { draft.value = result; await fetchPage(1, active) }
}) }
function addSite() { if (!draft.value.siteTypes.some(site => !site.id)) draft.value.siteTypes.push({ name: '', description: '', area: 1, capacity: 1, price: 0, totalStock: 0, status: 'inactive' }) }
function saveSite(site) { return run(async active => {
  const path = base + '/' + encodeURIComponent(draft.value.id)
  const data = { name: site.name, description: site.description, area: site.area, capacity: site.capacity, price: site.price, totalStock: site.totalStock, status: site.status }
  if (!data.name || !data.description) throw Error('请填写营位名称和描述')
  const result = await request(site.id ? base + '/site-types/' + encodeURIComponent(site.id) : path + '/site-types', { method: site.id ? 'PATCH' : 'POST', data })
  const saved = site.id ? result : await request(path)
  if (active()) draft.value = saved
}) }
function advance(item) { return run(async active => {
  const action = next[item.status]
  const ok = await new Promise(resolve => uni.showModal({ title: action.name, content: item.orderNo, success: r => resolve(r.confirm), fail: () => resolve(false) }))
  if (ok && active()) { await request(base + '/bookings/' + encodeURIComponent(item.orderNo) + '/status', { method: 'PATCH', data: { status: action.status } }); if (active()) await fetchPage(1, active) }
}) }
</script>

<style scoped src="../../styles/operations-direction-b.css"></style>
<style scoped src="../../styles/tour-mode-tabs.css"></style>

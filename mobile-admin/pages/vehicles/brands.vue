<template>
  <view class="screen direction-b-screen">
    <MediaSourcePicker ref="mediaPicker" />
    <form class="card" @submit="search">
      <input v-model="keyword" placeholder="品牌或型号" confirm-type="search" @confirm="search" />
      <picker :range="types" range-key="label" :value="selected" @change="selected = Number($event.detail.value)"><view>车型：{{ types[selected].label }}</view></picker>
      <button class="action" :class="{ 'action-primary': !draft }" form-type="submit">查询品牌型号</button>
    </form>
    <button class="action action-secondary" v-if="canManage && !draft" size="mini" @tap="edit()">新增品牌型号</button>
    <button class="action action-secondary" v-if="canManage && !draft" size="mini" :disabled="saving" @tap="chooseSpreadsheet">从微信聊天导入表格</button>
    <view v-if="canManage && importResult" class="card">
      <view>新增 {{ importResult.created }} 条，更新 {{ importResult.updated }} 条，失败 {{ importResult.errors.length }} 条</view>
      <view v-for="item in importResult.errors.slice(0, shownErrors)" :key="item.row">第 {{ item.row }} 行：{{ item.message }}</view>
      <button class="action action-secondary" v-if="shownErrors < importResult.errors.length" size="mini" @tap="shownErrors += 20">查看更多错误</button>
    </view>
    <form v-if="canManage && draft" class="card" @submit="saveProfile">
      <view class="section-title">{{ draft.id ? '编辑品牌型号' : '新增品牌型号' }}</view>
      <label>品牌<input v-model="draft.brand" maxlength="80" /></label>
      <label>型号<input v-model="draft.model" maxlength="120" /></label>
      <picker :range="VEHICLE_TYPE_OPTIONS" range-key="label" :value="draft.typeIndex" @change="draft.typeIndex = Number($event.detail.value)"><view>车型：{{ VEHICLE_TYPE_OPTIONS[draft.typeIndex]?.label || '请选择' }}</view></picker>
      <label>基础日租金（元）<input v-model="draft.price" type="digit" /></label>
      <label>座位数<input v-model="draft.seats" type="number" /></label>
      <label>卧位数<input v-model="draft.beds" type="number" /></label>
      <label>燃料类型<input v-model="draft.fuelType" maxlength="40" /></label>
      <label>变速箱<input v-model="draft.transmission" maxlength="40" /></label>
      <VehicleSpecificationFields :draft="draft" />
      <view v-for="(image, index) in draft.images" :key="image">
        <image class="thumbnail" :src="image" mode="aspectFill" @tap="preview(draft.images, index)" />
        <view>{{ index === 0 ? '主图' : '轮播图 ' + (index + 1) }}</view>
        <button class="action action-secondary" v-if="index" size="mini" :disabled="saving" @tap="setCover(index)">设为主图</button>
        <button class="action action-secondary" size="mini" :disabled="saving" @tap="removeImage(index)">移除图片</button>
      </view>
      <button class="action action-secondary" size="mini" :disabled="saving || draft.images.length >= 5" @tap="addDraftImage">添加车型图片</button>
      <BrandDescriptionEditor :media-busy="saving" @insert-media="appendMedia($event.kind, $event.position)" removable :document="draft.description" @update="updateDescription" @editing="draft.editingDescription = $event" />
      <view v-if="formError" class="error">{{ formError }}</view>
      <button class="action action-primary" form-type="submit" :disabled="saving || draft.editingDescription">保存</button>
      <button class="action action-secondary" size="mini" :disabled="saving" @tap="draft = null">取消</button>
    </form>
    <view v-for="row in rows" :key="row.id" class="card">
      <image v-if="row.images?.length" class="thumbnail" :src="row.images[0]" mode="aspectFill" @tap="preview(row.images, 0)" />
      <view>{{ row.brand }} · {{ row.model }}</view>
      <view>{{ getVehicleTypeLabel(row.vehicleType) }} · {{ row.status === 'active' ? '已启用' : '已停用' }}</view>
      <view>{{ row.seats }} 座 · {{ row.beds }} 卧 · 基础日租金 {{ (row.rentalBasePriceCents / 100).toFixed(2) }} 元</view>
      <view v-if="canManage">
        <button class="action action-secondary" size="mini" :disabled="saving || !!draft" @tap="edit(row)">编辑资料</button>
        <button class="action action-secondary" size="mini" :disabled="saving" @tap="choosePhoto(row, 'cover')">选择封面</button>
        <button class="action action-secondary" size="mini" :disabled="saving || row.images?.length >= 5" @tap="choosePhoto(row, 'gallery')">添加轮播图</button>
        <button class="action action-secondary" size="mini" :disabled="saving" @tap="confirmAction(row, 'status')">{{ row.status === 'active' ? '停用' : '启用' }}</button>
        <button class="action action-secondary" size="mini" :disabled="saving" @tap="confirmAction(row, 'delete')">删除</button>
      </view>
    </view>
    <view v-if="error" class="error">{{ error }}<button class="action action-secondary" size="mini" @tap="load(page + 1)">重新查询</button></view>
    <view v-else-if="loading">正在查询品牌型号</view>
    <view v-else-if="!rows.length">暂无符合条件的品牌型号</view>
    <button class="action action-secondary" v-else-if="page < pages" size="mini" @tap="load(page + 1)">加载更多</button>
  </view>
</template>
<script setup>
import { appendRichMedia, saveMediaSource, uploadDraftMedia } from '../../utils/media-source.js'
import MediaSourcePicker from '../../components/MediaSourcePicker.vue'
import { ref } from 'vue'
import VehicleSpecificationFields from '../../components/VehicleSpecificationFields.vue'
import { specificationPayload } from '../../utils/vehicle-specification.mjs'
import BrandDescriptionEditor from '../../components/BrandDescriptionEditor.vue'
import { onShow } from '@dcloudio/uni-app'
import { getSessionAccountId, importBrandModels, request, requireSession } from '../../utils/api.js'
import { VEHICLE_TYPE_OPTIONS, getVehicleTypeLabel } from '../../utils/vehicle-types.mjs'
const mediaPicker = ref(null)
const types = [{ label: '全部', value: '' }, ...VEHICLE_TYPE_OPTIONS]
const selected = ref(0)
const keyword = ref('')
const rows = ref([])
const page = ref(0)
const pages = ref(0)
const loading = ref(false)
const error = ref('')
const canManage = ref(false)
const saving = ref(false)
const draft = ref(null)
const formError = ref('')
function preview(images, index) { uni.previewImage({ urls: images, current: images[index] }) }
function setCover(index) {
  const images = draft.value.images
  images.unshift(images.splice(index, 1)[0])
  draft.value.imagesChanged = true
}
function removeImage(index) {
  draft.value.images.splice(index, 1)
  draft.value.imagesChanged = true
}
const importResult = ref(null)
const shownErrors = ref(20)
async function chooseSpreadsheet() {
  if (!canManage.value || saving.value) return
  const actor = getSessionAccountId()
  saving.value = true
  try {
    const selection = await new Promise((resolve, reject) => wx.chooseMessageFile({ count: 1, type: 'file', extension: ['csv', 'xls', 'xlsx'], success: resolve, fail: reject }))
    const file = selection.tempFiles?.[0]
    if (!file) return
    if (file.size > 10 * 1024 * 1024) throw new Error('导入文件不能超过 10 MB')
    const confirmed = await new Promise(resolve => uni.showModal({ title: '确认导入品牌型号', content: `导入「${file.name}」将更新同品牌同型号的已有资料。`, success: result => resolve(result.confirm), fail: () => resolve(false) }))
    if (!confirmed || !actor || getSessionAccountId() !== actor) return
    importResult.value = null
    importResult.value = await importBrandModels(file)
    shownErrors.value = 20
    await load(1)
  } catch (cause) {
    if (!String(cause.errMsg || '').includes('cancel')) uni.showModal({ title: '导入失败', content: cause.message || '请重新选择文件', showCancel: false })
  } finally { saving.value = false }
}
async function choosePhoto(row, purpose) {
  if (saving.value || !canManage.value) return
  const actor = getSessionAccountId()
  saving.value = true
  try {
    const source = await mediaPicker.value.choose('image', row.model)
    if (!source || !actor || getSessionAccountId() !== actor) return
    await saveMediaSource('/ops/v1/brand-models/' + encodeURIComponent(row.id) + '/assets/upload?purpose=' + purpose, source)
    await load(1)
  } catch (cause) {
    if (!String(cause.errMsg || '').includes('cancel')) uni.showModal({ title: '图片上传失败', content: cause.message || '请检查相册权限后重试', showCancel: false })
  } finally { saving.value = false }
}
function edit(row) {
  formError.value = ''
  draft.value = { id: row?.id, brand: row?.brand || '', model: row?.model || '', price: row ? (row.rentalBasePriceCents / 100).toFixed(2) : '',
    description: row?.richContent?.schema === 'daodaorv.rich-content' ? JSON.parse(JSON.stringify(row.richContent)) : { schema: 'daodaorv.rich-content', version: 1, nodes: [], assets: [] }, descriptionChanged: false, editingDescription: false, sessions: {}, usedSessions: [],
    typeIndex: VEHICLE_TYPE_OPTIONS.findIndex(type => type.value === row?.vehicleType), seats: String(row?.seats ?? 0), beds: String(row?.beds ?? 0),
    fuelType: row?.fuelType || '', transmission: row?.transmission || '', dimensions: { ...row?.dimensions }, parameters: { ...row?.parameters }, images: [...(row?.images || [])], imagesChanged: false,
    equipment: (row?.parameters?.equipment || []).join('\n'), layouts: (row?.parameters?.layouts || []).join('\n'), berths: (row?.parameters?.berths || []).map(berth => ({ ...berth })) }
  uni.pageScrollTo({ scrollTop: 0 })
}
async function addDraftImage() {
  const item = draft.value, actor = getSessionAccountId()
  if (!item || !actor || saving.value || item.images.length >= 5 || !canManage.value) return
  saving.value = true; formError.value = ''
  const current = () => item === draft.value && actor === getSessionAccountId()
  try {
    const source = await mediaPicker.value.choose('image', item.model)
    if (!source || !current()) return
    const asset = source.asset || await uploadDraftMedia(item.sessions, 'vehicle-models', 'gallery', source.file, current)
    if (!asset || !current() || item.images.includes(asset.url)) return
    item.images.push(asset.url); item.imagesChanged = true
    if (source.file && !item.usedSessions.includes(item.sessions.gallery)) item.usedSessions.push(item.sessions.gallery)
  } catch (cause) { if (current()) formError.value = cause.message || '添加车型图片失败' }
  finally { saving.value = false }
}
function updateDescription(document) { draft.value.description = document; draft.value.descriptionChanged = true }
async function appendMedia(kind, position) {
  const item = draft.value
  const actor = getSessionAccountId()
  if (!actor || !item || saving.value || !canManage.value) return
  saving.value = true
  try {
    const source = await mediaPicker.value.choose(kind, item.model)
    if (!source || draft.value !== item || actor !== getSessionAccountId()) return
    const current = () => draft.value === item && actor === getSessionAccountId()
    const purpose = kind === 'video' ? 'video' : 'detail'
    const asset = source.asset || await uploadDraftMedia(item.sessions, 'vehicle-models', purpose, source.file, current)
    if (!asset || !current()) return
    appendRichMedia(item.description, kind, asset, position)
    updateDescription(item.description)
    if (source.file && !item.usedSessions.includes(item.sessions[purpose])) item.usedSessions.push(item.sessions[purpose])
  } catch (cause) {
    if (!String(cause.errMsg || '').includes('cancel')) formError.value = cause.message || '详情素材上传失败'
  } finally { saving.value = false }
}
async function saveProfile() {
  const item = draft.value
  if (!item || item.editingDescription || saving.value || !canManage.value) return
  const vehicleType = VEHICLE_TYPE_OPTIONS[item.typeIndex]?.value
  if (!item.brand.trim() || !item.model.trim() || !vehicleType) { formError.value = '请填写品牌、型号并选择车型'; return }
  if (!/^\d+(\.\d{1,2})?$/.test(item.price) || Number(item.price) > 21474836.47) { formError.value = '请填写有效的基础日租金，最多两位小数'; return }
  if (![item.seats, item.beds].every(value => /^\d+$/.test(value) && Number(value) <= 2147483647)) { formError.value = '座位数和卧位数须为有效的非负整数'; return }
  saving.value = true
  try {
    const data = { brand: item.brand.trim(), model: item.model.trim(), vehicleType, rentalBasePriceCents: Math.round(Number(item.price) * 100), seats: Number(item.seats), beds: Number(item.beds), fuelType: item.fuelType.trim(), transmission: item.transmission.trim() }
    const url = '/ops/v1/brand-models' + (item.id ? '/' + encodeURIComponent(item.id) : '')
    Object.assign(data, specificationPayload(item))
    if (item.imagesChanged) data.images = item.images
    if (item.descriptionChanged) data.richContent = item.description
    if (item.usedSessions.length) data.mediaUploadSessionIds = item.usedSessions
    await request(url, { method: item.id ? 'PATCH' : 'POST', data })
    draft.value = null
    await load(1)
  } catch (cause) {
    formError.value = cause.message
    if (cause.statusCode === 403) { draft.value = null; await load(1) }
  } finally { saving.value = false }
}
let filters = {}
let version = 0
function search() {
  filters = { keyword: keyword.value.trim(), vehicleType: types[selected.value].value }
  return load(1)
}
function confirmAction(row, action) {
  const title = action === 'delete' ? '删除' : row.status === 'active' ? '停用' : '启用'
  uni.showModal({ title: `确认${title}品牌型号`, content: `${row.brand} · ${row.model}`, success: async result => {
    if (!result.confirm || saving.value || !canManage.value) return
    saving.value = true
    try {
      const url = '/ops/v1/brand-models/' + encodeURIComponent(row.id)
      if (action === 'delete') await request(url, { method: 'DELETE' })
      else await request(url, { method: 'PATCH', data: { status: row.status === 'active' ? 'disabled' : 'active' } })
      await load(1)
    } catch (cause) {
      if (cause.statusCode === 403) await load(1)
      uni.showModal({ title: `${title}失败`, content: cause.message, showCancel: false })
    } finally { saving.value = false }
  } })
}
async function load(next) {
  if (next > 1 && loading.value) return
  const current = ++version
  if (next === 1) { rows.value = []; page.value = 0; pages.value = 0; canManage.value = false }
  if (!requireSession()) return
  loading.value = true
  error.value = ''
  try {
    const result = await request('/ops/v1/brand-models', { data: { ...filters, page: next, pageSize: 20 } })
    if (current !== version) return
    canManage.value = result.canManage === true
    if (!canManage.value) { draft.value = null; importResult.value = null }
    rows.value = [...new Map([...rows.value, ...result.items].map(row => [row.id, row])).values()]
    page.value = result.pagination.page
    pages.value = result.pagination.pages
  } catch (cause) {
    if (current !== version) return
    if (cause.statusCode === 403) { rows.value = []; page.value = 0; pages.value = 0; canManage.value = false }
    error.value = cause.message
  } finally { if (current === version) loading.value = false }
}
let accountId = ''
onShow(() => {
  const current = getSessionAccountId()
  if (!current || current !== accountId) { draft.value = null; importResult.value = null }
  accountId = current
  return load(1)
})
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
.thumbnail { width: 180rpx; height: 120rpx; border-radius: 8rpx; }

.direction-b-screen .action-secondary {
  display: inline-flex;
  margin: 8rpx 12rpx 8rpx 0;
  font-size: var(--dd-mobile-support);
}
</style>

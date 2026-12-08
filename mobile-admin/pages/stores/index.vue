<template>
  <view class="screen direction-b-screen">
    <MediaSourcePicker ref="mediaPicker" />
    <CityMaintenance v-if="canManageCities" v-model:creating="creatingStore" @changed="filterCity(null)" @filter-city="filterCity" />
    <form class="card" @submit="load(1)">
      <input v-model.trim="keyword" placeholder="搜索城市、门店、地址或电话" />
      <view v-if="cityFilter">{{ cityFilter.name }} <button class="action" size="mini" @tap="filterCity(null)">查看全部城市</button></view>
      <picker :range="statuses" range-key="label" :value="statusIndex" @change="statusIndex = Number($event.detail.value)"><view>状态：{{ statuses[statusIndex].label }}</view></picker>
      <button class="action" :class="{ 'action-primary': draft?.id !== selected && config?.id !== selected && !creatingStore }" form-type="submit" size="mini" :disabled="loading">查询门店</button>
    </form>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-if="loading">正在读取门店</view><view v-else-if="!error && !rows.length">暂无符合条件的门店</view>
    <view v-for="row in rows" :key="row.id" class="card">
      <view class="section-title">{{ row.cityName }} · {{ row.name }} · {{ row.status === 'active' ? '启用' : '停用' }}</view>
      <view>{{ row.address }}</view><view v-if="row.phone">门店电话：{{ row.phone }}</view>
      <button class="action" size="mini" @tap="selected = selected === row.id ? '' : row.id">{{ selected === row.id ? '收起详情' : '查看门店详情' }}</button>
      <view v-if="selected === row.id">
        <button class="action" size="mini" :disabled="loading" @tap="changeStatus(row)">{{ row.status === 'active' ? '停用门店' : '启用门店' }}</button>
        <button class="action" size="mini" :disabled="loading" @tap="editProfile(row)">修改门店资料</button>
        <form v-if="draft && draft.id === row.id" class="store-form" @submit="saveProfile(row)">
          <label v-for="field in profileFields" :key="field.key">{{ field.label }}<input v-model.trim="draft[field.key]" :maxlength="field.max" /></label>
          <view v-if="canManageCities">
            <picker :range="ownershipCities" range-key="name" @change="selectCity(Number($event.detail.value))"><view>归属城市：{{ draft.cityName }}</view></picker>
            <picker :range="ownershipTypes" range-key="label" @change="selectOwnershipType(Number($event.detail.value))"><view>门店类型：{{ ownershipLabel(draft.storeType) }}</view></picker>
            <view v-if="draft.storeType !== 'direct'">
              <input v-model.trim="ownerKeyword" placeholder="合作方名称或编号" />
              <button class="action" size="mini" :disabled="loading" @tap="loadOwnerOptions">查询合作方</button>
              <picker :range="ownerOptions" range-key="name" @change="selectOwner(Number($event.detail.value))"><view>所属合作方：{{ draft.ownerName || '请选择' }}</view></picker>
            </view>
          </view>
          <label>开业日期<picker mode="date" :value="draft.openingDate" @change="draft.openingDate = $event.detail.value"><view>{{ draft.openingDate || '请选择' }}</view></picker></label>
          <label>支持异地还车<switch :checked="draft.supportsCrossStoreReturn" @change="draft.supportsCrossStoreReturn = $event.detail.value" /></label>
          <label>门店服务费（元／单）<input v-model.trim="draft.feeYuan" type="digit" /></label>
          <label>设施（用顿号分隔）<input v-model="draft.facilityText" /></label>
          <label>服务（用顿号分隔）<input v-model="draft.serviceText" /></label>
          <label>服务范围（公里）<input v-model="draft.radiusKm" type="digit" /></label>
          <label>服务范围说明<input v-model.trim="draft.areaDescription" maxlength="300" /></label>
          <label>修改原因<input v-model.trim="draft.reason" maxlength="200" /></label>
          <button class="action" :class="{ 'action-primary': !creatingStore }" size="mini" form-type="submit" :disabled="loading">保存资料</button><button class="action" size="mini" :disabled="loading" @tap="draft = null">取消编辑</button>
        </form>
        <button class="action" size="mini" :disabled="loading" @tap="startConfig(row)">维护门店配置</button>
        <form v-if="config && config.id === row.id" class="store-form" @submit="saveConfig(row)">
          <label>同时看车接待容量<input v-model="config.capacity" type="number" /></label>
          <view v-for="(item, index) in config.capabilities" :key="index">
            <input v-model.trim="item.code" placeholder="服务编码" maxlength="40" /><input v-model.trim="item.name" placeholder="服务名称" maxlength="60" />
            <input v-model.trim="item.description" placeholder="服务说明" maxlength="200" />
            <label>启用<switch :checked="item.enabled" @change="item.enabled = $event.detail.value" /></label>
            <button class="action" size="mini" @tap="config.capabilities.splice(index, 1)">移除此项服务</button>
          </view>
          <button class="action" size="mini" :disabled="config.capabilities.length >= 20" @tap="config.capabilities.push({ code: '', name: '', enabled: true, description: '' })">增加服务</button>
          <view v-if="config.options">
            <view>通知接收人</view>
            <view v-for="(receiver, index) in config.receivers" :key="index">
              <picker :range="config.options.notificationAccounts" range-key="nickname" @change="setReceiver(receiver, Number($event.detail.value))"><view>{{ receiver.name || '选择接收账号' }}</view></picker>
              <checkbox-group @change="receiver.channels = $event.detail.value"><label v-for="channel in config.options.channelOptions" :key="channel.code"><checkbox :value="channel.code" :checked="receiver.channels.includes(channel.code)" />{{ channel.name }}</label></checkbox-group>
              <button class="action" size="mini" @tap="config.receivers.splice(index, 1)">移除接收人</button>
            </view>
            <button class="action" size="mini" :disabled="config.receivers.length >= 20" @tap="config.receivers.push({ channels: [] })">增加接收人</button>
            <view>默认任务执行人</view>
            <view v-for="(assignee, index) in config.assignees" :key="index">
              <picker :range="config.options.taskTypeOptions" range-key="name" @change="assignee.taskType = config.options.taskTypeOptions[Number($event.detail.value)].code"><view>{{ taskName(assignee.taskType) }}</view></picker>
              <picker :range="config.options.assignees" range-key="nickname" @change="setAssignee(assignee, Number($event.detail.value))"><view>{{ assignee.assigneeName || '选择执行人' }}</view></picker>
              <button class="action" size="mini" @tap="config.assignees.splice(index, 1)">移除执行人</button>
            </view>
            <button class="action" size="mini" :disabled="config.assignees.length >= 20" @tap="config.assignees.push({})">增加执行人</button>
          </view>
          <input v-model.trim="config.reason" maxlength="200" placeholder="修改原因" />
          <button class="action" :class="{ 'action-primary': draft?.id !== row.id && !creatingStore }" size="mini" form-type="submit" :disabled="loading">保存配置</button><button class="action" size="mini" :disabled="loading" @tap="config = null">取消配置</button>
        </form>
        <view>营业时间：{{ row.businessHours || '未填写' }}</view><view>异地还车：{{ row.supportsCrossStoreReturn ? '支持' : '不支持' }}</view>
        <view v-if="row.ownerPartner">所属合作方：{{ row.ownerPartner.name }}</view><view v-if="row.description">门店介绍：{{ row.description }}</view>
        <view v-if="row.facilities?.length">设施：{{ row.facilities.join('、') }}</view><view v-if="row.services?.length">服务：{{ row.services.join('、') }}</view>
        <view>归属车辆 {{ row.summary.vehicleCount }} 辆 · 取车订单 {{ row.summary.pickupOrderCount }} 单 · 还车订单 {{ row.summary.returnOrderCount }} 单</view>
        <view>最近操作记录</view>
        <view v-if="!row.auditLogs.length">暂无操作记录</view>
        <view v-for="log in row.auditLogs" :key="log.id">
          <view>{{ auditActions[log.action] || '门店操作' }} · {{ auditTime(log.createdAt) }}</view>
          <view>操作人：{{ log.operatorId || '未记录' }}</view>
          <view>原因：{{ defaultReasons[log.reason] || log.reason || '未填写' }}</view>
        </view>
        <button class="action" size="mini" :disabled="loading" @tap="addImage(row)">添加门店图片</button>
        <view v-for="(url, index) in row.images" :key="url">
          <image mode="widthFix" :src="url" />
          <button class="action" v-if="index > 0" size="mini" :disabled="loading" @tap="updateImages(row, url, true)">设为封面</button>
          <button class="action" size="mini" :disabled="loading" @tap="updateImages(row, url, false)">移除图片</button>
        </view>
      </view>
    </view>
    <button class="action" v-if="page < pages" size="mini" :disabled="loading" @tap="load(page + 1)">更多门店</button>
  </view>
</template>
<script setup>
import { saveMediaSource } from '../../utils/media-source.js'
import MediaSourcePicker from '../../components/MediaSourcePicker.vue'
import { ref } from 'vue'
import CityMaintenance from './city-maintenance.vue'
import { onShow } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
const mediaPicker = ref(null)
const statuses = [{ code: '', label: '全部' }, { code: 'active', label: '启用' }, { code: 'disabled', label: '停用' }]
const auditActions = { create: '创建门店', update_configuration: '修改运营配置', update_profile: '修改门店资料', update_status: '调整门店状态' }
const defaultReasons = { 'store created': '创建门店', 'configuration updated': '更新运营配置', 'profile updated': '更新门店资料' }
function auditTime(value) {
  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp)) return '时间未记录'
  return new Date(timestamp + 8 * 3600000).toISOString().slice(0, 19).replace('T', ' ') + '（北京时间）'
}
const keyword = ref(''), statusIndex = ref(0), rows = ref([]), selected = ref(''), loading = ref(false), error = ref(''), page = ref(0), pages = ref(0)
const cityFilter = ref(null)
const creatingStore = ref(false)
function filterCity(city) {
  cityFilter.value = city
  return load(1)
}
let version = 0, filters = {}
const canManageCities = ref(false), draft = ref(null)
const profileFields = [
  { key: 'name', label: '门店名称', max: 80 }, { key: 'address', label: '地址', max: 200 },
  { key: 'phone', label: '电话', max: 40 }, { key: 'businessHours', label: '营业时间', max: 80 },
  { key: 'description', label: '门店介绍', max: 500 }, { key: 'latitude', label: '纬度', max: 20 }, { key: 'longitude', label: '经度', max: 20 }
]
const ownershipTypes = [{ code: 'direct', label: '直营' }, { code: 'agency', label: '代理' }, { code: 'partner', label: '合作' }]
const ownershipCities = ref([]), ownerKeyword = ref(''), ownerOptions = ref([])
function ownershipLabel(code) { return ownershipTypes.find(item => item.code === code)?.label || '未设置' }
function selectCity(index) {
  const city = ownershipCities.value[index]
  draft.value.cityId = city.id; draft.value.cityName = city.name
}
function selectOwnershipType(index) {
  const type = ownershipTypes[index].code
  if (draft.value.storeType === type) return
  draft.value.storeType = type; draft.value.ownerPartnerId = null; draft.value.ownerName = ''; ownerOptions.value = []
}
function selectOwner(index) {
  const owner = ownerOptions.value[index]
  draft.value.ownerPartnerId = owner.id; draft.value.ownerName = owner.name
}
async function loadOwnerOptions() {
  const actor = getSessionAccountId(), id = draft.value.id, type = draft.value.storeType
  ownerOptions.value = []; loading.value = true; error.value = ''
  try {
    const options = await request('/ops/v1/stores/owner-partners', { data: { storeType: type, keyword: ownerKeyword.value, pageSize: 100 } })
    if (actor === getSessionAccountId() && draft.value?.id === id && draft.value.storeType === type) {
      ownerOptions.value = options.items
      if (!options.items.length) error.value = '没有符合条件的合作方'
    }
  } catch (cause) { if (actor === getSessionAccountId()) error.value = cause.message || '合作方查询失败' }
  finally { loading.value = false }
}
async function editProfile(row) {
  ownershipCities.value = []; ownerKeyword.value = ''; ownerOptions.value = []
  config.value = null
  draft.value = { ...row, ownerName: row.ownerPartner?.name || '', reason: '', feeYuan: String(row.rentalServiceFeeCents / 100), facilityText: row.facilities.join('、'), serviceText: row.services.join('、'), radiusKm: String(row.serviceArea.radiusKm), areaDescription: row.serviceArea.description }
  if (canManageCities.value) {
    const actor = getSessionAccountId()
    try {
      const result = await request('/ops/v1/stores/cities')
      if (actor === getSessionAccountId() && draft.value?.id === row.id) ownershipCities.value = result.cities
    } catch (cause) { if (actor === getSessionAccountId()) error.value = cause.message || '读取城市失败' }
  }
}
async function saveProfile(row) {
  if (!draft.value || loading.value || !requireSession()) return
  const actor = getSessionAccountId(), changes = {}
  for (const { key } of profileFields) {
    if (row[key] !== draft.value[key]) changes[key] = draft.value[key]
  }
  const form = draft.value
  if (canManageCities.value) {
    if (form.storeType !== 'direct' && !form.ownerPartnerId) { error.value = '请选择所属合作方'; return }
    for (const key of ['cityId', 'storeType', 'ownerPartnerId']) if (row[key] !== form[key]) changes[key] = form[key]
  }
  for (const key of ['latitude', 'longitude']) {
    if (key in changes) {
      const degrees = Number(changes[key]), max = key === 'latitude' ? 90 : 180
      if (changes[key] === '' || !Number.isFinite(degrees) || Math.abs(degrees) > max) { error.value = '请填写有效的门店经纬度'; return }
      changes[key] = degrees
    }
  }
  if (!/^\d+(\.\d{1,2})?$/.test(form.feeYuan)) { error.value = '服务费须为非负金额，最多保留两位小数'; return }
  const cents = Math.round(Number(form.feeYuan) * 100)
  if (cents > 2147483647) { error.value = '服务费金额超出范围'; return }
  if (cents !== row.rentalServiceFeeCents) changes.rentalServiceFeeCents = cents
  for (const key of ['openingDate', 'supportsCrossStoreReturn']) if (form[key] !== row[key]) changes[key] = form[key]
  for (const [key, text] of [['facilities', form.facilityText], ['services', form.serviceText]]) {
    if (text === row[key].join('、')) continue
    changes[key] = text.split('、').map(item => item.trim()).filter(Boolean)
    if (changes[key].length > 20) { error.value = '设施和服务各限 20 项'; return }
  }
  const radiusKm = Number(form.radiusKm)
  if (form.radiusKm === '' || !Number.isFinite(radiusKm) || radiusKm < 0) { error.value = '服务范围须为非负公里数'; return }
  if (radiusKm !== row.serviceArea.radiusKm || form.areaDescription !== row.serviceArea.description) changes.serviceArea = { radiusKm, description: form.areaDescription }
  if (!Object.keys(changes).length || !draft.value.reason) { error.value = '请修改资料并填写原因'; return }
  if (['name', 'address', 'phone', 'businessHours'].some(key => key in changes && !changes[key])) { error.value = '名称、地址、电话和营业时间须填写'; return }
  loading.value = true; error.value = ''
  try {
    await request('/ops/v1/stores/' + encodeURIComponent(row.id) + '/profile', { method: 'PATCH', data: { ...changes, previousUpdatedAt: row.updatedAt, reason: draft.value.reason } })
    if (actor === getSessionAccountId()) await load(1)
  } catch (cause) {
    if (actor !== getSessionAccountId()) return
    if ([403, 404, 409].includes(cause.statusCode)) await load(1)
    error.value = cause.message || '保存门店资料失败'
  } finally { loading.value = false }
}
const config = ref(null)
async function startConfig(row) {
  draft.value = null
  config.value = { id: row.id, capacity: row.mallViewingCapacity, capabilities: row.serviceCapabilities.map(item => ({ ...item })), receivers: row.notificationReceivers.map(item => ({ ...item, channels: [...item.channels] })), assignees: row.defaultAssignees.map(item => ({ ...item })), options: null, reason: '' }
  const actor = getSessionAccountId()
  try {
    const options = await request('/ops/v1/stores/' + encodeURIComponent(row.id) + '/configuration-options')
    if (config.value?.id === row.id && actor === getSessionAccountId()) config.value.options = options
  } catch (cause) { if (actor === getSessionAccountId()) error.value = cause.message || '读取门店人员选项失败' }
}
function setReceiver(receiver, index) {
  const item = config.value.options.notificationAccounts[index]
  Object.assign(receiver, { accountId: item.id, name: item.nickname, phone: item.phone, role: item.roleName })
}
function setAssignee(assignee, index) {
  const item = config.value.options.assignees[index]
  Object.assign(assignee, { assigneeId: item.id, assigneeName: item.nickname, assigneePhone: item.phone })
}
function taskName(code) {
  return config.value.options.taskTypeOptions.find(item => item.code === code)?.name || '请选择任务类型'
}
async function saveConfig(row) {
  if (loading.value || !config.value || !requireSession()) return
  const actor = getSessionAccountId(), { capacity, capabilities, reason } = config.value
  const mallViewingCapacity = Number(capacity)
  if (!reason || !Number.isInteger(mallViewingCapacity) || mallViewingCapacity < 1 || mallViewingCapacity > 50) { error.value = '请填写原因和 1 至 50 的整数容量'; return }
  if (capabilities.some(item => !item.name || !item.code)) { error.value = '请填写每项服务的名称和编码'; return }
  const data = { reason, previousUpdatedAt: row.updatedAt }
  if (mallViewingCapacity !== row.mallViewingCapacity) data.mallViewingCapacity = mallViewingCapacity
  if (JSON.stringify(capabilities) !== JSON.stringify(row.serviceCapabilities)) data.serviceCapabilities = capabilities
  if (JSON.stringify(config.value.receivers) !== JSON.stringify(row.notificationReceivers)) {
    if (config.value.receivers.some(item => !item.accountId || !item.channels.length)) { error.value = '请为每条通知选择接收账号和渠道'; return }
    data.notificationReceivers = config.value.receivers
  }
  if (JSON.stringify(config.value.assignees) !== JSON.stringify(row.defaultAssignees)) {
    if (config.value.assignees.some(item => !item.assigneeId || !item.taskType)) { error.value = '请选择每条指派的任务和执行人'; return }
    data.defaultAssignees = config.value.assignees
  }
  if (Object.keys(data).length === 2) { error.value = '请先修改配置'; return }
  loading.value = true; error.value = ''
  try {
    await request('/ops/v1/stores/' + encodeURIComponent(row.id) + '/configuration', { method: 'PATCH', data })
    if (actor === getSessionAccountId()) await load(1)
  } catch (cause) {
    if (actor !== getSessionAccountId()) return
    if ([403, 404, 409].includes(cause.statusCode)) await load(1)
    error.value = cause.message || '保存门店配置失败'
  } finally { loading.value = false }
}
async function addImage(row) {
  if (loading.value || !requireSession()) return
  const actor = getSessionAccountId()
  loading.value = true; error.value = ''
  try {
    const { tapIndex } = await new Promise((resolve, reject) => uni.showActionSheet({ itemList: ['门店封面', '门店相册', '位置指引'], success: resolve, fail: reject }))
    const source = await mediaPicker.value.choose('image', row.name)
    if (!source || actor !== getSessionAccountId()) return
    const purpose = ['cover', 'gallery', 'location'][tapIndex]
    await saveMediaSource('/ops/v1/stores/' + encodeURIComponent(row.id) + '/images/upload?purpose=' + purpose, source, '门店图片上传失败')
    if (actor === getSessionAccountId()) await load(1)
  } catch (cause) {
    if (actor === getSessionAccountId() && !cause.errMsg?.includes('cancel')) error.value = cause.message || '门店图片上传失败'
  } finally { loading.value = false }
}
async function updateImages(row, url, cover) {
  if (loading.value || !requireSession()) return
  const actor = getSessionAccountId(), title = cover ? '设为门店封面' : '移除门店图片'
  loading.value = true; error.value = ''
  try {
    const result = await new Promise((resolve, reject) => uni.showModal({ title, editable: true, placeholderText: '填写办理原因', success: resolve, fail: reject }))
    if (!result.confirm || actor !== getSessionAccountId()) return
    const reason = result.content?.trim()
    if (!reason || reason.length > 200) { error.value = '办理原因须填写 1 至 200 字'; return }
    const images = row.images.filter(item => item !== url)
    if (cover) images.unshift(url)
    await request('/ops/v1/stores/' + encodeURIComponent(row.id) + '/profile', { method: 'PATCH', data: { previousUpdatedAt: row.updatedAt, reason, images } })
    if (actor === getSessionAccountId()) await load(1)
  } catch (cause) {
    if (actor !== getSessionAccountId()) return
    if ([403, 404, 409].includes(cause.statusCode)) await load(1)
    error.value = cause.message || '门店图片更新失败'
  } finally { loading.value = false }
}
async function changeStatus(row) {
  if (loading.value || !requireSession()) return
  const actor = getSessionAccountId(), status = row.status === 'active' ? 'disabled' : 'active'
  const title = (status === 'active' ? '启用' : '停用') + row.name
  loading.value = true; error.value = ''
  try {
    const result = await new Promise((resolve, reject) => uni.showModal({ title, editable: true, placeholderText: '填写办理原因', success: resolve, fail: reject }))
    if (!result.confirm || actor !== getSessionAccountId()) return
    const reason = result.content?.trim()
    if (!reason || reason.length > 200) { error.value = '办理原因须填写 1 至 200 字'; return }
    await request('/ops/v1/stores/' + encodeURIComponent(row.id) + '/status', { method: 'PATCH', data: { status, previousStatus: row.status, reason } })
    await load(1)
  } catch (cause) {
    if ([403, 404, 409].includes(cause.statusCode)) await load(1)
    error.value = cause.message || '门店状态更新失败'
  } finally { loading.value = false }
}
async function load(next) {
  const current = ++version, actor = getSessionAccountId()
  if (next === 1) { config.value = null; canManageCities.value = false; draft.value = null; rows.value = []; page.value = 0; pages.value = 0; selected.value = ''; filters = { cityId: cityFilter.value?.id, keyword: keyword.value || undefined, status: statuses[statusIndex.value].code || undefined } }
  if (!requireSession()) return
  loading.value = true; error.value = ''
  try {
    const result = await request('/ops/v1/stores', { data: { ...filters, page: next, pageSize: 20 } })
    if (current !== version || actor !== getSessionAccountId()) return
    canManageCities.value = result.canManageCities === true; rows.value.push(...result.stores); page.value = result.pagination.current; pages.value = result.pagination.pages
  } catch (cause) {
    if (current !== version) return
    if (cause.statusCode === 403) { rows.value = []; pages.value = 0; selected.value = '' }
    error.value = cause.message
  } finally { if (current === version) loading.value = false }
}
onShow(() => filterCity(null))
</script>

<style scoped>
.card,
.store-form {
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

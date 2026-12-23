<template>
  <view class="screen direction-b-screen">
    <MediaSourcePicker ref="mediaPicker" />
    <view v-if="error" class="error">{{ error }}</view>
    <button class="action" v-if="!ready" :disabled="busy" @tap="initialize">重新加载入库资料</button>
    <form v-else class="card" @submit="save">
      <view v-if="application">申请编号：{{ application.serviceNo }}</view>
      <view v-if="application">入库门店：{{ store.label }}</view>
      <picker v-else :range="stores" range-key="label" @change="store = stores[Number($event.detail.value)]"><view>入库门店：{{ store?.label || '请选择' }}</view></picker>
      <input v-model.trim="keyword" placeholder="搜索品牌或型号" confirm-type="search" @confirm="findProfiles(1)" />
      <button class="action" size="mini" :disabled="busy" @tap="findProfiles(1)">查询型号</button>
      <picker :range="profiles" range-key="label" @change="selectProfile"><view>品牌型号：{{ profile?.label || '请选择' }}</view></picker>
      <button class="action" v-if="page < pages" size="mini" :disabled="busy" @tap="findProfiles(page + 1)">更多型号</button>
      <input v-model.trim="name" placeholder="车辆名称" />
      <view v-if="application">车牌号码：{{ application.licensePlate }}</view>
      <input v-else v-model.trim="plate" placeholder="车牌号码" />
      <view v-if="profile">车型默认 {{ profile.seats ?? 0 }} 座、{{ profile.beds ?? 0 }} 卧</view>
      <button class="action" v-if="profile" size="mini" @tap="specification = specification ? null : specificationDraft(profile)">{{ specification ? '恢复沿用型号规格' : '设置本车独立规格' }}</button>
      <VehicleSpecificationFields v-if="specification" :draft="specification" />
      <input v-model="seats" type="number" placeholder="实际座位数（留空沿用型号）" /><input v-model="beds" type="number" placeholder="实际卧位数（留空沿用型号）" />
      <view>业务形态</view><checkbox-group @change="forms = $event.detail.value"><label v-for="(title, key) in vehicleForms" :key="key"><checkbox :value="key" :checked="forms.includes(key)" />{{ title }}</label></checkbox-group>
      <picker :range="statusOptions" range-key="label" :value="statusIndex" @change="statusIndex = Number($event.detail.value)"><view>入库状态：{{ statusOptions[statusIndex].label }}</view></picker>
      <input v-model.trim="details.operationCertificateNo" placeholder="运营证号" />
      <picker :range="sourceTypes" range-key="label" :value="sourceIndex" @change="changeSource"><view>车辆来源：{{ sourceTypes[sourceIndex].label }}</view></picker>
      <view v-if="sourceIndex">
        <input v-model.trim="ownerKeyword" :placeholder="sourceIndex === 1 ? '输入车主完整手机号查询' : '输入来源方名称或编号'" />
        <button class="action" size="mini" :disabled="busy || !ownerKeyword" @tap="searchOwners(1)">查询来源方</button>
        <picker :range="owners" range-key="label" @change="owner = owners[Number($event.detail.value)]"><view>来源方：{{ owner?.label || '请选择' }}</view></picker>
        <button class="action" v-if="moreOwners" size="mini" :disabled="busy" @tap="searchOwners(ownerPage + 1)">更多来源方</button>
      </view>
      <picker :range="insuranceOptions" range-key="label" :value="insuranceIndex" @change="insuranceIndex = Number($event.detail.value)"><view>保险状态：{{ insuranceOptions[insuranceIndex].label }}</view></picker>
      <view v-for="field in dateFields" :key="field.key">
        <picker mode="date" @change="details[field.key] = $event.detail.value"><view>{{ field.label }}：{{ details[field.key] || '请选择' }}</view></picker>
        <button class="action" v-if="details[field.key]" size="mini" @tap="details[field.key] = ''">清除{{ field.label }}</button>
      </view>
      <input v-model.trim="details.telematicsProvider" placeholder="车联网服务商" /><input v-model.trim="details.telematicsDeviceId" placeholder="车联网设备编号" />
      <textarea v-model.trim="details.adminNotes" placeholder="后台备注" />
      <BrandDescriptionEditor :media-busy="busy" @insert-media="addMedia($event.kind, $event.position)" removable :document="description" @update="description = $event" @editing="editingDescription = $event" />
      <textarea v-model.trim="reason" maxlength="200" placeholder="填写入库原因" />
      <button class="action action-primary" form-type="submit" :disabled="busy || editingDescription">{{ application ? '保存入库并完成服务单' : '保存入库' }}</button>
    </form>
  </view>
</template>
<script setup>
import MediaSourcePicker from '../../components/MediaSourcePicker.vue'
import { reactive, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
import { vehicleForms, vehicleStatuses } from '../../utils/vehicle-profile.mjs'
import { createVehicleDescriptionUploads } from '../../utils/vehicle-description-uploads.js'
import BrandDescriptionEditor from '../../components/BrandDescriptionEditor.vue'
import VehicleSpecificationFields from '../../components/VehicleSpecificationFields.vue'
import { specificationDraft, specificationPayload } from '../../utils/vehicle-specification.mjs'
const mediaPicker = ref(null)
const description = ref({ schema: 'daodaorv.rich-content', version: 1, nodes: [], assets: [] }), editingDescription = ref(false)
const seats = ref(''), beds = ref('')
const uploads = createVehicleDescriptionUploads()
async function addMedia(kind, position) {
  if (busy.value || editingDescription.value || actor !== getSessionAccountId()) return
  busy.value = true; error.value = ''

  try {
    await uploads.add(kind, description.value, actor, mediaPicker.value, profile.value?.model, position)
  } catch (cause) {
    if (!String(cause.errMsg || '').includes('cancel')) error.value = cause.message || '详情媒体上传失败'
  } finally { busy.value = false }
}
const stores = ref([]), store = ref(null), profiles = ref([]), profile = ref(null), keyword = ref('')
const specification = ref(null)
function selectProfile(event) {
  const next = profiles.value[Number(event.detail.value)]
  if (profile.value?.id !== next?.id) specification.value = null
  profile.value = next
}
const page = ref(0), pages = ref(0), name = ref(''), plate = ref(''), reason = ref(''), forms = ref(['rental']), statusIndex = ref(0)
const statusOptions = ['offline', 'available', 'locked', 'maintenance', 'in_use', 'cleaning'].map(code => ({ code, label: vehicleStatuses[code] }))
const insuranceIndex = ref(0)
const sourceTypes = [{ code: 'self_operated', label: '平台自营' }, { code: 'hosting', label: '托管车辆' }, { code: 'agency', label: '代理商供车' }, { code: 'partner', label: '合作商供车' }]
const sourceIndex = ref(0), owners = ref([]), owner = ref(null), ownerKeyword = ref(''), moreOwners = ref(false), ownerPage = ref(0)
let ownerQuery = ''
function changeSource(event) {
  sourceIndex.value = Number(event.detail.value); owners.value = []; owner.value = null; ownerKeyword.value = ''; moreOwners.value = false
}
async function searchOwners(next) {
  if (busy.value) return
  const type = sourceTypes[sourceIndex.value].code
  if (next === 1) { ownerQuery = ownerKeyword.value; owners.value = []; owner.value = null; moreOwners.value = false }
  busy.value = true; error.value = ''
  try {
    const data = await request('/ops/v1/vehicles/intake-source-owners', { data: { type, keyword: ownerQuery, page: next } })
    if (type !== sourceTypes[sourceIndex.value].code) return
    owners.value.push(...data.owners); moreOwners.value = data.hasMore; ownerPage.value = next
    if (!owners.value.length) error.value = '没有找到符合条件的来源方'
  } catch (cause) { error.value = cause.message } finally { busy.value = false }
}
const insuranceOptions = [{ code: '', label: '未登记' }, { code: 'insured', label: '在保' }, { code: 'uninsured', label: '未投保' }]
const dateFields = [{ key: 'insuranceExpireAt', label: '保险到期' }, { key: 'inspectionExpireAt', label: '年检到期' }, { key: 'nextMaintenanceAt', label: '下次维保' }]
const details = reactive({ insuranceExpireAt: '', inspectionExpireAt: '', nextMaintenanceAt: '', operationCertificateNo: '', telematicsProvider: '', telematicsDeviceId: '', adminNotes: '' })
const ready = ref(false), busy = ref(false), error = ref('')
let actor = '', query = ''
let applicationId = ''
const cooperationIntakeEnabled = import.meta.env.VITE_COOPERATION_MANAGEMENT_ENABLED === 'true' && import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED === 'true'
const application = ref(null)
const applicationPath = () => '/ops/v1/vehicles/cooperation-intakes/' + encodeURIComponent(applicationId)

onLoad(options => { applicationId = typeof options?.application === 'string' ? options.application : '' })
async function findProfiles(next) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  if (next === 1) { query = keyword.value; profiles.value = []; page.value = 0; pages.value = 0 }
  try {
    const result = await request('/ops/v1/brand-models', { data: { keyword: query, page: next, pageSize: 30 } })
    profiles.value.push(...result.items.filter(row => row.status === 'active').map(row => ({ ...row, label: `${row.brand} ${row.model}` })))
    page.value = next; pages.value = result.pagination.pages
  } catch (cause) { error.value = cause.message } finally { busy.value = false }
}
async function initialize() {
  if (applicationId && !cooperationIntakeEnabled) {
    error.value = '合作车辆入库暂未开放'
    return
  }
  if (!requireSession()) return
  busy.value = true; ready.value = false; error.value = ''
  try {
    const result = await request('/ops/v1/vehicles/intake-stores')
    stores.value = result.stores.map(row => ({ ...row, label: `${row.cityName} · ${row.name}` }))
    if (applicationId) {
      const item = await request(applicationPath())
      if (item.status !== 'pending_intake' || item.disposition !== 'intake_to_store') throw new Error('该服务单当前不可办理入库')
      store.value = stores.value.find(row => row.id === item.storeId)
      if (!store.value) throw new Error('当前账号没有该执行门店的入库权限')
      application.value = item
      plate.value = item.licensePlate
    } else {
      store.value = stores.value.length === 1 ? stores.value[0] : null
    }
    ready.value = true
  } catch (cause) { error.value = cause.message } finally { busy.value = false }
  if (ready.value) await findProfiles(1)
}
async function save() {
  if (busy.value || editingDescription.value || !ready.value || !requireSession() || actor !== getSessionAccountId()) return
  if (!store.value || !profile.value || !name.value || !plate.value || !forms.value.length || !reason.value) { error.value = '请填写门店、品牌型号、车辆名称、车牌、业务形态和入库原因'; return }
  if (sourceIndex.value > 1 && !owner.value) { error.value = '请选择车辆来源方'; return }
  if ([seats.value, beds.value].some(value => value !== '' && (!/^\d+$/.test(value) || Number(value) > 2147483647))) { error.value = '座位和卧位需要填写有效整数'; return }
  busy.value = true; error.value = ''
  try {
    const { id, brand, model, vehicleType } = profile.value
    const data = { brandModelProfileId: id, brand, model, vehicleType, storeId: store.value.id, name: name.value,
      ...(specification.value ? specificationPayload(specification.value) : {}),
      ...Object.fromEntries(Object.entries(details).filter(([, value]) => value)), insuranceStatus: insuranceOptions[insuranceIndex.value].code || null,
      sourceType: sourceTypes[sourceIndex.value].code, sourceOwnerId: owner.value?.id,
      richContent: description.value, mediaUploadSessionIds: [...uploads.used], ...(seats.value !== '' ? { seats: Number(seats.value) } : {}), ...(beds.value !== '' ? { beds: Number(beds.value) } : {}),
      licensePlate: plate.value, businessForms: forms.value, status: statusOptions[statusIndex.value].code, reason: reason.value }
    const result = await request('/ops/v1/vehicles', { method: 'POST', data: {
      ...data,
      ...(application.value ? { cooperationServiceId: application.value.id, cooperationServiceVersion: application.value.version } : {})
    } })
    if (actor !== getSessionAccountId()) return
    ready.value = false
    uni.redirectTo({ url: '/pages/vehicles/detail?id=' + encodeURIComponent(result.id) })
  } catch (cause) { error.value = cause.message } finally { busy.value = false }
}
onShow(() => {
  const current = getSessionAccountId()
  if (actor && current !== actor) { uni.navigateBack(); return }
  actor = current
  if (!ready.value) return initialize()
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

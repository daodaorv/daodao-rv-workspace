<template>
  <view class="screen direction-b-screen">
    <MediaSourcePicker ref="mediaPicker" />
    <view v-if="vehicle" class="card">
      <view class="title">{{ vehicle.name }}</view>
      <button class="action action-secondary" size="mini" @tap="openOperations">维保与运营记录</button>
      <view v-for="fact in facts" :key="fact[0]" class="fact"><text>{{ fact[0] }}</text><text>{{ fact[1] }}</text></view>
      <swiper v-if="photos.length" :indicator-dots="photos.length > 1"><swiper-item v-for="url in photos" :key="url"><image :src="url" mode="aspectFit" @tap="previewPhoto(url)" /></swiper-item></swiper>
      <button class="action action-secondary" size="mini" :disabled="saving" @tap="uploadVehicleImage('cover')">设置车辆封面</button>
      <button class="action action-secondary" size="mini" :disabled="saving" @tap="uploadVehicleImage('gallery')">添加车辆轮播图</button>
      <view v-for="(node, index) in vehicle.richContent?.nodes || []" :key="index">
        <text v-if="node.type === 'text'">{{ node.text }}</text>
        <image v-else-if="node.type === 'image'" :src="assetUrl(node.assetId)" mode="widthFix" />
        <video v-else-if="node.type === 'video'" :src="assetUrl(node.assetId)" :poster="assetUrl(node.posterAssetId)" controls />
        <rich-text v-else-if="node.html" :nodes="node.html" />
      </view>
      <picker :range="statuses" range-key="label" :disabled="saving" @change="changeStatus"><view>调整车辆状态</view></picker>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
    <VehicleManualLocks v-if="vehicle" :key="vehicle.id" :vehicle-id="vehicle.id" />
    <VehicleDescriptionEditor v-if="vehicle" :vehicle="vehicle" @refresh="load" @drafting="editingDescription = $event" />
    <VehicleSpecificationEditor v-if="vehicle" :vehicle-id="vehicle.id" />
    <VehicleGalleryEditor v-if="vehicle" :vehicle="vehicle" @refresh="load" />
    <VehicleRegistrationEditor v-if="vehicle" :vehicle-id="vehicle.id" @refresh="load" />
    <VehicleBasicEditor v-if="vehicle" :vehicle="vehicle" @refresh="load" />
    <VehicleComplianceEditor v-if="vehicle" :vehicle="vehicle" @refresh="load" />
    <VehicleTransfers v-if="vehicle" :vehicle-id="vehicle.id" :store="vehicle.store" @transferred="load" />
    <button class="action action-secondary" v-if="error && vehicleId" size="mini" :disabled="loading" @tap="load">重新读取档案</button>
    <view v-if="loading">正在读取车辆档案</view>
  </view>
</template>
<script setup>
import { saveMediaSource } from '../../utils/media-source.js'
import MediaSourcePicker from '../../components/MediaSourcePicker.vue'
import { computed, ref } from 'vue'
import VehicleManualLocks from '../../components/VehicleManualLocks.vue'
import VehicleTransfers from '../../components/VehicleTransfers.vue'
import VehicleComplianceEditor from '../../components/VehicleComplianceEditor.vue'
import VehicleDescriptionEditor from '../../components/VehicleDescriptionEditor.vue'
import VehicleSpecificationEditor from '../../components/VehicleSpecificationEditor.vue'
import VehicleGalleryEditor from '../../components/VehicleGalleryEditor.vue'
import VehicleRegistrationEditor from '../../components/VehicleRegistrationEditor.vue'
import VehicleBasicEditor from '../../components/VehicleBasicEditor.vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
import { vehicleFacts, vehicleStatuses } from '../../utils/vehicle-profile.mjs'
const mediaPicker = ref(null)
const vehicleId = ref('')
const vehicle = ref(null)
const error = ref('')
const loading = ref(false)
const saving = ref(false)
const editingDescription = ref(false)
let loadedAccount = ''
const statuses = Object.entries(vehicleStatuses).map(([code,label]) => ({ code, label }))
function changeStatus(event) {
  const row = vehicle.value, next = statuses[Number(event.detail.value)]
  if (!row || saving.value || row.status === next.code) return
  uni.showModal({ title: `将车辆状态改为${next.label}`, editable: true, placeholderText: '填写调整原因（选填）', success: async result => {
    if (!result.confirm || saving.value || vehicle.value !== row) return
    const reason = result.content?.trim() || ''
    if (reason.length > 200) { error.value = '调整原因最多 200 字'; return }
    saving.value = true
    try {
      await request('/ops/v1/vehicles/' + encodeURIComponent(row.id) + '/status', { method: 'PATCH', data: { previousStatus: row.status, status: next.code, reason } })
      await load()
    } catch (cause) {
      if ([403,404,409].includes(cause.statusCode)) await load()
      uni.showModal({ title: '状态未修改', content: cause.message, showCancel: false })
    } finally { saving.value = false }
  } })
}
const facts = computed(() => vehicle.value ? vehicleFacts(vehicle.value) : [])
const photos = computed(() => [...new Set([vehicle.value?.image, ...(Array.isArray(vehicle.value?.images) ? vehicle.value.images : [])].filter(url => typeof url === 'string' && url))])
function previewPhoto(current) { uni.previewImage({ current, urls: photos.value }) }
async function uploadVehicleImage(purpose) {
  if (saving.value || !vehicle.value) return
  const actor = getSessionAccountId(), id = vehicle.value.id
  saving.value = true
  try {
    const source = await mediaPicker.value.choose('image', vehicle.value.model)
    if (!source || actor !== getSessionAccountId() || vehicleId.value !== id) return
    await saveMediaSource('/ops/v1/vehicles/' + encodeURIComponent(id) + '/assets/upload?purpose=' + purpose, source)
    await load()
  } catch (cause) {
    if (!String(cause.errMsg || '').includes('cancel')) error.value = cause.message || '车辆图片上传失败'
  } finally { saving.value = false }
}
function assetUrl(id) { return vehicle.value?.richContent?.assets?.find(asset => asset.assetId === id)?.url || '' }
let version = 0
function openOperations() { uni.navigateTo({ url: '/pages/vehicles/operations?id=' + encodeURIComponent(vehicleId.value) }) }
async function load() {
  const current = ++version
  vehicle.value = null
  editingDescription.value = false
  loadedAccount = getSessionAccountId()
  if (!requireSession()) return
  if (!vehicleId.value) { error.value = '缺少车辆编号，请从车辆档案重新进入'; return }
  loading.value = true
  error.value = ''
  try {
    const result = await request('/ops/v1/vehicles/' + encodeURIComponent(vehicleId.value))
    if (current === version) vehicle.value = result
  } catch (cause) {
    if (current === version) error.value = cause.statusCode === 404 ? '该车辆已不在当前可查看范围内' : cause.message
  } finally { if (current === version) loading.value = false }
}
onLoad(options => { vehicleId.value = typeof options?.id === 'string' ? options.id : '' })
onShow(() => {
  if (editingDescription.value && loadedAccount && loadedAccount === getSessionAccountId()) return
  load()
})
</script>
<style scoped>
.fact { display: flex; justify-content: space-between; gap: 20rpx; padding: 14rpx 0; border-bottom: 1px solid var(--dd-line-soft); }
.fact text:last-child { text-align: right; }

.direction-b-screen .action-secondary {
  display: inline-flex;
  margin: 8rpx 12rpx 8rpx 0;
  font-size: var(--dd-mobile-support);
}
</style>

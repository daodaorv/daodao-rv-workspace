<template>
  <view class="screen direction-b-screen">
    <view class="title">上报故障或事故</view>
    <view v-if="expired" class="error">原交接会话已结束，请返回订单重新上报。</view>
    <view v-else class="card">
      <picker :range="types" range-key="label" :value="typeIndex" :disabled="busy || Boolean(incident || pendingCreate)" @change="typeIndex = Number($event.detail.value)">
        <view class="field">异常类型：{{ types[typeIndex].label }}</view>
      </picker>
      <textarea class="field" v-model="description" maxlength="1000" placeholder="请描述现场情况" :disabled="busy || Boolean(incident || pendingCreate)" />
      <input class="field" :value="address" maxlength="120" placeholder="请输入现场地址" :disabled="busy || locating || Boolean(incident || pendingCreate)" @input="editAddress" />
      <view class="actions">
        <button class="action action-secondary" v-if="!incident && !pendingCreate" size="mini" :loading="locating" :disabled="busy || locating" @tap="locateAddress">定位现场地址</button>
        <button class="action action-secondary" size="mini" :disabled="busy || choosing || pendingPhotos.length + uploadedIds.length >= 20" @tap="choosePhoto">拍照或选图</button>
      </view>
      <view class="support">待上传 {{ pendingPhotos.length }} 张，已上传 {{ uploadedIds.length }} 张</view>
      <view v-if="incident" class="status-pill">异常单号：{{ incident.reportNo }}</view>
      <view v-if="error" class="error">{{ error }}</view>
      <button class="action action-primary" :loading="busy" :disabled="busy || locating || choosing" @tap="submit">{{ incident ? '继续上传并返回' : pendingCreate ? '重试原异常上报' : '提交异常' }}</button>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession, uploadPhoto } from '../../utils/api.js'
import { newOperationRequestId } from '../../utils/operation-request-id.mjs'

const types = [{ code: 'breakdown', label: '故障' }, { code: 'accident', label: '事故' }, { code: 'rescue', label: '救援' }, { code: 'violation', label: '违章' }, { code: 'dispute', label: '争议' }]
const typeIndex = ref(0)
const description = ref('')
const address = ref('')
const coordinates = ref(null)
const locating = ref(false)
const pendingPhotos = ref([])
const uploadedIds = ref([])
const incident = ref(null)
const pendingCreate = ref(null)
const busy = ref(false)
const error = ref('')
const basePath = '/ops/v1/orders/incidents'
let orderId = '', actor = ''
const expired = ref(false), choosing = ref(false)
function invalidate() {
  expired.value = true
  orderId = ''; actor = ''; typeIndex.value = 0; description.value = ''; address.value = ''; coordinates.value = null
  incident.value = null; pendingCreate.value = null; pendingPhotos.value = []; uploadedIds.value = []; error.value = ''
}
function current() {
  if (expired.value) return false
  if (actor && actor === getSessionAccountId()) return true
  invalidate(); return false
}

function editAddress(event) {
  address.value = event.detail.value
  coordinates.value = null
}

async function locateAddress() {
  if (!current() || busy.value || locating.value || incident.value || pendingCreate.value || !requireSession()) return
  locating.value = true
  error.value = ''
  try {
    const { latitude, longitude } = await new Promise((resolve, reject) => {
      uni.getLocation({ type: 'gcj02', success: resolve, fail: reject })
    })
    if (!current()) return
    const result = await request('/v1/location/reverse-geocode', { authenticated: false, data: { latitude, longitude } })
    if (!current()) return
    const locatedAddress = result?.result?.address?.trim()
    if (!locatedAddress || locatedAddress.length > 120) throw new Error('无法获取可用地址')
    address.value = locatedAddress
    coordinates.value = { latitude, longitude }
  } catch {
    if (current()) error.value = '未能获取现场地址，请重试或手动填写'
  } finally {
    locating.value = false
  }
}

function choosePhoto() {
  if (!current() || busy.value || choosing.value || pendingPhotos.value.length + uploadedIds.value.length >= 20) return
  choosing.value = true
  uni.chooseImage({
    count: Math.min(9, 20 - pendingPhotos.value.length - uploadedIds.value.length),
    sizeType: ['compressed'], sourceType: ['camera', 'album'],
    success: result => { if (current()) pendingPhotos.value.push(...result.tempFilePaths) },
    complete: () => { choosing.value = false },
  })
}

async function submit() {
  if (!current() || busy.value || locating.value || choosing.value || !requireSession()) return
  if (!orderId || !description.value.trim() || !address.value.trim()) {
    error.value = '请填写异常情况和现场地址'
    return
  }
  busy.value = true
  error.value = ''
  try {
    if (!incident.value) {
      pendingCreate.value ??= {
        requestId: newOperationRequestId(),
        orderIdOrOrderNo: orderId, reportType: types[typeIndex.value].code, description: description.value.trim(),
        location: { address: address.value.trim(), ...coordinates.value },
      }
      const created = await request(basePath, { method: 'POST', data: pendingCreate.value })
      if (!current()) return
      incident.value = created
      pendingCreate.value = null
    }
    while (pendingPhotos.value.length) {
      const photo = await uploadPhoto(`${basePath}/${encodeURIComponent(incident.value.id)}/assets/upload`, pendingPhotos.value[0])
      if (!current()) return
      uploadedIds.value.push(photo.id)
      pendingPhotos.value.shift()
    }
    if (uploadedIds.value.length) {
      await request(`${basePath}/${encodeURIComponent(incident.value.id)}/assets`, { method: 'POST', data: { assetIds: uploadedIds.value } })
    }
    if (!current()) return
    uni.showToast({ title: '异常已提交', icon: 'success' })
    uni.navigateBack()
  } catch (cause) {
    if (current()) {
      if (!incident.value && [400, 403, 404, 409, 422].includes(cause.statusCode)) pendingCreate.value = null
      error.value = incident.value ? `异常单已创建。${cause.message}`
        : pendingCreate.value ? '暂未确认提交结果，请重试原异常上报。' : cause.message
    }
  } finally {
    busy.value = false
  }
}

onShow(current)
onUnload(invalidate)
onLoad(options => { actor = getSessionAccountId(); orderId = typeof options?.orderId === 'string' ? options.orderId : '' })
</script>

<style scoped>
.field {
  box-sizing: border-box;
  min-height: 96rpx;
  width: 100%;
  margin: 16rpx 0;
  padding: 20rpx;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
  color: var(--dd-ink);
}

input.field:focus,
textarea.field:focus {
  border-color: var(--dd-orange-600);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin: 16rpx 0;
}

.direction-b-screen .action-secondary {
  border-color: var(--dd-nav);
}

.direction-b-screen .actions .action {
  font-size: var(--dd-mobile-support);
}

.direction-b-screen .action[disabled] {
  border-color: var(--dd-line);
}

textarea.field {
  min-height: 208rpx;
}

.direction-b-screen .card .action-primary {
  width: 100%;
  margin-top: 24rpx;
}
</style>

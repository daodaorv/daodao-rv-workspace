<template>
  <view class="screen direction-b-screen operation-screen">
    <view v-if="!canAccessParkingCustody(identity)" class="support">
      <view>{{ identityError || (identity ? '当前工作范围没有静态停放托管权限。请在工作台确认门店；如果门店正确，请联系管理员核对该门店的托管权限。' : '正在核对权限') }}</view>
      <navigator v-if="identity || identityError" class="action" open-type="switchTab" url="/pages/workbench/index">返回工作台</navigator>
    </view>
    <template v-else>
    <view v-if="error" class="error">{{ error }}</view>
    <template v-if="!selected">
      <button class="action" size="mini" :disabled="busy" @tap="load">刷新托管任务</button>
      <view v-if="loaded && !rows.length && !error">暂无待验车入场或在场托管车辆</view>
      <view v-for="row in rows" :key="row.id" class="card">
        <view class="section-title">{{ row.vehicle?.licensePlate || row.licensePlate || '车牌待核对' }} · {{ row.vehicleName }}</view>
        <view>{{ row.store?.name }} · {{ statusNames[row.status] || '状态待核查' }}</view>
        <view>{{ row.ownerName }} · {{ row.paymentStatus === 'PAID' ? '已支付' : '未确认支付' }}</view>
        <button class="action" :class="{ 'action-primary': rows.find(item => item.status === 'APPROVED' && item.paymentStatus === 'PAID' && !item.vehicle)?.id === row.id }" v-if="row.status === 'APPROVED' && row.paymentStatus === 'PAID' && !row.vehicle" size="mini" :disabled="busy" @tap="open(row, 'intake')">验车入场</button>
        <button class="action" v-if="row.vehicle" size="mini" :disabled="busy" @tap="open(row, 'history')">查看托管记录</button>
      </view>
    </template>
    <template v-else>
      <view class="card">
        <view class="section-title">{{ selected.store?.name }} · {{ selected.vehicle?.licensePlate || selected.licensePlate || selected.vehicleName }}</view>
      </view>
      <button class="action" size="mini" :disabled="busy" @tap="back">{{ mode === 'record' || mode === 'update' ? '返回托管记录' : '返回任务列表' }}</button>
      <view v-if="mode === 'history'" class="card">
        <button class="action" size="mini" :disabled="busy" @tap="refreshRecords">刷新记录</button>
        <button class="action action-primary" v-if="selected.vehicle?.status === 'parked'" size="mini" :disabled="busy" @tap="edit('record')">登记维护或特殊事件</button>
        <view v-if="!records.length && !busy && !error">暂无服务记录</view>
        <view v-for="record in records" :key="record.id" class="card">
          <view class="section-title">{{ categories[record.category] || '现场记录' }} · {{ recordStatuses[record.status] || '状态待核查' }}</view>
          <view>{{ time(record.occurredAt) }} · {{ record.description }}</view>
          <button class="action" v-for="(asset,index) in record.media" :key="asset.assetId" size="mini" :disabled="busy" @tap="preview(asset)">查看{{ asset.type === 'video' ? '视频' : '照片' }} {{ index + 1 }}</button>
          <view v-for="update in record.updates" :key="update.id">
            <view>{{ time(update.createdAt) }} · {{ recordStatuses[update.status] }} · {{ update.description }}</view>
            <button class="action" v-for="(asset,index) in update.media" :key="asset.assetId" size="mini" :disabled="busy" @tap="preview(asset)">查看处理附件 {{ index + 1 }}</button>
          </view>
          <button class="action" v-if="record.kind === 'incident' && ['open','processing'].includes(record.status)" size="mini" :disabled="busy" @tap="edit('update', record.id)">更新处理进度</button>
        </view>
        <video v-if="video" :src="video" controls />
      </view>
      <view v-else class="card">
        <template v-if="mode === 'intake'">
          <picker :range="vehicles" range-key="label" :disabled="busy" @change="form.vehicle = vehicles[Number($event.detail.value)]"><view>{{ form.vehicle?.label || '请选择车辆库中的车辆' }}</view></picker>
          <input v-model="form.mileage" type="number" :disabled="busy" placeholder="里程（公里）" />
          <input v-model="form.signer" maxlength="40" :disabled="busy" placeholder="交车确认人姓名" />
        </template>
        <template v-if="mode === 'record'">
          <picker :range="['日常维护','特殊事件']" :disabled="busy" @change="form.kind = Number($event.detail.value) ? 'incident' : 'maintenance'"><view>{{ form.kind === 'incident' ? '特殊事件' : '日常维护' }}</view></picker>
          <picker :range="categoryOptions" range-key="label" :disabled="busy" @change="form.category = categoryOptions[Number($event.detail.value)].code"><view>类别：{{ categories[form.category] }}</view></picker>
        </template>
        <picker v-if="mode === 'update'" :range="['处理中','已解决']" :disabled="busy" @change="form.status = Number($event.detail.value) ? 'resolved' : 'processing'"><view>处理状态：{{ recordStatuses[form.status] }}</view></picker>
        <textarea v-model="form.description" maxlength="2000" :disabled="busy" :placeholder="mode === 'intake' ? '填写验车结论' : '填写现场情况或处理结果'" />
        <button class="action" size="mini" :disabled="busy || form.files.length >= 12" @tap="choose">拍摄或选取照片、视频</button>
        <view v-for="(file,index) in form.files" :key="file.path" class="attachment">
          <text>附件 {{ index + 1 }} · {{ file.id ? '已上传' : '待上传' }}</text>
          <button class="action" size="mini" :disabled="busy" @tap="form.files.splice(index,1)">移除</button>
        </view>
        <button class="action action-primary" :loading="busy" :disabled="busy" @tap="submit">{{ mode === 'intake' ? '确认验车入场' : '保存记录' }}</button>
      </view>
    </template>
    </template>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { useStaffIdentity, canAccessParkingCustody } from '../../utils/staff-identity.js'
import { onShow } from '@dcloudio/uni-app'
import { downloadPhoto, request, requireSession, uploadPhoto } from '../../utils/api.js'

const base = '/ops/v1/hosting/static-parking'
const { identity, identityError, loadIdentity } = useStaffIdentity({ loadOnShow: false })
const statusNames = { PENDING_REVIEW: '待审核', APPROVED: '待验车入场', ACTIVE: '托管中', REJECTED: '已驳回', COMPLETED: '已完成', CANCELLED: '已取消' }
const recordStatuses = { open: '待处理', processing: '处理中', resolved: '已解决', completed: '已完成' }
const categories = { cleaning: '清洁', battery: '电池', utilities: '水电', inspection: '检查', repair: '维修', damage: '损坏', accident: '事故', weather: '天气', theft: '失窃', other: '其他' }
const categoryOptions = Object.entries(categories).map(([code, label]) => ({ code, label }))
const rows = ref([]), vehicles = ref([]), records = ref([])
const selected = ref(null), mode = ref(''), form = ref({}), video = ref('')
const error = ref(''), busy = ref(false), loaded = ref(false)
const path = () => base + '/' + encodeURIComponent(selected.value.id)
const time = value => new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ')

async function run(operation) {
  if (busy.value || !requireSession()) return
  busy.value = true
  error.value = ''
  try { await operation() } catch (cause) { error.value = cause.message || '操作失败，请重试' }
  finally { busy.value = false }
}
async function list() {
  rows.value = []
  rows.value = await request(base + '/workbench')
  loaded.value = true
}
function load() { return run(list) }
function edit(next, recordId = '') {
  mode.value = next
  error.value = ''
  form.value = { recordId, vehicle: null, signer: '', mileage: '', description: '', kind: 'maintenance', category: 'inspection', status: 'processing', files: [] }
}
async function history() {
  mode.value = 'history'
  records.value = []
  video.value = ''
  records.value = await request(path() + '/records')
}
function refreshRecords() { return run(history) }
function open(row, next) {
  return run(async () => {
    selected.value = row
    if (next === 'history') { await history(); return }
    edit('intake')
    vehicles.value = []
    const result = await request(base + '/workbench/vehicles?applicationId=' + encodeURIComponent(row.id))
    vehicles.value = result.filter(item => !row.licensePlate || row.licensePlate === item.licensePlate).map(item => ({ ...item, label: item.licensePlate + ' · ' + item.name }))
    if (!vehicles.value.length) error.value = '门店车辆库中没有匹配的车牌，请先核对车辆资料'
  })
}
function back() {
  if (mode.value === 'update' || mode.value === 'record') return refreshRecords()
  selected.value = null
  form.value = {}
  return load()
}
function choose() {
  return run(async () => {
    const result = await new Promise((resolve, reject) => uni.chooseMedia({ count: Math.min(9, 12 - form.value.files.length), mediaType: ['image','video'], sourceType: ['camera','album'], success: resolve, fail: cause => /cancel/.test(cause.errMsg) ? resolve(null) : reject(new Error('选取附件失败')) }))
    for (const file of result?.tempFiles || []) form.value.files.push({ path: file.tempFilePath, type: file.fileType, id: '' })
  })
}
function preview(asset) {
  return run(async () => {
    const local = await downloadPhoto(path() + '/media/' + encodeURIComponent(asset.assetId))
    if (asset.type === 'video') video.value = local
    else uni.previewImage({ urls: [local] })
  })
}
function submit() {
  return run(async () => {
    const data = form.value
    const description = data.description.trim()
    if (!description) throw new Error('请填写现场情况或处理结果')
    let target, body
    if (mode.value === 'intake') {
      if (!data.vehicle || !data.signer.trim() || !data.files.length) throw new Error('请选择车辆、填写交车确认人并添加验车凭证')
      if (!/^\d+$/.test(String(data.mileage)) || Number(data.mileage) > 10000000) throw new Error('请填写有效的公里数')
      target = path() + '/intake'
      body = { vehicleId: data.vehicle.id, vehicleName: data.vehicle.name, licensePlate: data.vehicle.licensePlate, signerName: data.signer.trim(), mileage: Number(data.mileage) }
    } else if (mode.value === 'record') {
      target = path() + '/records'
      body = { kind: data.kind, category: data.category, occurredAt: new Date().toISOString() }
    } else {
      target = path() + '/records/' + encodeURIComponent(data.recordId) + '/updates'
      body = { status: data.status }
    }
    for (const file of data.files) {
      if (file.id) continue
      const purpose = file.type === 'video' ? 'video' : mode.value === 'intake' ? 'check-in' : 'custody'
      file.id = (await uploadPhoto(path() + '/media?purpose=' + purpose, file.path)).id
    }
    await request(target, { method: 'POST', data: { ...body, description, mediaIds: data.files.map(file => file.id) } })
    const intakeSaved = mode.value === 'intake'
    form.value = {}
    uni.showToast({ title: '已保存' })
    try {
      if (intakeSaved) {
        selected.value = null
        await list()
      } else {
        await history()
      }
    } catch {
      error.value = intakeSaved ? '车辆已入场，请刷新托管任务查看结果' : '记录已保存，请刷新记录查看结果'
    }
  })
}
onShow(async () => {
  if (!await loadIdentity() || !canAccessParkingCustody(identity.value)) { selected.value = null; rows.value = []; return }
  if (!selected.value) load(); else if (mode.value === 'history') refreshRecords()
})
</script>
<style scoped src="../../styles/operations-direction-b.css"></style>

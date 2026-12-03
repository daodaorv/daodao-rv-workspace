<template>
  <view class="screen direction-b-screen">
    <view v-if="error" class="error">{{ error }}</view>
    <button class="action" v-if="!authorized && !loading" @tap="load(1)">重新读取记录</button>
    <template v-if="authorized">
      <button class="action action-primary" v-if="!draft" size="mini" :disabled="busy" @tap="start(false)">登记车辆运营记录</button>
      <button class="action" v-if="!draft" size="mini" :disabled="busy" @tap="start(true)">办理车辆下线或退役</button>
      <form v-if="draft" class="card" @submit="save">
        <template v-if="draft.retirement">
          <view>当前车辆状态：{{ vehicleStatuses[draft.previousStatus] }}</view>
          <picker :range="retireTypes" range-key="label" :value="draft.retireIndex" @change="draft.retireIndex = Number($event.detail.value)"><view>办理事项：{{ retireTypes[draft.retireIndex].label }}</view></picker>
          <input v-model="draft.title" maxlength="120" placeholder="填写办理原因（必填）" />
        </template>
        <template v-else>
          <picker :range="types" range-key="label" @change="draft.type = Number($event.detail.value)"><view>类型：{{ types[draft.type].label }}</view></picker>
          <input v-model="draft.title" maxlength="120" placeholder="记录标题" />
          <picker :range="statuses" range-key="label" :value="draft.status" @change="draft.status = Number($event.detail.value)"><view>状态：{{ statuses[draft.status].label }}</view></picker>
        </template>
        <picker mode="date" @change="draft.date = $event.detail.value"><view>发生日期：{{ draft.date || '默认为办理时间' }}</view></picker>
        <picker v-if="draft.date" mode="time" :value="draft.time" @change="draft.time = $event.detail.value"><view>北京时间：{{ draft.time }}</view></picker>
        <template v-if="!draft.retirement">
          <label>费用（元）<input v-model="draft.cost" type="digit" /></label><label>里程（公里）<input v-model="draft.mileage" type="number" /></label>
          <input v-model="draft.handlerName" maxlength="80" placeholder="经办人" />
        </template>
        <textarea v-model="draft.description" maxlength="5000" placeholder="填写办理说明" />
        <button class="action" v-if="draft.retirement" size="mini" :disabled="busy" @tap="fillArchiveTemplate">填入标准归档模板</button>
        <button class="action" v-if="draft.retirement" size="mini" :disabled="busy" @tap="exportArchiveTemplate">导出归档单</button>
        <view v-for="(asset, i) in draft.assets" :key="asset">附件 {{ i + 1 }} <button class="action" size="mini" :disabled="busy" @tap="draft.assets.splice(i, 1)">移除</button></view>
        <button class="action" size="mini" :disabled="busy || draft.assets.length >= 20" @tap="attach">添加现场照片或视频</button>
        <button class="action action-primary" size="mini" form-type="submit" :disabled="busy">{{ draft.retirement ? '确认办理' : '保存记录' }}</button><button class="action" size="mini" :disabled="busy" @tap="draft = null">取消</button>
      </form>
      <view v-for="row in rows" :key="row.id" class="card">
        <view>{{ row.title }} · {{ label(types, row.recordType) }}</view><view>{{ time(row.occurredAt) }} · {{ label(row.recordType === 'retire' ? retireTypes : statuses, row.status) }}</view>
        <view v-if="row.recordType !== 'retire'">费用 {{ row.cost }} 元 · 里程 {{ row.mileage ?? '未登记' }}</view><view v-if="row.handlerName">经办人：{{ row.handlerName }}</view>
        <view v-if="row.description">{{ row.description }}</view><button class="action" v-for="(assetId,i) in row.assetIds" :key="assetId" size="mini" :disabled="busy" @tap="preview(assetId)">查看附件 {{ i + 1 }}</button>
      </view>
      <view v-if="!rows.length">暂无运营记录</view><button class="action" v-if="page < pages" size="mini" :disabled="loading" @tap="load(page + 1)">更多记录</button>
      <video v-if="videoPath" :src="videoPath" controls />
    </template>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { vehicleStatuses } from '../../utils/vehicle-profile.mjs'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { request, uploadPhoto, downloadOperationMedia, requireSession, getSessionAccountId } from '../../utils/api.js'
const id = ref(''), authorized = ref(false), loading = ref(false), busy = ref(false), error = ref(''), draft = ref(null), rows = ref([]), page = ref(0), pages = ref(0)
const types = [{ code: 'maintenance', label: '维保' }, { code: 'cleaning', label: '清洁' }, { code: 'accident', label: '事故' }, { code: 'inspection', label: '年检' }]
const statuses = [{ code: 'pending', label: '待处理' }, { code: 'in_progress', label: '处理中' }, { code: 'completed', label: '已完成' }, { code: 'cancelled', label: '已取消' }]
const retireTypes = [{ code: 'offline', label: '暂停下线' }, { code: 'retired', label: '正式退役' }]
const label = (items, code) => items.find(item => item.code === code)?.label || (code === 'retire' ? '车辆下线或退役' : '其他')
const time = date => new Date(Date.parse(date) + 28800000).toISOString().slice(0,16).replace('T',' ')
const base = () => '/ops/v1/vehicles/' + encodeURIComponent(id.value)
let account = '', version = 0
const videoPath = ref('')
async function preview(assetId) {
  if (busy.value || !authorized.value) return
  const actor = getSessionAccountId(), current = version
  busy.value = true
  try {
    const media = await downloadOperationMedia(assetId)
    if (actor !== getSessionAccountId() || current !== version) return
    if (media.type === 'image') uni.previewImage({ urls: [media.path] })
    else videoPath.value = media.path
  } catch (cause) { error.value = cause.message } finally { busy.value = false }
}
async function start(retirement) {
  if (busy.value || !authorized.value || draft.value) return
  const actor = getSessionAccountId()
  let vehicle
  if (retirement) {
    busy.value = true
    try {
      vehicle = await request(base())
      if (actor !== getSessionAccountId() || !authorized.value) return
    } catch (cause) { error.value = cause.message; return }
    finally { busy.value = false }
  }
  const previousStatus = vehicle?.status || ''
  draft.value = { retirement, previousStatus, vehicleName: vehicle?.name, storeName: vehicle?.store?.name, retireIndex: previousStatus === 'offline' ? 1 : 0, type: 0, status: 2, title: '', date: '', time: '09:00', cost: '0', mileage: '', handlerName: '', description: '', assets: [] }
}
async function fillArchiveTemplate() {
  const item = draft.value
  if (!item?.retirement || busy.value) return
  if (item.description.trim()) {
    const result = await new Promise(resolve => uni.showModal({ title: '替换办理说明', content: '当前办理说明将替换为标准归档模板。', success: resolve, fail: () => resolve({ confirm: false }) }))
    if (!result.confirm || item !== draft.value) return
  }
  item.description = archiveSections
}
const archiveSections = '处置车辆详情：\n资产现状：\n后续安排：\n打印留档：'
async function exportArchiveTemplate() {
  const item = draft.value, actor = getSessionAccountId()
  if (!item?.retirement || !authorized.value || !actor || busy.value) return
  const fileName = `车辆处置归档单-${Date.now()}.txt`
  const filePath = wx.env.USER_DATA_PATH + '/' + fileName
  const fs = wx.getFileSystemManager()
  const data = ['车辆退役/下线归档单', `车辆：${item.vehicleName}`, `门店：${item.storeName || '未登记'}`, `处理类型：${retireTypes[item.retireIndex].label}`, `发生时间：${item.date ? item.date + ' ' + item.time : '待填写'}`, `处理原因：${item.title.trim() || '待填写'}`, item.description.trim() || archiveSections].join('\r\n')
  busy.value = true
  try {
    await new Promise((resolve, reject) => fs.writeFile({ filePath, data, encoding: 'utf8', success: resolve, fail: reject }))
    if (actor === getSessionAccountId() && item === draft.value) await new Promise((resolve, reject) => wx.shareFileMessage({ filePath, fileName, success: resolve, fail: reject }))
  } catch (cause) {
    if (!String(cause.errMsg || '').includes('cancel')) error.value = '归档单导出失败，请重试'
  } finally {
    await new Promise(resolve => fs.unlink({ filePath, complete: resolve }))
    busy.value = false
  }
}
async function load(next) {
  const current = ++version
  if (next === 1) { authorized.value = false; rows.value = []; page.value = 0; pages.value = 0; videoPath.value = '' }
  if (!requireSession()) return
  if (!id.value) { error.value = '缺少车辆编号'; return }
  loading.value = true; error.value = ''
  try {
    const result = await request(base() + '/operation-records', { data: { page: next, pageSize: 20 } })
    if (current !== version) return
    rows.value = [...new Map([...rows.value, ...result.items].map(row => [row.id, row])).values()]; page.value = result.pagination.current; pages.value = result.pagination.pages; authorized.value = true
  } catch (cause) { if (current === version) { error.value = cause.message; if ([403,404].includes(cause.statusCode)) { draft.value = null; authorized.value = false; rows.value = [] } } }
  finally { if (current === version) loading.value = false }
}
async function attach() {
  const item = draft.value, actor = getSessionAccountId()
  if (busy.value || !item || !actor) return
  busy.value = true
  try {
    const result = await new Promise((resolve,reject) => uni.chooseMedia({ count: Math.min(9, 20 - item.assets.length), mediaType: ['image', 'video'], sourceType: ['album', 'camera'], success: resolve, fail: reject }))
    for (const file of result.tempFiles || []) {
      if (actor !== getSessionAccountId() || draft.value !== item) return
      if (file.size > 100 * 1024 * 1024) throw new Error('每份附件不能超过 100 MB')
      const asset = await uploadPhoto(base() + '/operation-assets/upload', file.tempFilePath, '现场附件上传失败，请重试')
      if (actor !== getSessionAccountId() || draft.value !== item) return
      item.assets.push(asset.id)
    }
  } catch (cause) { if (!String(cause.errMsg || '').includes('cancel')) error.value = cause.message || '附件选择失败' } finally { busy.value = false }
}
async function save() {
  const item = draft.value
  if (!item || busy.value || !authorized.value) return
  if (item.retirement && (!item.title.trim() || retireTypes[item.retireIndex].code === item.previousStatus)) { error.value = '请填写办理原因并选择与当前状态不同的办理事项'; return }
  if (!item.title.trim() || !/^\d+(\.\d{1,2})?$/.test(item.cost) || Number(item.cost) > 21474836.47 || (item.mileage && (!/^\d+$/.test(item.mileage) || Number(item.mileage) > 2147483647))) { error.value = '请填写标题、有效费用及整公里里程'; return }
  busy.value = true; error.value = ''
  try {
    if (item.retirement) {
      const actor = getSessionAccountId()
      const target = retireTypes[item.retireIndex]
      const confirmation = await new Promise((resolve, reject) => uni.showModal({
        title: '确认' + target.label,
        content: '车辆状态将更新为' + target.label + '，并保存办理原因和附件。原因：' + item.title.trim(),
        success: resolve, fail: reject
      }))
      if (!confirmation.confirm || actor !== getSessionAccountId() || item !== draft.value) return
      await request(base() + '/retire', { method: 'POST', data: {
        previousStatus: item.previousStatus, retireType: target.code, reason: item.title.trim(), description: item.description, assetIds: item.assets,
        ...(item.date ? { occurredAt: `${item.date}T${item.time}:00+08:00` } : {})
      } })
    } else await request(base() + '/operation-records', { method: 'POST', data: { recordType: types[item.type].code, status: statuses[item.status].code, title: item.title.trim(), cost: Number(item.cost), ...(item.mileage ? { mileage: Number(item.mileage) } : {}), ...(item.date ? { occurredAt: `${item.date}T${item.time}:00+08:00` } : {}), handlerName: item.handlerName, description: item.description, assetIds: item.assets } })
    draft.value = null; await load(1)
  } catch (cause) {
    if (item.retirement && [403,404,409].includes(cause.statusCode)) { draft.value = null; await load(1) }
    error.value = cause.message || '办理失败，请重试'
  } finally { busy.value = false }
}
onLoad(options => { id.value = options?.id || '' })
onShow(() => { const actor = getSessionAccountId(); if (!actor || actor !== account) draft.value = null; account = actor; return load(1) })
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

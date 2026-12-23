<template>
  <view class="screen direction-b-screen operation-screen">
    <view class="card">
      <picker :range="statuses" range-key="label" :value="statusIndex" @change="selectStatus">
        <view>审核状态：{{ statuses[statusIndex].label }} ▾</view>
      </picker>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
    <button class="action" v-if="error" size="mini" :disabled="busy" @tap="load(1)">刷新申请</button>
    <view v-if="busy">正在处理</view>
    <view v-else-if="!error && !rows.length">暂无符合条件的申请</view>
    <view v-for="row in rows" :key="row.id" class="card">
      <view class="section-title">{{ row.applicationNo }}</view>
      <view><text class="status-pill">{{ statusNames[row.status] || '待核查' }}</text></view>
      <view>{{ row.ownerName }} · {{ row.phone }}</view>
      <view>{{ row.cityName || '城市待确认' }} · {{ row.storeName || '门店待确认' }}</view>
      <button v-if="acceptanceEnabled && row.status === 'verify_pending' && hasNewPlan(row)" class="action" size="mini" @tap="openIntake(row)">办理实车入场</button><view v-if="row.fulfillmentTaskNo">核验单 {{ row.fulfillmentTaskNo }} · {{ taskNames[row.fulfillmentTaskStatus] || '待核查' }}</view>
      <view v-if="row.fulfillmentAssigneeName">核验人员 {{ row.fulfillmentAssigneeName }}</view>
      <view v-if="row.vehicleId">入库车辆 {{ row.vehicleId }}</view>
      <view v-if="row.contractNo">合同编号 {{ row.contractNo }}</view>
      <view v-if="row.revenueSharePercent != null">{{ row.assetStatus === 'onboarded' ? '合同分成' : '申请分成' }} {{ row.revenueSharePercent }}%</view>
      <view v-if="canReturnLegacy(row)">旧方案待退回，车主需重新申请</view>
      <view v-else-if="row.assetStatus === 'pending' && row.status !== 'rejected' && !hasNewPlan(row)">托管方案待确认</view>
      <view v-if="row.reviewRemark">审核备注：{{ row.reviewRemark }}</view>
      <view v-if="row.mediaStatus !== 'ready'">{{ row.mediaStatus === 'failed' ? '附件处理失败' : '附件处理中' }}</view>
      <view class="operation-actions">
        <button class="action" v-if="row.licenseAssetId" size="mini" :disabled="busy" @tap="preview(row.licenseAssetId)">查看驾驶证</button>
        <button class="action" v-for="(id, index) in row.photoAssetIds" :key="id" size="mini" :disabled="busy" @tap="preview(id)">车辆照片 {{ index + 1 }}</button>
        <button class="action" v-if="row.contractFileAssetId" size="mini" :disabled="busy" @tap="preview(row.contractFileAssetId, true)">查看合同</button>
        <button class="action" v-if="row.signatureAssetId" size="mini" :disabled="busy" @tap="preview(row.signatureAssetId)">查看签名</button>
      </view>
      <view v-if="canReview && row.status === 'pending' && hasNewPlan(row)" class="operation-actions">
        <button class="action" :class="{ 'action-primary': !dispatch && rows.find(item => item.status === 'pending' && item.mediaStatus === 'ready')?.id === row.id }" size="mini" :disabled="busy || row.mediaStatus !== 'ready'" @tap="review(row, 'approve')">通过并生成核验任务</button>
        <button class="action" size="mini" :disabled="busy" @tap="review(row, 'reject')">驳回申请</button>
      </view>
      <button v-if="canReturnLegacy(row)" class="action" size="mini" :disabled="busy" @tap="review(row, 'reject')">退回后重新申请</button>
      <view v-if="canDispatch(row)">
        <button class="action" size="mini" :disabled="busy" @tap="openDispatch(row)">{{ row.fulfillmentAssigneeId ? '改派核验' : '指派核验' }}</button>
        <view v-if="dispatch?.rowId === row.id" class="dispatch">
          <picker :range="dispatch.assignees" range-key="label" :disabled="busy" @change="dispatch.person = Number($event.detail.value)">
            <view>核验人员：{{ dispatch.assignees[dispatch.person]?.label || '请选择' }} ▾</view>
          </picker>
          <picker mode="date" :value="dispatch.date" :disabled="busy" @change="dispatch.date = $event.detail.value">
            <view>截止日期：{{ dispatch.date || '选填' }} ▾</view>
          </picker>
          <picker v-if="dispatch.date" mode="time" :value="dispatch.time" :disabled="busy" @change="dispatch.time = $event.detail.value">
            <view>截止时间：{{ dispatch.time }}（北京时间） ▾</view>
          </picker>
          <view class="operation-actions">
            <button class="action action-primary" size="mini" :disabled="busy || dispatch.person < 0" @tap="submitDispatch">保存指派</button>
            <button class="action" size="mini" :disabled="busy" @tap="dispatch = null">取消</button>
          </view>
        </view>
      </view>
    </view>
    <button class="action" v-if="page < pages && !error" size="mini" :disabled="busy" @tap="load(page + 1)">加载更多</button>
  </view>
</template>

<script setup>
const acceptanceEnabled = import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED === 'true'
function openIntake(row){uni.navigateTo({url:'/pages/vehicles/acceptance?scene=hosting_owner&sourceId='+encodeURIComponent(row.id)+'&storeId='+encodeURIComponent(row.storeId || '')+'&vehicleId='+encodeURIComponent(row.vehicleId || '')})}
import { computed, ref } from 'vue'
import { onHide, onShow } from '@dcloudio/uni-app'
import { downloadPhoto, getSessionAccountId, request, requireSession } from '../../utils/api.js'
import { useStaffIdentity } from '../../utils/staff-identity.js'

const base = '/ops/v1/hosting/owner-car-applications'
const statusNames = { pending: '待审核', verify_pending: '待现场核验', verified: '已核验', approved: '已通过', rejected: '已驳回' }
const taskNames = { pending: '待接单', accepted: '已接单', in_progress: '处理中', completed: '已完成', cancelled: '已取消' }
const statuses = Object.entries(statusNames).map(([code, label]) => ({ code, label }))
const statusIndex = ref(0), rows = ref([]), page = ref(0), pages = ref(0), busy = ref(false), error = ref('')
const dispatch = ref(null)
const { identity } = useStaffIdentity()
const canReview = computed(() => identity.value?.permissions.includes('hosting.owner_car.review') === true)
let revision = 0

function hasNewPlan(row) {
  return [30, 40].includes(row.revenueSharePercent)
}

function canReturnLegacy(row) {
  return canReview.value && ['pending', 'verify_pending', 'verified'].includes(row.status) &&
    [null, 60, 70].includes(row.revenueSharePercent ?? null) && row.assetStatus === 'pending' &&
    !row.bindingId && !row.contractNo && !row.onboardedAt
}

function selectStatus(event) {
  statusIndex.value = Number(event.detail.value)
  load(1)
}

function clearRows() {
  dispatch.value = null
  rows.value = []
  page.value = 0
  pages.value = 0
}

async function run(task) {
  if (!requireSession()) return
  const actor = getSessionAccountId(), version = ++revision
  const active = () => version === revision && actor === getSessionAccountId()
  busy.value = true
  error.value = ''
  try {
    await task(active)
  } catch (cause) {
    if (!active()) return
    if ([401, 403].includes(cause.statusCode)) clearRows()
    error.value = cause.message || '办理失败，请重试'
  } finally {
    if (version === revision) busy.value = false
  }
}

function load(next) {
  if (next === 1) clearRows()
  return run(async (active) => {
    const result = await request(base, { data: { status: statuses[statusIndex.value].code, page: next, pageSize: 20 } })
    if (!active()) return
    rows.value.push(...result.applications)
    page.value = result.pagination.current
    pages.value = result.pagination.pages
  })
}

function review(row, action) {
  const canReviewNew = canReview.value && row.status === 'pending' && hasNewPlan(row)
  if (busy.value || (!canReviewNew && !(action === 'reject' && canReturnLegacy(row)))) return
  return run(async (active) => {
    const result = await new Promise((resolve, reject) => uni.showModal({
      title: (action === 'approve' ? '通过 ' : '驳回 ') + row.applicationNo,
      editable: true, placeholderText: action === 'reject' ? '请输入公开退回原因' : '审核备注（选填）', success: resolve, fail: reject
    }))
    if (!result.confirm || !active()) return
    const remark = result.content?.trim() || ''
    if (action === 'reject' && !remark) throw new Error('请填写退回原因')
    if (remark.length > 200) throw new Error('审核备注最多 200 字')
    try {
      await request(base + '/' + encodeURIComponent(row.id) + '/review', { method: 'POST', data: { action, remark } })
    } catch (cause) {
      if (active() && [404, 409].includes(cause.statusCode)) {
        uni.showToast({ title: cause.message, icon: 'none' })
        await load(1)
        return
      }
      throw cause
    }
    if (active()) await load(1)

  })
}

function canDispatch(row) {
  return row.status === 'verify_pending' && hasNewPlan(row) && identity.value?.permissions.includes('fulfillment.dispatch') && row.fulfillmentTaskId && ['pending', 'accepted', 'in_progress'].includes(row.fulfillmentTaskStatus)
}

function openDispatch(row) {
  const path = `${base}/${encodeURIComponent(row.id)}/verification-task/${encodeURIComponent(row.fulfillmentTaskId)}`
  return run(async active => {
    dispatch.value = null
    const task = await request(`${path}/assignees`)
    if (!active()) return
    const assignees = task.assignees.map(item => ({ ...item, label: `${item.nickname || '员工'} · ${item.phone}` }))
    if (!assignees.length) throw new Error('暂无在职核验人员')
    const localDue = task.dueAt ? new Date(Date.parse(task.dueAt) + 8 * 3600000).toISOString() : ''
    dispatch.value = { rowId: row.id, path, assignees, person: assignees.findIndex(item => item.id === task.assigneeId), date: localDue.slice(0, 10), time: localDue.slice(11, 16) || '18:00', originalDate: localDue.slice(0, 10), originalTime: localDue.slice(11, 16), updatedAt: task.updatedAt }
  })
}

function submitDispatch() {
  const draft = dispatch.value
  const assigneeId = draft?.assignees[draft.person]?.id
  if (busy.value || !assigneeId) return
  return run(async active => {
    try {
      const changedTime = draft.date && (draft.date !== draft.originalDate || draft.time !== draft.originalTime)
      await request(`${draft.path}/assign`, { method: 'PUT', data: {
        assigneeId, expectedUpdatedAt: draft.updatedAt,
        ...(changedTime ? { dueAt: `${draft.date}T${draft.time}:00+08:00` } : {})
      } })
    } catch (cause) {
      if (!active() || cause.statusCode !== 409) throw cause
      uni.showToast({ title: cause.message, icon: 'none' })
      await load(1)
      return
    }
    if (active()) await load(1)
  })
}

function preview(id, allowPdf = false) {
  if (busy.value) return
  return run(async (active) => {
    const path = await downloadPhoto('/v1/media-assets/' + encodeURIComponent(id) + '/content', '附件读取失败，请检查查看权限')
    if (!active()) return
    const isImage = !allowPdf || await new Promise(resolve => uni.getImageInfo({ src: path, success: () => resolve(true), fail: () => resolve(false) }))
    if (!active()) return
    await new Promise((resolve, reject) => {
      const fail = () => reject(new Error('无法预览该附件'))
      if (isImage) uni.previewImage({ urls: [path], success: resolve, fail })
      else uni.openDocument({ filePath: path, fileType: 'pdf', showMenu: false, success: resolve, fail })
    })
  })
}

onShow(() => load(1))
onHide(() => { ++revision; clearRows() })
</script>

<style scoped>
.dispatch { margin-top: 16rpx; }
</style>
<style scoped src="../../styles/operations-direction-b.css"></style>

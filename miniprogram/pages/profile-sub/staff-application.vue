<template>
  <view class="staff-page">
    <view class="form-section">
      <view class="section-title">员工账号申请</view>
      <view class="field">
        <text class="label">目标端</text>
        <picker :range="targetOptions" range-key="label" @change="handleTargetChange">
          <view class="picker-value">{{ selectedTarget.label }}</view>
        </picker>
      </view>
      <view class="field">
        <text class="label">申请角色</text>
        <picker :range="roleOptions" range-key="label" @change="handleRoleChange">
          <view class="picker-value">{{ selectedRole.label }}</view>
        </picker>
      </view>
      <view class="field">
        <text class="label">姓名</text>
        <input v-model="form.applicantName" class="input" placeholder="请输入申请人姓名" />
      </view>
      <view class="field">
        <text class="label">手机号</text>
        <input v-model="form.applicantPhone" class="input" placeholder="请输入手机号" type="number" />
      </view>
      <view v-if="form.targetUserType === 'pc_admin'" class="field">
        <text class="label">门店编号</text>
        <input v-model="form.storeId" class="input" placeholder="如 store_hz_001" />
      </view>
      <view class="field">
        <text class="label">证件号</text>
        <input v-model="form.identityDocumentNo" class="input" placeholder="选填，用于后台审核" />
      </view>
      <view class="field">
        <text class="label">申请说明</text>
        <textarea v-model="form.reason" class="textarea" placeholder="说明岗位、职责和开通原因" />
      </view>
      <button class="submit-btn" :disabled="loading" @tap="handleSubmit">
        {{ loading ? '提交中...' : '提交申请' }}
      </button>
    </view>

    <view class="list-section">
      <view class="section-title">我的申请</view>
      <view v-if="applications.length === 0" class="empty">暂无申请记录</view>
      <view v-for="item in applications" :key="item.id" class="application-card">
        <view class="card-row">
          <text class="card-title">{{ item.applicationNo }}</text>
          <text class="status" :class="`status-${item.status}`">{{ formatStatus(item.status) }}</text>
        </view>
        <view class="card-text">{{ formatTarget(item.targetUserType) }} / {{ item.roleCode }}</view>
        <view class="card-text">{{ item.reason }}</view>
        <view v-if="item.reviewRemark" class="card-text">审核说明：{{ item.reviewRemark }}</view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app'
import {
  getStaffApplications,
  submitStaffApplication,
  type StaffApplicationRecord,
  type StaffApplicationTargetUserType
} from '@/api/staff-application'

const targetOptions = [
  { label: '移动管理端', value: 'mobile_admin' as const },
  { label: 'PC 管理端', value: 'pc_admin' as const }
]

const roleMap = {
  mobile_admin: [
    { label: '移动管理员', value: 'mobile_admin' }
  ],
  pc_admin: [
    { label: '门店运营', value: 'store_operator' },
    { label: '财务管理员', value: 'finance_admin' },
    { label: '内容运营', value: 'content_admin' },
    { label: 'PC 管理员', value: 'pc_admin' }
  ]
}

const form = ref({
  targetUserType: 'mobile_admin' as StaffApplicationTargetUserType,
  roleCode: 'mobile_admin',
  applicantName: '',
  applicantPhone: '',
  storeId: '',
  identityDocumentNo: '',
  reason: ''
})
const loading = ref(false)
const applications = ref<StaffApplicationRecord[]>([])

const selectedTarget = computed(() => targetOptions.find((item) => item.value === form.value.targetUserType) ?? targetOptions[0])
const roleOptions = computed(() => roleMap[form.value.targetUserType])
const selectedRole = computed(() => roleOptions.value.find((item) => item.value === form.value.roleCode) ?? roleOptions.value[0])

function handleTargetChange(event: { detail: { value: number } }) {
  const option = targetOptions[Number(event.detail.value)] ?? targetOptions[0]
  form.value.targetUserType = option.value
  form.value.roleCode = roleMap[option.value][0].value
}

function handleRoleChange(event: { detail: { value: number } }) {
  const option = roleOptions.value[Number(event.detail.value)] ?? roleOptions.value[0]
  form.value.roleCode = option.value
}

function formatStatus(status: string) {
  const map: Record<string, string> = {
    pending: '待审核',
    approved: '已通过',
    rejected: '已驳回'
  }
  return map[status] ?? status
}

function formatTarget(target: string) {
  return target === 'pc_admin' ? 'PC 管理端' : '移动管理端'
}

async function loadApplications() {
  try {
    const payload = await getStaffApplications({ page: 1, pageSize: 20 })
    applications.value = Array.isArray(payload.applications) ? payload.applications : []
  } catch (error: any) {
    uni.showToast({ title: error?.message || '申请记录加载失败', icon: 'none' })
  }
}

async function handleSubmit() {
  loading.value = true
  try {
    await submitStaffApplication(form.value)
    uni.showToast({ title: '申请已提交', icon: 'success' })
    form.value.reason = ''
    await loadApplications()
  } catch (error: any) {
    uni.showToast({ title: error?.message || '提交失败', icon: 'none' })
  } finally {
    loading.value = false
  }
}

onLoad(() => {
  loadApplications()
})

onPullDownRefresh(async () => {
  await loadApplications()
  uni.stopPullDownRefresh()
})
</script>

<style scoped lang="scss">
.staff-page {
  min-height: 100vh;
  padding: 24rpx;
  background: #f5f7fb;
}

.form-section,
.list-section,
.application-card {
  background: #ffffff;
  border-radius: 8rpx;
}

.form-section,
.list-section {
  padding: 28rpx;
  margin-bottom: 24rpx;
}

.section-title {
  margin-bottom: 24rpx;
  color: #1f2a37;
  font-size: 34rpx;
  font-weight: 600;
}

.field {
  display: grid;
  gap: 12rpx;
  margin-bottom: 22rpx;
}

.label {
  color: #4b5563;
  font-size: 26rpx;
}

.input,
.picker-value,
.textarea {
  box-sizing: border-box;
  width: 100%;
  min-height: 82rpx;
  padding: 20rpx 22rpx;
  border: 1rpx solid #d9e0ea;
  border-radius: 8rpx;
  background: #ffffff;
  color: #1f2a37;
  font-size: 28rpx;
}

.textarea {
  height: 160rpx;
}

.submit-btn {
  margin-top: 12rpx;
  background: #1d4ed8;
  color: #ffffff;
}

.empty {
  padding: 40rpx 0;
  color: #8a94a6;
  text-align: center;
}

.application-card {
  padding: 22rpx;
  margin-bottom: 18rpx;
  border: 1rpx solid #edf1f7;
}

.card-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.card-title {
  color: #1f2a37;
  font-size: 28rpx;
  font-weight: 600;
}

.status {
  font-size: 24rpx;
}

.status-pending {
  color: #d97706;
}

.status-approved {
  color: #047857;
}

.status-rejected {
  color: #dc2626;
}

.card-text {
  margin-top: 10rpx;
  color: #64748b;
  font-size: 26rpx;
  line-height: 1.5;
}
</style>

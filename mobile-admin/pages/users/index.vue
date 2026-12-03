<template>
  <view class="screen direction-b-screen operation-screen">
    <form class="card" @submit="search(1)">
      <input v-model.trim="keyword" placeholder="手机号、昵称或邀请码" />
      <picker :range="statusNames" :value="filter" @change="filter = Number($event.detail.value)"><view>账号状态：{{ statusNames[filter] }}</view></picker>
      <view class="operation-actions">
        <button class="action" :class="{ 'action-primary': !detail }" size="mini" form-type="submit">查询用户</button>
        <button class="action" v-if="rows.length" size="mini" :disabled="saving" @tap="exportCsv">导出用户</button>
      </view>
    </form>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-if="loading">正在查询</view>
    <view v-else-if="detail" class="card">
      <button class="action" size="mini" @tap="search(page)">返回用户列表</button>
      <view class="section-title">{{ detail.nickname || '未设置昵称' }} · {{ detail.phone }}</view>
      <view>账号状态：<text class="status-pill">{{ label(detail.status) }}</text></view>
      <view>会员：{{ detail.member.tagName || '普通用户' }}</view>
      <view>邀请人编号：{{ detail.referredById || '无' }}</view>
      <view class="section-title">账号与邀请关系办理</view>
      <picker :range="actionOptions" :value="actionIndex" @change="actionIndex = Number($event.detail.value)"><view>{{ actionOptions[actionIndex] }} ▾</view></picker>
      <input v-if="actionIndex === 4" v-model.trim="inviteCode" placeholder="新邀请人的邀请码" />
      <input v-model.trim="reason" placeholder="填写操作原因" maxlength="200" />
      <button class="action action-primary" size="mini" :disabled="saving || !reason || (actionIndex === 4 && !inviteCode)" @tap="confirmAction">确认办理</button>
      <view>余额 ¥{{ detail.wallet.balance }} · 可用 ¥{{ detail.wallet.availableBalance }} · 冻结 ¥{{ detail.wallet.frozenAmount }}</view>
      <view>最近钱包流水（共 {{ detail.assetOverview.walletTransactionCount }} 笔）</view>
      <view v-for="entry in detail.walletTransactions" :key="entry.id">{{ entry.description || '钱包交易' }} · ¥{{ entry.amount }} · 交易后余额 ¥{{ entry.balanceAfter }}</view>
      <view>邀请记录（最近 {{ detail.invite.invitedAccounts.length }} 人）</view>
      <view v-for="invitee in detail.invite.invitedAccounts" :key="invitee.id">{{ invitee.nickname || '未设置昵称' }} · {{ invitee.phone }}</view>
      <view>邀请奖励（共 {{ detail.assetOverview.inviteRewardLedgerCount }} 笔）</view>
      <view v-for="reward in detail.inviteRewardLedgers" :key="reward.id">{{ reward.orderNo || '邀请奖励' }} · ¥{{ reward.rewardAmount }}</view>
      <view>评价（共 {{ detail.assetOverview.ratingReviewCount }} 条）</view>
      <view v-for="review in detail.ratingReviews" :key="review.id">{{ review.targetName }} · {{ review.rating }} 分 · {{ review.content }}</view>
      <view>分享 {{ detail.assetOverview.shareRecordCount }} 次 · 浏览 {{ detail.assetOverview.shareViewCount }} 次 · 转化 {{ detail.assetOverview.shareConversionCount }} 次</view>
      <view>联系人（{{ detail.contacts.length }}）</view>
      <view v-for="contact in detail.contacts" :key="contact.id">{{ contact.name }} · {{ contact.phone }} · {{ contact.idCard }}</view>
      <view>最近订单（{{ detail.recentOrders.length }}）</view>
      <view v-for="order in detail.recentOrders" :key="order.id">{{ order.orderNo }} · {{ order.vehicleName }} · ¥{{ order.actualAmount }}</view>
      <view>优惠券（{{ detail.summary.couponCount }}）</view>
      <view v-for="coupon in detail.coupons" :key="coupon.id">{{ coupon.couponName }}</view>
      <view>托管车辆（{{ detail.summary.hostingVehicleCount }}）</view>
      <view v-for="binding in detail.hostingBindings" :key="binding.id">{{ binding.vehicleName }} · {{ binding.plateNumber }}</view>
    </view>
    <template v-else>
      <view v-if="!rows.length && !error">暂无符合条件的用户</view>
      <view v-for="row in rows" :key="row.id" class="card">
        <view class="section-title">{{ row.nickname || '未设置昵称' }} · {{ row.phone }}</view>
        <view><text class="status-pill">{{ label(row.status) }}</text> · {{ row.summary.orderCount }} 笔订单</view>
        <button class="action" size="mini" @tap="open(row.id)">查看用户详情</button>
      </view>
      <view v-if="pages > 1" class="operation-actions">
        <button class="action" size="mini" :disabled="page <= 1" @tap="search(page - 1)">上一页</button>
        <text>{{ page }} / {{ pages }}</text>
        <button class="action" size="mini" :disabled="page >= pages" @tap="search(page + 1)">下一页</button>
      </view>
    </template>
  </view>
</template>
<script setup>
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'

const statusNames = ['全部', '正常', '停用', '冻结']
const statuses = ['', 'active', 'disabled', 'frozen']
const keyword = ref(''), filter = ref(0), rows = ref([]), detail = ref(null)
const loading = ref(false), error = ref(''), page = ref(1), pages = ref(0)
const actionIndex = ref(0), inviteCode = ref(''), reason = ref(''), saving = ref(false)
const actionOptions = computed(() => [detail.value?.status === 'active' ? '冻结账号' : '恢复账号', '冻结邀请关系', '清除邀请关系', '恢复邀请关系', '更换邀请人'])
let version = 0
function label(status) { return statusNames[statuses.indexOf(status)] || '其他状态' }
async function query(path, data, apply) {
  const current = ++version, actor = getSessionAccountId()
  error.value = ''
  if (!requireSession()) return
  loading.value = true
  try {
    const result = await request(path, { data })
    if (current === version && actor === getSessionAccountId()) apply(result)
  } catch (cause) {
    if (current === version && actor === getSessionAccountId()) showError(cause)
  } finally { if (current === version) loading.value = false }
}
function showError(cause) {
  if (cause.statusCode === 403) {
    detail.value = null
    rows.value = []
    pages.value = 0
  }
  error.value = cause.message
}
function search(target) {
  detail.value = null
  rows.value = []
  pages.value = 0
  return query('/ops/v1/users', { page: target, keyword: keyword.value, status: statuses[filter.value], userType: 'customer' }, result => {
    rows.value = result.users
    page.value = result.pagination.current
    pages.value = result.pagination.pages
  })
}
function open(id) {
  return query('/ops/v1/users/' + encodeURIComponent(id), {}, result => {
    detail.value = result
    actionIndex.value = 0
    reason.value = ''
    inviteCode.value = ''
  })
}
async function exportCsv() {
  if (saving.value || !requireSession()) return
  const actor = getSessionAccountId()
  saving.value = true
  try {
    const result = await request('/ops/v1/users/export', { data: { keyword: keyword.value, status: statuses[filter.value], pageSize: 1000 } })
    if (actor !== getSessionAccountId()) return
    const fileName = result.exportBatchNo + '.csv', filePath = wx.env.USER_DATA_PATH + '/' + fileName
    const fs = wx.getFileSystemManager()
    await new Promise((resolve, reject) => fs.writeFile({ filePath, data: result.csvText, encoding: 'utf8', success: resolve, fail: reject }))
    try {
      if (actor === getSessionAccountId()) await new Promise((resolve, reject) => wx.shareFileMessage({ filePath, fileName, success: resolve, fail: reject }))
    } finally { fs.unlink({ filePath }) }
  } catch (cause) {
    if (actor === getSessionAccountId() && !String(cause.errMsg || '').includes('cancel')) showError(cause.message ? cause : new Error('导出失败，请重试'))
  } finally { saving.value = false }
}
async function confirmAction() {
  if (saving.value || !detail.value || !reason.value) return
  const actor = getSessionAccountId(), id = detail.value.id, index = actionIndex.value
  const path = '/ops/v1/users/' + encodeURIComponent(id) + (index ? '/invite-relation' : '/status')
  const data = index ? { action: ['', 'freeze', 'clear', 'restore', 'rebind'][index], reason: reason.value, inviteCode: index === 4 ? inviteCode.value : undefined } : { status: detail.value.status === 'active' ? 'frozen' : 'active', reason: reason.value }
  saving.value = true
  try {
    const confirmed = await new Promise(resolve => uni.showModal({ title: actionOptions.value[index], content: `确认对 ${detail.value.phone} 执行此操作？`, success: result => resolve(result.confirm), fail: () => resolve(false) }))
    if (!confirmed || actor !== getSessionAccountId() || detail.value?.id !== id) return
    await request(path, { method: 'PATCH', data })
    if (actor === getSessionAccountId() && detail.value?.id === id) {
      await open(id)
      uni.showToast({ title: '已办理', icon: 'success' })
    }
  } catch (cause) { if (actor === getSessionAccountId()) showError(cause) }
  finally { saving.value = false }
}
onShow(() => search(1))
</script>

<style scoped src="../../styles/operations-direction-b.css"></style>

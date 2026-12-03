<template>
  <view class="screen direction-b-screen">
    <view class="card">
      <picker :range="sections" range-key="name" :value="sectionIndex" @change="changeSection">
        <view class="field section-title">{{ section.name }} ▾</view>
      </picker>
      <picker :range="statusOptions" range-key="name" :value="statusIndex" @change="changeStatus">
        <view class="field">状态：{{ statusOptions[statusIndex].name }}</view>
      </picker>
      <picker v-if="sectionIndex === 1" :range="typeOptions" range-key="name" :value="typeIndex" @change="changeType">
        <view class="field">类型：{{ typeOptions[typeIndex].name }}</view>
      </picker>
      <view v-if="sectionIndex === 1">
        <input class="field" v-model.trim="orderId" placeholder="订单 ID" maxlength="100" confirm-type="search" @confirm="searchIncidents" />
        <input class="field" v-model.trim="reportNo" placeholder="完整异常单号" maxlength="100" confirm-type="search" @confirm="searchIncidents" />
        <view class="actions">
          <button class="action action-primary" size="mini" @tap="searchIncidents">查询异常单</button>
          <button class="action action-secondary" v-if="orderId || reportNo || applied.orderId || applied.reportNo" size="mini" @tap="clearSearch">清除查询条件</button>
        </view>
      </view>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
    <button class="action action-secondary" v-if="error" size="mini" :disabled="busy" @tap="load(failedPage)">重试</button>
    <view v-if="busy" class="card">正在读取售后记录</view>
    <view v-else-if="!error && rows.length === 0" class="card">暂无符合条件的售后记录</view>
    <view v-for="row in rows" :key="row.id" class="card">
      <view class="row-heading">
        <text class="section-title">{{ row.extensionNo || row.reportNo }}</text>
        <text class="status-pill">{{ section.statuses[row.status] || '状态待核查' }}</text>
      </view>
      <view class="support">订单 {{ row.orderNo }}</view>
      <view v-if="sectionIndex === 0">续租 {{ row.requestedDays }} 天 · ¥{{ row.totalAmount }}</view>
      <view v-if="sectionIndex === 1">{{ incidentTypes[row.reportType] || '其他异常' }}</view>
      <view class="actions">
        <button class="action action-secondary" v-if="sectionIndex === 1 && identity?.permissions.includes('orders.aftersale.expenses.create')" size="mini" @tap="openExpense(row)">登记费用凭证</button>
        <button class="action action-secondary" size="mini" @tap="openOrder(row)">{{ sectionIndex === 1 ? '查看异常办理进度' : '查看订单办理' }}</button>
      </view>
    </view>
    <button class="action action-secondary" v-if="!error && page < pages" size="mini" :disabled="busy" @tap="load(page + 1)">加载更多</button>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
import { incidentTypes, incidentStatuses } from '../../utils/incident-labels.js'

import { useStaffIdentity } from '../../utils/staff-identity.js'
const { identity } = useStaffIdentity()
function openExpense(row) { uni.navigateTo({ url: '/pages/orders/aftersale-ledger?create=1&incidentId=' + encodeURIComponent(row.id) + '&reportNo=' + encodeURIComponent(row.reportNo) }) }

const renewalStatuses = {
  pending: '待审核', submitted: '已提交', pending_payment: '待客户付款', rejected: '已驳回',
  paid: '已支付', completed: '已完成', expired: '已超时', cancelled: '已取消'
}
const sections = [
  { name: '续租申请', key: 'renewals', statuses: renewalStatuses },
  { name: '订单异常', key: 'incidents', statuses: incidentStatuses }
]
const asOptions = labels => [{ code: '', name: '全部' }, ...Object.entries(labels).map(([code, name]) => ({ code, name }))]
const sectionIndex = ref(0), statusIndex = ref(0), typeIndex = ref(0)
const section = computed(() => sections[sectionIndex.value])
const statusOptions = computed(() => asOptions(section.value.statuses))
const typeOptions = asOptions(incidentTypes)
const rows = ref([]), page = ref(0), pages = ref(0), busy = ref(false), error = ref(''), failedPage = ref(1)
const orderId = ref(''), reportNo = ref(''), applied = ref({})
let displayedAccount = ''
let revision = 0

function searchIncidents() {
  applied.value = { orderId: orderId.value.trim() || undefined, reportNo: reportNo.value.trim() || undefined }
  return load(1)
}
function clearSearch() {
  orderId.value = ''
  reportNo.value = ''
  return searchIncidents()
}

function changeSection(event) {
  sectionIndex.value = Number(event.detail.value)
  statusIndex.value = 0
  typeIndex.value = 0
  load(1)
}
function changeStatus(event) {
  statusIndex.value = Number(event.detail.value)
  load(1)
}
function changeType(event) {
  typeIndex.value = Number(event.detail.value)
  load(1)
}
async function load(next) {
  const version = ++revision
  if (next === 1) {
    rows.value = []
    page.value = 0
    pages.value = 0
  }
  busy.value = false
  error.value = ''
  if (!requireSession()) return
  const actor = getSessionAccountId()
  const key = section.value.key
  busy.value = true
  try {
    const result = await request('/ops/v1/orders/' + key, {
      data: {
        page: next, pageSize: 20, status: statusOptions.value[statusIndex.value].code || undefined,
        ...(key === 'incidents' ? applied.value : {}),
        reportType: key === 'incidents' ? typeOptions[typeIndex.value].code || undefined : undefined
      }
    })
    if (version !== revision || actor !== getSessionAccountId()) return
    rows.value.push(...result[key])
    page.value = result.pagination.current
    pages.value = result.pagination.pages
  } catch (cause) {
    if (version !== revision || actor !== getSessionAccountId()) return
    if (cause.statusCode === 403 || cause.statusCode === 401) {
      rows.value = []
      page.value = 0
      pages.value = 0
    }
    failedPage.value = page.value ? next : 1
    error.value = cause.message || '售后记录读取失败'
  } finally {
    if (version === revision) busy.value = false
  }
}
function openOrder(row) {
  const url = '/pages/orders/detail?id=' + encodeURIComponent(row.orderId)
  uni.navigateTo({ url: section.value.key === 'incidents' ? url + '&incidentId=' + encodeURIComponent(row.id) : url })
}
onShow(() => {
  const account = getSessionAccountId()
  if (displayedAccount !== account) {
    displayedAccount = account
    orderId.value = ''
    reportNo.value = ''
    applied.value = {}
    sectionIndex.value = statusIndex.value = typeIndex.value = 0
  }
  return load(1)
})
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

input.field:focus {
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

.direction-b-screen .actions .action[size="mini"] {
  font-size: var(--dd-mobile-support);
}

.direction-b-screen .action[disabled] {
  border-color: var(--dd-line);
}

.row-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12rpx;
  overflow-wrap: anywhere;
}

.row-heading .section-title {
  margin-bottom: 0;
}
</style>

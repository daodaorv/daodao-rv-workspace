<template>
  <view class="screen direction-b-screen">
    <ValueFeeEditor v-if="editor" :key="editor.row?.id || 'new'" :initial="editor.row" :store-id="storeId" @close="editor = null" @saved="saved" @denied="denied" />
    <template v-else>
      <button class="action action-secondary" v-if="canCreate" size="mini" :disabled="acting" @tap="editor = { row: null }">新增费用</button>
      <form class="card" @submit="search">
        <input v-model="keyword" placeholder="费用名称或编码" confirm-type="search" @confirm="search" />
        <picker :range="lines" range-key="label" :value="line" @change="line = Number($event.detail.value)">
          <view>业务线：{{ lines[line].label }}</view>
        </picker>
        <picker :range="statuses" range-key="label" :value="status" @change="status = Number($event.detail.value)">
          <view>费用状态：{{ statuses[status].label }}</view>
        </picker>
        <button class="action action-primary" form-type="submit">查询费用</button>
      </form>
      <view v-for="item in items" :key="item.id" class="card">
        <view>{{ item.name }} · {{ statusLabels[item.status] || '状态待核查' }}</view>
        <view>编码：{{ item.code }}</view>
        <view>{{ businessLabels[item.businessLine] || '业务线待核查' }} · {{ types[item.feeType] || '费用类型待核查' }}</view>
        <view>单价：{{ (item.priceCents / 100).toFixed(2) }} {{ units[item.pricingUnit] || '计价单位待核查' }}</view>
        <view v-if="item.pricingUnit === 'per_day'">{{ dailyLimit(item) }}</view>
        <view>适用范围：{{ scopeLabel(item) }}</view>
        <view v-if="item.description">{{ item.description }}</view>
        <button class="action action-secondary" v-if="can(item, 'update')" size="mini" :disabled="acting" @tap="edit(item)">编辑</button>
        <button class="action action-secondary" v-if="item.status === 'active' && can(item, 'disable')" size="mini" :disabled="acting" @tap="change(item, 'disable')">停用</button>
        <button class="action action-secondary" v-if="item.status === 'inactive' && can(item, 'update')" size="mini" :disabled="acting" @tap="change(item, 'enable')">启用</button>
        <button class="action action-secondary" v-if="can(item, 'delete')" size="mini" :disabled="acting" @tap="change(item, 'delete')">删除</button>
      </view>
      <view v-if="actionError" class="error">{{ actionError }}</view>
      <view v-if="error" class="error">{{ error }}</view>
      <button class="action action-secondary" v-if="error" size="mini" @tap="load(failedPage)">重试</button>
      <view v-else-if="loading">正在查询费用</view>
      <view v-else-if="!items.length">暂无符合条件的费用</view>
      <button class="action action-secondary" v-else-if="page < pages" size="mini" @tap="load(page + 1)">加载更多费用</button>
    </template>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import ValueFeeEditor from '../../components/ValueFeeEditor.vue'
import { businessLabels, types, units } from '../../utils/value-fee-form.mjs'
import { onShow } from '@dcloudio/uni-app'
import { request, requireSession } from '../../utils/api.js'

const statusLabels = { active: '启用', inactive: '停用' }
const lines = [{ code: '', label: '全部' }, ...Object.entries(businessLabels).map(([code, label]) => ({ code, label }))]
const statuses = [{ code: '', label: '全部' }, ...Object.entries(statusLabels).map(([code, label]) => ({ code, label }))]
const keyword = ref('')
const line = ref(0)
const status = ref(1)
const items = ref([])
const page = ref(0)
const pages = ref(0)
const failedPage = ref(1)
const error = ref('')
const loading = ref(false)
let filters = { status: 'active' }
let version = 0
const permissions = ref([])
const editor = ref(null)
const acting = ref(false)
const actionError = ref('')
const dataScope = ref(null)
const storeId = computed(() => dataScope.value?.type === 'store' ? dataScope.value.storeId : '')
const canCreate = computed(() => Boolean(dataScope.value?.type === 'platform' || storeId.value) && permissions.value.includes('value-fees.create'))
const can = (row, action) => row.actions?.includes('value-fees.' + action) === true

async function edit(item) {
  if (acting.value) return
  acting.value = true
  actionError.value = ''
  try {
    const row = await request('/ops/v1/value-fees/' + encodeURIComponent(item.id))
    editor.value = { row }
  } catch (cause) {
    actionError.value = cause.message
    if ([403, 404].includes(cause.statusCode)) await load(1)
  } finally { acting.value = false }
}
async function saved() {
  editor.value = null
  actionError.value = ''
  uni.showToast({ title: '费用已保存', icon: 'success' })
  await load(1)
}
async function denied(message) {
  editor.value = null
  actionError.value = message
  await load(1)
}
async function change(item, action) {
  if (acting.value) return
  acting.value = true
  actionError.value = ''
  const label = { disable: '停用', enable: '启用', delete: '删除' }[action]
  try {
    const detail = action === 'delete' ? '删除后无法恢复。' : action === 'disable' ? '停用后新订单无法选择此费用。' : ''
    const confirmed = await new Promise(resolve => uni.showModal({ title: '确认' + label, content: `确定${label}“${item.name}”？${detail}`, success: result => resolve(result.confirm), fail: () => resolve(false) }))
    if (!confirmed) return
    const path = '/ops/v1/value-fees/' + encodeURIComponent(item.id)
    if (action === 'delete') await request(path, { method: 'DELETE', data: { version: item.version } })
    else await request(path + '/' + action, { method: 'POST', data: { version: item.version, reason: '移动管理端' + label + '费用' } })
    uni.showToast({ title: '费用已' + label, icon: 'success' })
    await load(1)
  } catch (cause) {
    actionError.value = cause.message
    if ([403, 404, 409].includes(cause.statusCode)) await load(1)
  } finally { acting.value = false }
}

function dailyLimit(item) {
  if (item.maxDays == null) return '收费天数不封顶'
  return `最多收取 ${item.maxDays} 天，最高 ${(item.priceCents * item.maxDays / 100).toFixed(2)} 元`
}

function scopeLabel(item) {
  if (item.scopeType === 'platform') return '全平台'
  if (item.scopeType === 'store') return `指定门店 ${item.scope?.storeIds?.length || 0} 个`
  return item.scopeType === 'resource' ? '指定资源' : '范围待核查'
}

function search() {
  filters = Object.fromEntries(Object.entries({ keyword: keyword.value.trim(), businessLine: lines[line.value].code, status: statuses[status.value].code }).filter(([, value]) => value))
  return load(1)
}

async function load(nextPage) {
  if (loading.value && nextPage !== 1) return
  const current = ++version
  if (nextPage === 1) {
    items.value = []
    page.value = 0
    pages.value = 0
  }
  if (!requireSession()) return
  loading.value = true
  error.value = ''
  try {
    const result = await request('/ops/v1/value-fees', { data: { ...filters, page: nextPage, pageSize: 20 } })
    if (current !== version) return
    permissions.value = result.permissions || []
    dataScope.value = { type: result.scopeType, storeId: result.storeId }
    const byId = new Map(items.value.map(item => [item.id, item]))
    for (const item of result.items) byId.set(item.id, item)
    items.value = [...byId.values()]
    page.value = result.pagination.current
    pages.value = result.pagination.pages
  } catch (cause) {
    if (current !== version) return
    const accessDenied = cause.statusCode === 401 || cause.statusCode === 403
    if (accessDenied) { items.value = []; permissions.value = []; dataScope.value = null; editor.value = null }
    failedPage.value = accessDenied ? 1 : nextPage
    error.value = cause.message
  } finally {
    if (current === version) loading.value = false
  }
}

onShow(() => load(1))
</script>

<style scoped>
.direction-b-screen .card > input,
.direction-b-screen .card > picker,
.direction-b-screen .card > label input {
  box-sizing: border-box;
  min-height: 88rpx;
  padding: 16rpx 0;
  margin-bottom: 12rpx;
  border-bottom: 1px solid var(--dd-line);
}

.direction-b-screen .card > .action-primary {
  margin-top: 16rpx;
}

.direction-b-screen .action-secondary {
  display: inline-flex;
  margin: 8rpx 12rpx 8rpx 0;
  font-size: var(--dd-mobile-support);
}
</style>

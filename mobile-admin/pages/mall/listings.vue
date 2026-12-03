<template>
  <view class="screen direction-b-screen operation-screen">
    <view class="card">
      <view class="operation-actions">
        <picker :range="typeOptions" range-key="label" @change="setFilter('type', typeOptions, $event)"><view>{{ currentLabel(typeOptions, type) }} ▾</view></picker>
        <picker :range="stateOptions" range-key="label" @change="setFilter('state', stateOptions, $event)"><view>{{ currentLabel(stateOptions, state) }} ▾</view></picker>
      </view>
      <view class="operation-actions">
        <button class="action" size="mini" :disabled="busy" @tap="load(1)">刷新</button>
        <button v-if="identity?.permissions?.includes('mall.listings.edit') && !creation" class="action" :class="{ 'action-primary': !editor && !draft }" size="mini" :disabled="busy" @tap="startCreation">新建车源</button>
      </view>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-if="creation" class="card">
      <view class="section-title">新建车源</view>
      <picker :disabled="busy" :range="createTypes" range-key="label" @change="changeCreateType"><view>车源类型 · {{ currentLabel(createTypes, creation.type) }} ▾</view></picker>
      <label>展示标题</label>
      <input v-model="creation.title" maxlength="120" placeholder="展示标题" />
      <label>初始报价（元，选填）</label>
      <input v-model="creation.amount" type="digit" placeholder="初始报价（元，选填）" />
      <view>{{ creation.type === 'new_preorder' ? '选择预售车型' : '选择库存车辆' }}</view>
      <input v-model="creation.keyword" maxlength="80" placeholder="输入名称或关键字" />
      <button class="action" size="mini" :disabled="busy" @tap="findOptions(1)">查询</button>
      <button class="action" v-for="item in creation.options" :key="item.id" size="mini" :disabled="busy" @tap="creation.selected = item">{{ item.label }}</button>
      <button class="action" v-if="creation.hasMore" size="mini" :disabled="busy" @tap="findOptions(creation.page + 1)">更多结果</button>
      <view v-if="creation.selected">已选择 · {{ creation.selected.label }}</view>
      <view v-else-if="creation.page && !creation.options.length">未找到匹配资料</view>
      <view class="operation-actions">
        <button class="action" size="mini" :disabled="busy" @tap="creation = null">取消</button>
        <button class="action action-primary" size="mini" :disabled="busy || !creation.selected || !creation.title.trim()" @tap="saveCreation">保存草稿</button>
      </view>
    </view>
    <view v-if="!busy && !error && !items.length" class="card support">暂无符合条件的车源</view>
    <view v-for="row in items" :key="row.id" class="card">
      <view class="section-title">{{ row.title }}</view>
      <view class="operation-actions">
        <text>{{ currentLabel(typeOptions, row.listingType) }} · {{ row.sourceType === 'consignment' ? '寄售' : '自营' }}</text>
        <text class="status-pill">{{ currentLabel(stateOptions, row.status) }}</text>
      </view>
      <view v-if="row.currentQuote">当前报价 <text class="quote">{{ money(row.currentQuote.amountCents) }}</text></view>
      <view v-else>未维护报价</view>
      <view v-if="row.publishedRevision" class="support">已发布版本 {{ row.publishedRevision.version }}</view>
      <view v-if="row.pendingRevision" class="revision">
        <view>展示版本 {{ row.pendingRevision.version }} · {{ row.pendingRevision.status === 'approved' ? '待发布' : '待审核' }}</view>
        <view>{{ row.pendingRevision.title }}</view>
        <view v-if="row.pendingRevision.publicSnapshot?.description">{{ row.pendingRevision.publicSnapshot.description }}</view>
        <view v-if="row.pendingRevision.quote">待审报价 {{ money(row.pendingRevision.quote.amountCents) }} · 定金 {{ money(row.pendingRevision.quote.depositCents || 0) }}</view>
      </view>
      <view v-if="editor?.id === row.id" class="draft">
        <view class="section-title">更新展示资料</view>
        <text>展示标题</text><input v-model="editor.title" maxlength="120" />
        <text>车源描述</text><textarea v-model="editor.description" />
        <text>报价（元）</text><input v-model="editor.amount" type="digit" />
        <text>定金（元）</text><input v-model="editor.deposit" type="digit" />
        <textarea v-model="editor.reason" maxlength="300" placeholder="填写更新原因" />
        <view class="operation-actions">
          <button class="action" size="mini" :disabled="busy" @tap="editor = null">取消</button>
          <button class="action" size="mini" :class="{ 'action-primary': !creation }" :disabled="busy" @tap="saveRevision(row)">提交展示版本</button>
        </view>
      </view>
      <view v-else-if="draft?.id === row.id" class="draft">
        <view class="section-title">{{ draft.label }}</view>
        <textarea v-model="reason" maxlength="300" placeholder="填写办理原因" />
        <view class="operation-actions">
          <button class="action" size="mini" :disabled="busy" @tap="draft = null">取消</button>
          <button class="action" size="mini" :class="{ 'action-primary': !creation }" :disabled="busy || !reason.trim()" @tap="submit">确认办理</button>
        </view>
      </view>
      <view v-else class="operation-actions">
        <button class="action" v-if="canEdit(row)" size="mini" :disabled="busy" @tap="edit(row)">更新展示资料</button>
        <button class="action" v-for="action in actionsFor(row)" :key="action.label" size="mini" :disabled="busy" @tap="choose(row, action)">{{ action.label }}</button>
      </view>
    </view>
    <button class="action" v-if="items.length < total" :disabled="busy" @tap="load(page + 1)">加载更多</button>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { request, requireSession } from '../../utils/api.js'
import { useStaffIdentity } from '../../utils/staff-identity.js'

const base = '/ops/v1/mall/listings'
const options = values => Object.entries(values).map(([value, label]) => ({ value, label }))
const typeOptions = options({ '': '全部类型', new_stock: '新车现车', new_preorder: '新车预售', used: '二手车' })
const stateOptions = options({ '': '全部状态', draft: '草稿', pending_review: '待审核', approved: '已审核', published: '已上架', reserved: '已锁定', sold: '已成交', delivered: '已交付', off_shelf: '已下架' })
const currentLabel = (list, value) => list.find(item => item.value === value)?.label || '待核查'
const money = cents => `¥${(Number(cents) / 100).toFixed(2)}`
const { identity } = useStaffIdentity()
const type = ref('')
const state = ref('')
const items = ref([])
const page = ref(1)
const total = ref(0)
const busy = ref(false)
const error = ref('')
const draft = ref(null)
const reason = ref('')
const creation = ref(null)
const createTypes = typeOptions.filter(item => item.value)

function startCreation() {
  creation.value = { type: 'new_stock', title: '', amount: '', keyword: '', selected: null, options: [], page: 0, hasMore: false }
  findOptions(1)
}

function changeCreateType(event) {
  Object.assign(creation.value, { type: createTypes[Number(event.detail.value)].value, selected: null, keyword: '', options: [], page: 0, hasMore: false })
  findOptions(1)
}

function findOptions(nextPage) {
  return run(async () => {
    const form = creation.value
    if (nextPage === 1) {
      form.appliedKeyword = form.keyword.trim()
      form.options = []
      form.page = 0
      form.hasMore = false
    }
    const result = await request(base + '/options', { data: { kind: form.type === 'new_preorder' ? 'profile' : 'vehicle', keyword: form.appliedKeyword, page: nextPage } })
    form.options = nextPage === 1 ? result.items : [...form.options, ...result.items]
    form.hasMore = result.hasMore
    form.page = nextPage
  })
}

function saveCreation() {
  return run(async () => {
    const form = creation.value
    const data = { listingType: form.type, title: form.title.trim(), [form.type === 'new_preorder' ? 'brandModelProfileId' : 'vehicleId']: form.selected.id }
    if (String(form.amount).trim()) {
      data.quoteAmountCents = cents(form.amount)
      if (!data.quoteAmountCents || data.quoteAmountCents > 2147483647) throw new Error('请输入有效的初始报价')
    }
    await request(base, { method: 'POST', data })
    creation.value = null
    uni.showToast({ title: '已保存车源草稿', icon: 'success' })
    await readPage(1)
  })
}
const editor = ref(null)

function canEdit(row) {
  return identity.value?.permissions?.includes('mall.listings.edit') &&
    ['draft', 'off_shelf', 'published'].includes(row.status) && !row.pendingRevision
}

function edit(row) {
  draft.value = null
  editor.value = {
    id: row.id, title: row.title, description: row.publicSnapshot?.description || '', reason: '',
    amount: row.currentQuote ? (row.currentQuote.amountCents / 100).toFixed(2) : '',
    deposit: ((row.currentQuote?.depositCents || 0) / 100).toFixed(2),
    quote: row.currentQuote, expectedVersion: row.updatedAt
  }
}

function cents(value) {
  const raw = String(value).trim()
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) throw new Error('金额须为非负数，最多保留两位小数')
  return Math.round(Number(raw) * 100)
}

function saveRevision(row) {
  return run(async () => {
    const form = editor.value
    const title = form.title.trim()
    const note = form.reason.trim()
    if (!title || !note) throw new Error('请填写展示标题和更新原因')
    const amountCents = cents(form.amount)
    const depositCents = cents(form.deposit || '0')
    if (!amountCents || amountCents > 2147483647 || depositCents > amountCents) throw new Error('请核对报价及定金金额')
    const path = base + '/' + encodeURIComponent(row.id)
    const changed = !form.quote || form.quote.amountCents !== amountCents || (form.quote.depositCents || 0) !== depositCents
    await request(path + '/revisions', { method: 'POST', data: {
      title, reason: note, expectedVersion: form.expectedVersion,
      ...(changed ? { newQuote: { amountCents, depositCents } } : {}),
      publicSnapshot: { ...row.publicSnapshot, description: form.description }
    } })
    editor.value = null
    uni.showToast({ title: '已提交展示版本', icon: 'success' })
    await readPage(1)
  })
}

function actionsFor(row) {
  const permissions = identity.value?.permissions || []
  const result = []
  function action(permission, label, path, data) {
    if (permissions.includes(`mall.listings.${permission}`)) result.push({ label, path, data })
  }
  if (['draft', 'off_shelf'].includes(row.status) && !row.pendingRevision) action('edit', '提交审核', '/status', { status: 'pending_review' })
  if (row.status === 'pending_review') {
    action('review', '审核通过', '/status', { status: 'approved' })
    action('review', '退回草稿', '/status', { status: 'draft' })
  }
  if (row.status === 'approved') {
    action('publish', '发布上架', '/status', { status: 'published' })
    action('edit', '撤回草稿', '/status', { status: 'draft' })
  }
  if (row.status === 'published') action('publish', '下架车源', '/status', { status: 'off_shelf' })
  const revision = row.pendingRevision
  if (revision?.status === 'pending_review') {
    const path = `/revisions/${encodeURIComponent(revision.id)}/review`
    action('review', '通过展示版本', path, { decision: 'approved' })
    action('review', '驳回展示版本', path, { decision: 'rejected' })
  }
  if (revision?.status === 'approved') action('publish', '发布展示版本', '/publish', { revisionId: revision.id })
  return result
}

function setFilter(key, list, event) {
  if (busy.value) return
  const selected = list[Number(event.detail.value)].value
  if (key === 'type') type.value = selected
  else state.value = selected
  load(1)
}

function choose(row, action) {
  editor.value = null
  draft.value = { id: row.id, ...action }
  reason.value = ''
}

async function run(task) {
  if (busy.value || !requireSession()) return
  busy.value = true
  error.value = ''
  try {
    await task()
  } catch (cause) {
    error.value = cause.message || '操作失败，请重试'
  } finally {
    busy.value = false
  }
}

async function readPage(nextPage) {
  const data = { page: nextPage, pageSize: 20 }
  if (type.value) data.listingType = type.value
  if (state.value) data.status = state.value
  const result = await request(base, { data })
  items.value = nextPage === 1 ? result.items : [...items.value, ...result.items]
  total.value = result.total
  page.value = result.page
}

function load(nextPage) {
  return run(async () => {
    if (nextPage === 1) {
      items.value = []
      total.value = 0
      draft.value = null
      editor.value = null
    }
    await readPage(nextPage)
  })
}

function submit() {
  return run(async () => {
    const current = draft.value
    const note = reason.value.trim()
    if (!current || !note) return
    const key = current.path === '/status' ? 'message' : 'reason'
    await request(`${base}/${encodeURIComponent(current.id)}${current.path}`, { method: 'POST', data: { ...current.data, [key]: note } })
    draft.value = null
    uni.showToast({ title: '已办理', icon: 'success' })
    await readPage(1)
  })
}

onShow(() => load(1))
</script>

<style scoped src="../../styles/operations-direction-b.css"></style>

<style scoped>
.revision,
.draft {
  padding-top: 16rpx;
  border-top: 1px solid var(--dd-line);
}

.quote {
  color: var(--dd-action-primary);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
</style>

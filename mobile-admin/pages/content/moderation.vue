<template>
  <view class="screen direction-b-screen operation-screen">
    <view v-if="identityError || error" class="error">{{ error || identityError }}</view>
    <view v-if="identity && !tabs.length">当前账号没有内容审核权限</view>
    <view v-if="selected" class="mode-tabs">
      <button
        v-for="(tab, position) in tabs"
        :key="tab.key"
        class="action"
        :class="{ 'mode-selected': selected === tab }"
        :aria-pressed="selected === tab"
        :disabled="busy"
        @tap="index = position"
      >{{ tab.label }}</button>
    </view>
    <view v-if="selected" class="card">
      <input v-model.trim="keyword" placeholder="搜索关键词" />
      <picker
        :range="statuses"
        range-key="label"
        :value="status"
        @change="status = Number($event.detail.value)"
      ><view>状态：{{ statuses[status]?.label }}</view></picker>
      <picker :range="types" range-key="label" :value="type" @change="type = Number($event.detail.value)">
        <view>类型：{{ types[type]?.label }}</view>
      </picker>
      <button class="action action-primary" :disabled="busy" @tap="load(1)">查询</button>
    </view>
    <view v-if="busy">正在处理</view>
    <view v-else-if="selected && !error && !rows.length">暂无记录</view>
    <view v-for="row in rows" :key="row.id" class="card">
      <view class="section-title">
        {{ row.title || row.targetName || row.post?.title || row.target?.post?.title || selected.label }} ·
        {{ labels[row.status] }}
      </view>
      <view class="support">{{ row.author?.nickname || row.account?.nickname || row.reporter?.nickname }}</view>
      <view v-if="row.rating">{{ row.rating }} 星</view>
      <view>{{ row.content || row.description || row.target?.comment?.content }}</view>
      <view v-if="row.reason">举报原因：{{ row.reason }}</view>
      <view v-if="row.richContent">
        <view v-for="(node, n) in row.richContent.nodes" :key="n">
          <text v-if="node.type === 'text'">{{ node.text }}</text>
          <image v-else-if="node.type === 'image'" :src="asset(row, node.assetId)" mode="widthFix" />
          <video v-else-if="node.type === 'video'" :src="asset(row, node.assetId)" />
          <rich-text v-else :nodes="node.html" />
        </view>
      </view>
      <image v-for="url in row.images || []" :key="url" :src="url" mode="widthFix" />
      <view class="operation-actions">
        <button
          v-for="code in actions(row)"
          :key="code"
          class="action"
          :class="reviewActionClass(code)"
          :disabled="busy"
          @tap="review(row, code)"
        >{{ labels[code] }}</button>
      </view>
    </view>
    <button v-if="page < pages" class="action" :disabled="busy" @tap="load(page + 1)">更多记录</button>
  </view>
</template>
<script setup>
import { computed, ref, watch } from 'vue'
import { request, getSessionAccountId } from '../../utils/api.js'
import { useStaffIdentity } from '../../utils/staff-identity.js'
const { identity, identityError } = useStaffIdentity()
const definitions = [
  {
    label: '帖子审核',
    key: 'posts',
    path: 'community/posts',
    permission: 'community.posts.review',
    statuses: ['PENDING', 'PUBLISHED', 'REJECTED'],
    types: ['GUIDE', 'EXPERIENCE', 'ACTIVITY', 'QA']
  },
  {
    label: '评价审核',
    key: 'items',
    path: 'ratings',
    permission: 'content.ratings.review',
    statuses: ['PENDING', 'PUBLISHED', 'REJECTED', 'HIDDEN'],
    types: ['VEHICLE', 'CAMPSITE', 'TOUR']
  },
  {
    label: '评论治理',
    key: 'comments',
    path: 'community/comments',
    permission: 'community.reports.handle',
    statuses: ['PUBLISHED', 'HIDDEN'],
    types: ['GUIDE', 'EXPERIENCE', 'ACTIVITY', 'QA']
  },
  {
    label: '举报处理',
    key: 'reports',
    path: 'community/reports',
    permission: 'community.reports.handle',
    statuses: ['pending', 'handled', 'rejected'],
    types: ['post', 'comment']
  }
]
const labels = {
  PENDING: '待审',
  PUBLISHED: '已发布',
  REJECTED: '已驳回',
  HIDDEN: '已隐藏',
  pending: '待处理',
  handled: '已处理',
  rejected: '已驳回',
  GUIDE: '攻略',
  EXPERIENCE: '体验',
  ACTIVITY: '活动',
  QA: '问答',
  VEHICLE: '车辆',
  CAMPSITE: '营地',
  TOUR: '旅游',
  post: '帖子',
  comment: '评论',
  approve: '审核通过',
  featured: '通过并精选',
  reject: '驳回',
  publish: '发布',
  hide: '隐藏',
  restore: '恢复',
  resolve: '处理完成',
  hide_comment: '隐藏被举报评论',
  take_down_post: '下架被举报帖子'
}
const tabs = computed(() =>
  identity.value?.isPlatform
    ? definitions.filter((x) => identity.value.permissions.includes(x.permission))
    : []
)
const index = ref(0),
  selected = computed(() => tabs.value[index.value] || tabs.value[0]),
  status = ref(0),
  type = ref(0),
  keyword = ref('')
const options = (codes) => [
  { code: '', label: '全部' },
  ...(codes || []).map((code) => ({ code, label: labels[code] }))
]
const statuses = computed(() => options(selected.value?.statuses)),
  types = computed(() => options(selected.value?.types))
const busy = ref(false),
  error = ref(''),
  rows = ref([]),
  page = ref(0),
  pages = ref(0)
let revision = 0,
  applied = {}
function asset(row, id) {
  return row.richContent.assets.find((x) => x.assetId === id)?.url || ''
}
watch(selected, (tab) => {
  revision++
  rows.value = []
  page.value = 0
  pages.value = 0
  busy.value = false
  status.value = 0
  type.value = 0
  keyword.value = ''
  if (tab) load(1)
})
async function load(next) {
  const tab = selected.value
  if (!tab) return
  const v = ++revision,
    actor = getSessionAccountId()
  busy.value = true
  error.value = ''
  if (next === 1) {
    rows.value = []
    page.value = 0
    pages.value = 0
    applied = {
      keyword: keyword.value || undefined,
      status: statuses.value[status.value].code || (tab.key === 'posts' ? 'all' : undefined),
      [tab.key === 'reports' ? 'targetType' : 'type']: types.value[type.value].code || undefined
    }
  }
  try {
    const result = await request('/ops/v1/' + tab.path, { data: { ...applied, page: next, pageSize: 20 } })
    if (v !== revision || actor !== getSessionAccountId()) return
    rows.value.push(...result[tab.key])
    page.value = next
    pages.value = result.pagination?.pages ?? Math.ceil(result.total / 20)
  } catch (cause) {
    if (v === revision) error.value = cause.message
  } finally {
    if (v === revision) busy.value = false
  }
}
function actions(row) {
  switch (selected.value?.key) {
    case 'posts':
      return ['approve', 'featured', 'reject']
    case 'items':
      return [
        row.status === 'PUBLISHED' ? 'hide' : 'publish',
        ...(row.status === 'REJECTED' ? [] : ['reject'])
      ]
    case 'comments':
      return [row.status === 'HIDDEN' ? 'restore' : 'hide']
    case 'reports':
      return row.status === 'pending'
        ? ['resolve', 'reject', row.targetType === 'comment' ? 'hide_comment' : 'take_down_post']
        : []
    default:
      return []
  }
}
function reviewActionClass(code) {
  if (selected.value?.key === 'comments' || ['approve', 'publish', 'resolve'].includes(code)) {
    return 'action-primary'
  }
  if (['reject', 'hide', 'hide_comment', 'take_down_post'].includes(code)) return 'action-danger'
  return ''
}
async function review(row, code) {
  if (busy.value) return
  const tab = selected.value,
    actor = getSessionAccountId(),
    v = revision
  busy.value = true
  error.value = ''
  try {
    const answer = await new Promise((resolve, reject) =>
      uni.showModal({
        title: labels[code],
        editable: tab.key !== 'items',
        placeholderText: '填写办理说明',
        content: tab.key === 'items' ? '确认更改这条评价的状态？' : '',
        success: resolve,
        fail: reject
      })
    )
    if (!answer.confirm || v !== revision || actor !== getSessionAccountId()) return
    const remark = answer.content?.trim() || undefined
    const data = {
      action: code === 'featured' ? 'approve' : code,
      ...(tab.key === 'posts'
        ? { remark, isFeatured: code === 'featured' }
        : tab.key === 'comments'
          ? { reason: remark }
          : tab.key === 'reports'
            ? { remark }
            : {})
    }
    await request(
      `/ops/v1/${tab.path}/${encodeURIComponent(row.id)}/${tab.key === 'reports' ? 'handle' : 'review'}`,
      { method: 'PATCH', data }
    )
    if (v === revision) await load(1)
  } catch (cause) {
    if (v === revision) error.value = cause.message
  } finally {
    if (v === revision) busy.value = false
  }
}
</script>

<style scoped src="../../styles/operations-direction-b.css"></style>
<style scoped src="../../styles/tour-mode-tabs.css"></style>
<style scoped>
.operation-screen .mode-tabs .action {
  min-width: 0;
  padding: 12rpx 4rpx;
  font-size: var(--dd-mobile-support);
}
.operation-screen .action-danger:not([disabled]) {
  color: var(--dd-danger);
  border-color: var(--dd-danger);
}
.card image,
.card video {
  max-width: 100%;
}
</style>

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
        {{ statusLabel(row) }}
      </view>
      <view class="support">{{ row.author?.nickname || row.account?.nickname || row.reporter?.nickname }}</view>
      <view v-if="row.rating">{{ row.rating }} 星</view>
      <view>{{ row.content || row.description || row.target?.comment?.content }}</view>
      <view v-if="row.reason">举报原因：{{ row.reason }}</view>
      <view v-if="selected.key === 'posts'" class="support">{{ checkLabels[row.checkStatus] || '检测状态未知' }}</view>
      <view v-if="selected.key === 'comments' && row.reviewedAt" class="support">
        隐藏记录 {{ formatReplyTime(row.reviewedAt) }} · {{ row.reviewReason || '无备注' }}
      </view>
      <view v-if="selected.key === 'reports' && row.handledAt" class="support">
        {{ labels[row.handledAction] || '已处理' }} · {{ formatReplyTime(row.handledAt) }} · {{ row.handledRemark || '无备注' }}
      </view>
      <view v-if="row.richContent">
        <view v-for="(node, n) in row.richContent.nodes" :key="n">
          <text v-if="node.type === 'text'">{{ node.text }}</text>
          <image v-else-if="selected.key === 'items' && node.type === 'image'" :src="asset(row, node.assetId)" mode="widthFix" />
          <video v-else-if="selected.key === 'items' && node.type === 'video'" :src="asset(row, node.assetId)" />
          <rich-text v-else-if="selected.key === 'items'" :nodes="node.html" />
          <text v-else>{{ String(node.html || '').replace(/<[^>]*>/g, ' ').trim() }}</text>
        </view>
      </view>
      <template v-if="selected.key === 'items'">
        <image v-for="url in row.images || []" :key="url" :src="url" mode="widthFix" />
      </template>
      <template v-else>
        <view v-if="imagePreviews[row.id]?.message" class="support">{{ imagePreviews[row.id].message }}</view>
        <image v-for="url in imagePreviews[row.id]?.urls || []" :key="url" :src="url" mode="widthFix" @tap="openPreview(row, url)" @error="dropPreview(row, url)" />
      </template>
      <view v-if="selected.key === 'items'" class="rating-reply">
        <view v-if="row.replyContent" class="reply-content">官方回复：{{ row.replyContent }}</view>
        <view v-else class="support">暂无回复</view>
        <view v-if="row.replyContent && row.replyCreatedAt" class="support">
          回复时间：{{ formatReplyTime(row.replyCreatedAt) }}
        </view>
        <form v-if="replyRowId === row.id" @submit="saveReply(row)">
          <label :for="'rating-reply-' + row.id">回复内容（1 至 500 字）</label>
          <textarea
            :id="'rating-reply-' + row.id"
            v-model="replyDraft"
            :maxlength="-1"
            :disabled="busy"
            aria-label="回复内容"
            placeholder="请输入回复内容"
          />
          <view v-if="replyError" class="error" role="alert">{{ replyError }}</view>
          <view class="operation-actions">
            <button class="action" :disabled="busy" @tap="closeReply">取消</button>
            <button class="action action-primary" form-type="submit" :disabled="busy">保存回复</button>
          </view>
        </form>
        <button v-else class="action" :disabled="busy" @tap="openReply(row)">
          {{ row.replyContent ? '编辑回复' : '回复' }}
        </button>
      </view>
      <view class="operation-actions">
        <button
          v-for="code in actions(row)"
          :key="code"
          class="action"
          :class="reviewActionClass(code)"
          :disabled="busy"
          @tap="review(row, code)"
        >{{ actionLabel(row, code) }}</button>
      </view>
    </view>
    <button v-if="page < pages" class="action" :disabled="busy" @tap="load(page + 1)">更多记录</button>
  </view>
</template>
<script setup>
import { computed, ref, watch } from 'vue'
import { onHide, onShow, onUnload } from '@dcloudio/uni-app'
import { request, getSessionAccountId, previewCommunityImages, replyRating, setAdminCommunityFeatured } from '../../utils/api.js'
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
    statuses: ['PENDING', 'PUBLISHED', 'REJECTED', 'HIDDEN'],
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
  PENDING: '待审核',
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
  featured: '设为精选排序',
  reject: '驳回',
  publish: '发布',
  hide: '隐藏',
  resolve: '处理完成',
  hide_comment: '隐藏被举报评论',
  take_down_post: '下架被举报帖子'
}
const checkLabels = {
  LEGACY: '历史内容',
  PENDING: '检测中',
  PASSED: '检测通过',
  REJECTED: '检测未通过',
  REVIEW: '待进一步核查'
}
function statusLabel(row) {
  if (selected.value?.key !== 'items' && row.status === 'PENDING') return '审核中'
  return labels[row.status] || '状态未知'
}
function actionLabel(row, code) {
  if (selected.value?.key === 'posts') {
    if (code === 'featured' && row.isFeatured) return '取消精选排序'
    if (code === 'reject' && row.status === 'PUBLISHED') return '下架违规帖子'
  }
  return labels[code]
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
const replyRowId = ref('')
const replyDraft = ref('')
const replyError = ref('')
const imagePreviews = ref({})
let visible = true
let revision = 0,
  applied = {}
function asset(row, id) {
  return row.richContent.assets.find((x) => x.assetId === id)?.url || ''
}
function clearPreviews() {
  imagePreviews.value = {}
}
async function loadPreview(row, images, current) {
  if (!images.length || !current()) return
  imagePreviews.value[row.id] = { urls: [], message: '正在读取图片' }
  try {
    const urls = (await previewCommunityImages(images)).filter(Boolean)
    if (current()) imagePreviews.value[row.id] = { urls, message: urls.length === images.length ? '' : '部分或全部图片无法预览' }
  } catch {
    if (current()) imagePreviews.value[row.id] = { urls: [], message: '图片暂无法预览' }
  }
}
function openPreview(row, url) {
  const urls = imagePreviews.value[row.id]?.urls
  if (visible && urls?.includes(url)) uni.previewImage({ urls, current: url })
}
function dropPreview(row, url) {
  const preview = imagePreviews.value[row.id]
  if (!preview?.urls.includes(url)) return
  preview.urls = preview.urls.filter((image) => image !== url)
  preview.message = '部分或全部图片无法预览'
}
function leavePage() {
  visible = false
  revision++
  clearPreviews()
  rows.value = []
  busy.value = false
}
onHide(leavePage)
onUnload(leavePage)
onShow(() => {
  if (!visible) {
    visible = true
    if (selected.value) void load(1)
  }
})
watch(selected, (tab) => {
  revision++
  clearPreviews()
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
  if (!tab || !visible) return
  const v = ++revision,
    actor = getSessionAccountId()
  busy.value = true
  error.value = ''
  if (next === 1) {
    closeReply()
    clearPreviews()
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
    const received = result[tab.key]
    rows.value.push(...received)
    if (tab.key !== 'items') {
      const current = () => visible && v === revision && actor === getSessionAccountId()
      await Promise.all(received.map((row) => loadPreview(row, row.images || row.target?.post?.images || [], current)))
    }
    if (v !== revision || actor !== getSessionAccountId()) return
    page.value = next
    pages.value = result.pagination?.pages ?? Math.ceil(result.total / 20)
  } catch (cause) {
    if (v === revision) error.value = cause.message
  } finally {
    if (v === revision) busy.value = false
  }
}
function formatReplyTime(value) {
  return new Date(value).toLocaleString('zh-CN', { hour12: false })
}
function openReply(row) {
  if (busy.value || selected.value?.key !== 'items') return
  replyRowId.value = row.id
  replyDraft.value = row.replyContent || ''
  replyError.value = ''
}
function closeReply() {
  replyRowId.value = ''
  replyDraft.value = ''
  replyError.value = ''
}
async function saveReply(row) {
  if (busy.value || selected.value?.key !== 'items' || replyRowId.value !== row.id) return
  const content = replyDraft.value.trim()
  if (!content || content.length > 500) {
    replyError.value = '请输入 1 至 500 字的回复'
    return
  }
  const actor = getSessionAccountId()
  const v = revision
  busy.value = true
  replyError.value = ''
  try {
    const result = await replyRating(row.id, content)
    if (v !== revision || actor !== getSessionAccountId()) return
    if (result?.replyContent && result.replyCreatedAt) {
      row.replyContent = result.replyContent
      row.replyCreatedAt = result.replyCreatedAt
      closeReply()
    } else {
      await load(1)
    }
    uni.showToast({ title: '回复已保存', icon: 'success' })
  } catch {
    if (v === revision && actor === getSessionAccountId()) replyError.value = '回复保存失败，请重试'
  } finally {
    if (v === revision) busy.value = false
  }
}
function canFeature(row) {
  return identity.value?.isPlatform && identity.value.accountId === getSessionAccountId() &&
    identity.value.permissions.includes('community.posts.review') &&
    row.status === 'PUBLISHED' && row.mediaStatus === 'ready' && row.checkStatus === 'PASSED'
}
function canHideComment(row) {
  return identity.value?.isPlatform && identity.value.accountId === getSessionAccountId() &&
    identity.value.permissions.includes('community.reports.handle') && row.status === 'PUBLISHED' &&
    row.checkStatus === 'PASSED' && Number.isInteger(row.checkVersion) && (row.checkVersion ?? 0) >= 1
}
function canHideReportedComment(row) {
  const comment = row.target?.comment
  return row.status === 'pending' && row.targetType === 'comment' && typeof comment?.id === 'string' &&
    Boolean(comment.id.trim()) && comment.id === row.targetId && canHideComment(comment)
}
function actions(row) {
  switch (selected.value?.key) {
    case 'posts':
      if (!identity.value?.isPlatform || identity.value.accountId !== getSessionAccountId() ||
        !identity.value.permissions.includes('community.posts.review')) return []
      return [
        ...(canFeature(row) ? ['featured'] : []),
        ...(['PENDING', 'PUBLISHED'].includes(row.status) ? ['reject'] : [])
      ]
    case 'items':
      return [
        row.status === 'PUBLISHED' ? 'hide' : 'publish',
        ...(row.status === 'REJECTED' ? [] : ['reject'])
      ]
    case 'comments':
      return canHideComment(row) ? ['hide'] : []
    case 'reports':
      if (row.status !== 'pending') return []
      if (row.targetType !== 'comment') return ['resolve', 'reject', 'take_down_post']
      return canHideReportedComment(row) ? ['resolve', 'reject', 'hide_comment'] : ['resolve', 'reject']
    default:
      return []
  }
}
function reviewActionClass(code) {
  if (['featured', 'publish', 'resolve'].includes(code)) {
    return 'action-primary'
  }
  if (['reject', 'hide', 'hide_comment', 'take_down_post'].includes(code)) return 'action-danger'
  return ''
}
async function review(row, code) {
  if (busy.value || !selected.value || !rows.value.includes(row) || !actions(row).includes(code)) return
  const tab = selected.value,
    actor = getSessionAccountId(),
    v = revision
  busy.value = true
  error.value = ''
  try {
    const answer = await new Promise((resolve, reject) =>
      uni.showModal({
        title: actionLabel(row, code),
        editable: tab.key !== 'items' && code !== 'featured',
        placeholderText: '填写办理说明',
        content: tab.key === 'items' ? '确认更改这条评价的状态？' : code === 'featured' ? '确认更改帖子精选状态？' : '',
        success: resolve,
        fail: reject
      })
    )
    if (!answer.confirm || v !== revision || actor !== getSessionAccountId() || !actions(row).includes(code)) return
    if (tab.key === 'posts' && code === 'featured') {
      if (!canFeature(row)) return
      const { post } = await setAdminCommunityFeatured(row.id, !row.isFeatured)
      if (v === revision && actor === getSessionAccountId()) row.isFeatured = post.isFeatured
      return
    }
    const remark = answer.content?.trim() || undefined
    const data = {
      action: code,
      ...(tab.key === 'posts'
        ? { remark }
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
    if (v === revision && actor === getSessionAccountId()) await load(1)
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
.rating-reply {
  margin-top: 16rpx;
  padding: 16rpx;
  border-radius: var(--dd-radius);
  background: var(--dd-teal-50);
}
.reply-content {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.rating-reply textarea {
  box-sizing: border-box;
  width: 100%;
  height: 180rpx;
  margin: 8rpx 0;
  padding: 12rpx;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}
</style>

<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">社区审核</p>
        <h2>帖子审核与精选</h2>
      </div>
      <div class="toolbar__actions">
        <el-input v-model="keyword" clearable placeholder="标题 / 内容 / 作者" @keyup.enter="loadPosts" />
        <el-select v-model="statusFilter" placeholder="状态" @change="handleFilterChange">
          <el-option label="全部状态" value="all" />
          <el-option label="审核中" value="PENDING" />
          <el-option label="已发布" value="PUBLISHED" />
          <el-option label="已驳回" value="REJECTED" />
        </el-select>
        <el-select v-model="typeFilter" placeholder="类型" @change="handleFilterChange">
          <el-option label="全部类型" value="all" />
          <el-option label="攻略" value="GUIDE" />
          <el-option label="体验" value="EXPERIENCE" />
          <el-option label="活动" value="ACTIVITY" />
          <el-option label="问答" value="QA" />
        </el-select>
        <el-button type="primary" plain @click="loadPosts">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-table v-loading="loading" :data="posts" row-key="id" border empty-text="暂无社区帖子">
      <el-table-column label="帖子" min-width="280">
        <template #default="{ row }">
          <strong>{{ row.title }}</strong>
          <small class="muted">{{ row.displayContent }}</small>
        </template>
      </el-table-column>
      <el-table-column label="作者" min-width="170">
        <template #default="{ row }">
          <strong>{{ row.author.nickname || '--' }}</strong>
          <small class="muted">{{ row.author.phone || '--' }}</small>
        </template>
      </el-table-column>
      <el-table-column label="类型 / 状态" min-width="140">
        <template #default="{ row }">
          <el-tag>{{ getPostTypeLabel(row.type) }}</el-tag>
          <small class="muted">{{ getPostStatusLabel(row.status) }} · {{ getCheckStatusLabel(row.checkStatus) }}</small>
        </template>
      </el-table-column>
      <el-table-column label="互动" min-width="150">
        <template #default="{ row }">
          {{ row.likeCount }} 赞 / {{ row.commentCount }} 评
          <small class="muted">{{ row.favoriteCount }} 收藏 · {{ row.viewCount }} 浏览</small>
        </template>
      </el-table-column>
      <el-table-column label="精选" min-width="90">
        <template #default="{ row }">
          <el-tag :type="row.isFeatured ? 'success' : 'info'">{{ row.isFeatured ? '精选' : '普通' }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="创建时间" min-width="170">
        <template #default="{ row }">{{ formatDateTime(row.createdAt) }}</template>
      </el-table-column>
      <el-table-column label="操作" min-width="130" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" @click="loadDetail(row)">查看</el-button>
        </template>
      </el-table-column>
    </el-table>

    <div class="pagination">
      <el-pagination
        background
        layout="total, prev, pager, next"
        :current-page="pagination.current"
        :page-size="pagination.pageSize"
        :total="pagination.total"
        @current-change="handlePageChange"
      />
    </div>

    <el-drawer v-model="detailVisible" @close="clearDetail" size="min(680px, 100vw)" title="社区帖子审核">
      <div v-if="selectedPost" class="drawer-body">
        <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />
        <section class="post-detail">
          <div>
            <p class="eyebrow">{{ getPostTypeLabel(selectedPost.type) }} · {{ getPostStatusLabel(selectedPost.status) }} · {{ getCheckStatusLabel(selectedPost.checkStatus) }}</p>
            <h3>{{ selectedPost.title }}</h3>
          </div>
          <p>{{ selectedPost.displayContent }}</p>
          <div v-if="previewMessage" role="status">{{ previewMessage }}</div>
          <el-image
            v-for="(url, index) in previews"
            :key="index"
            :src="url"
            :preview-src-list="previews"
            :initial-index="index"
            :preview-teleported="true"
            style="width: 100px; height: 100px; margin-right: 8px"
            fit="cover"
          >
            <template #error>图片暂不可用</template>
          </el-image>
          <div class="tags">
            <el-tag v-for="tag in selectedPost.tags" :key="tag" type="info">{{ tag }}</el-tag>
          </div>
          <small class="muted">
            作者 {{ selectedPost.author.nickname || '--' }} · {{ selectedPost.author.phone || '--' }} ·
            {{ selectedPost.likeCount }} 赞 / {{ selectedPost.commentCount }} 评
          </small>
        </section>

        <el-form label-position="top" class="review-form">
          <el-form-item label="精选排序">
            <el-switch
              :model-value="selectedPost.isFeatured"
              :disabled="!canFeature(selectedPost) || Boolean(activePostId)"
              @change="toggleFeatured"
            />
          </el-form-item>
          <el-form-item label="处理备注">
            <el-input v-model="reviewRemark" type="textarea" :rows="3" />
          </el-form-item>
        </el-form>

        <section class="comments">
          <h3>评论摘要</h3>
          <el-table :data="selectedPost.comments || []" row-key="id" border empty-text="暂无评论">
            <el-table-column label="评论" min-width="260">
              <template #default="{ row }">
                <strong>{{ row.author.nickname || '--' }}</strong>
                <small class="muted">{{ row.displayContent }}</small>
              </template>
            </el-table-column>
            <el-table-column label="点赞" prop="likeCount" min-width="80" />
            <el-table-column label="时间" min-width="160">
              <template #default="{ row }">{{ formatDateTime(row.createdAt) }}</template>
            </el-table-column>
            <el-table-column label="下架记录" min-width="180">
              <template #default="{ row }">
                <small v-if="row.reviewedAt">{{ formatDateTime(row.reviewedAt) }} · {{ row.reviewReason || '无备注' }}</small>
                <el-button v-if="canHideComment(row)" link type="danger" :disabled="Boolean(activePostId)" @click="hideComment(row)">隐藏违规评论</el-button>
              </template>
            </el-table-column>
          </el-table>
        </section>
      </div>
      <template #footer>
        <div v-if="selectedPost" class="drawer-actions">
          <el-button type="primary" plain @click="detailVisible = false">关闭</el-button>
          <el-button
            v-if="canReject(selectedPost)"
            class="reject-action"
            type="danger"
            plain
            :loading="activePostId === selectedPost.id"
            @click="rejectPost"
          >
            {{ selectedPost.status === 'PUBLISHED' ? '下架违规帖子' : '驳回' }}
          </el-button>
        </div>
      </template>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  ElAlert,
  ElButton,
  ElDrawer,
  ElForm,
  ElFormItem,
  ElInput,
  ElImage,
  ElMessage,
  ElOption,
  ElPagination,
  ElSelect,
  ElSwitch,
  ElTable,
  ElTableColumn,
  ElTag
} from 'element-plus'
import {
  fetchAdminCommunityPostDetail,
  fetchAdminCommunityPosts,
  previewCommunityImages,
  reviewAdminCommunityComment,
  reviewAdminCommunityPost,
  setAdminCommunityFeatured
} from '@/api/community'
import { useAuthStore } from '@/stores/auth'
import type { AdminCommunityCommentRecord, AdminCommunityPostRecord } from '@/api/types/community'
import { formatDateTime } from '@/modules/orders/order-utils'
import {
  normalizeCommunityPostFilter,
  normalizeCommunityPostListPayload,
  normalizeCommunityPostPayload
} from '../community-posts-page-logic'

const auth = useAuthStore()
const previews = ref<string[]>([])
const previewMessage = ref('')
let detailRevision = 0
let listRevision = 0
const posts = ref<AdminCommunityPostRecord[]>([])
const selectedPost = ref<AdminCommunityPostRecord | null>(null)
const loading = ref(false)
const errorMessage = ref('')
const keyword = ref('')
const statusFilter = ref('PENDING')
const typeFilter = ref('all')
const detailVisible = ref(false)
const activePostId = ref('')
const reviewRemark = ref('')
const pagination = ref({
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
})

function getPostTypeLabel(type?: string | null) {
  return (
    {
      GUIDE: '攻略',
      EXPERIENCE: '体验',
      ACTIVITY: '活动',
      QA: '问答'
    }[type || ''] || type || '--'
  )
}

function getPostStatusLabel(status?: string | null) {
  return (
    {
      PENDING: '审核中',
      PUBLISHED: '已发布',
      REJECTED: '已驳回'
    }[status || ''] || status || '--'
  )
}

function getCheckStatusLabel(status?: string | null) {
  const labels: Record<string, string> = {
    LEGACY: '历史内容',
    PENDING: '检测中',
    PASSED: '检测通过',
    REJECTED: '检测未通过',
    REVIEW: '待进一步核查'
  }
  return labels[status || ''] || '检测状态未知'
}

function normalizePost(post: AdminCommunityPostRecord): AdminCommunityPostRecord {
  const normalized = normalizeCommunityPostPayload(post)
  const audit = new Map(post.comments?.map((comment) => [comment.id, comment]))
  return {
    ...post,
    ...normalized,
    comments: normalized.comments?.map((comment) => ({ ...comment, ...audit.get(comment.id) }))
  }
}

function releasePreviews(urls: string[]) {
  for (const url of new Set(urls)) {
    if (url.startsWith('blob:')) URL.revokeObjectURL(url)
  }
}

function clearDetail() {
  detailRevision++
  releasePreviews(previews.value)
  previews.value = []
  previewMessage.value = ''
  selectedPost.value = null
  activePostId.value = ''
}

function closeDetail() {
  detailVisible.value = false
  clearDetail()
}

async function loadPreviews(images: string[], revision: number) {
  if (!images.length) return
  previewMessage.value = '正在读取图片'
  try {
    const urls = (await previewCommunityImages(images)).filter(Boolean)
    if (revision !== detailRevision) {
      releasePreviews(urls)
      return
    }
    previews.value = urls
    previewMessage.value = urls.length === images.length ? '' : '部分或全部图片无法预览'
  } catch {
    if (revision === detailRevision) previewMessage.value = '图片暂无法预览'
  }
}

function canFeature(post: AdminCommunityPostRecord) {
  return auth.hasPermission('community.posts.review') && post.status === 'PUBLISHED' &&
    post.mediaStatus === 'ready' && post.checkStatus === 'PASSED'
}

function canReject(post: AdminCommunityPostRecord) {
  return auth.hasPermission('community.posts.review') && ['PENDING', 'PUBLISHED'].includes(post.status)
}

function canHideComment(comment: AdminCommunityCommentRecord) {
  return auth.hasPermission('community.reports.handle') && comment.status === 'PUBLISHED' && comment.checkStatus === 'PASSED' &&
    Number.isInteger(comment.checkVersion) && (comment.checkVersion ?? 0) >= 1
}

async function loadPosts() {
  const revision = ++listRevision
  closeDetail()
  const token = auth.token
  const current = () => revision === listRevision && token === auth.token
  loading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchAdminCommunityPosts({
      status: normalizeCommunityPostFilter(statusFilter.value),
      type: normalizeCommunityPostFilter(typeFilter.value),
      keyword: keyword.value,
      page: pagination.value.current,
      pageSize: pagination.value.pageSize
    })
    if (!current()) return
    const normalized = normalizeCommunityPostListPayload(payload, pagination.value)
    posts.value = Array.isArray(payload?.posts) ? payload.posts.map(normalizePost) : normalized.posts
    pagination.value = normalized.pagination
  } catch (error) {
    if (current()) errorMessage.value = error instanceof Error ? error.message : '社区帖子加载失败'
  } finally {
    if (current()) loading.value = false
  }
}

async function loadDetail(post: AdminCommunityPostRecord) {
  clearDetail()
  const revision = detailRevision
  activePostId.value = post.id
  errorMessage.value = ''
  try {
    const detail = normalizePost(await fetchAdminCommunityPostDetail(post.id))
    if (revision !== detailRevision || detail.id !== post.id) return
    selectedPost.value = detail
    reviewRemark.value = ''
    detailVisible.value = true
    void loadPreviews(detail.images, revision)
  } catch (error) {
    if (revision === detailRevision) errorMessage.value = error instanceof Error ? error.message : '社区帖子详情加载失败'
  } finally {
    if (revision === detailRevision) activePostId.value = ''
  }
}

async function changePost(post: AdminCommunityPostRecord, action: () => Promise<{ post: AdminCommunityPostRecord }>, message: string) {
  const revision = detailRevision
  activePostId.value = post.id
  errorMessage.value = ''
  try {
    const result = await action()
    if (revision !== detailRevision) return
    const updated = normalizePost(result.post)
    const rejectRemovesRow = updated.status !== post.status && statusFilter.value !== 'all'
    posts.value = rejectRemovesRow
      ? posts.value.filter(({ id }) => id !== post.id)
      : posts.value.map((item) => item.id === post.id ? updated : item)
    if (rejectRemovesRow) pagination.value.total = Math.max(0, pagination.value.total - 1)
    selectedPost.value = updated
    ElMessage.success(message)
  } catch (error) {
    if (revision === detailRevision) errorMessage.value = error instanceof Error ? error.message : '社区帖子处理失败'
  } finally {
    if (revision === detailRevision) activePostId.value = ''
  }
}

async function toggleFeatured(value: string | number | boolean) {
  const post = selectedPost.value
  if (!post || activePostId.value || typeof value !== 'boolean' || !canFeature(post) || value === post.isFeatured) return
  const revision = detailRevision
  const current = () => revision === detailRevision && selectedPost.value?.id === post.id
  activePostId.value = post.id
  errorMessage.value = ''
  try {
    const { post: updated } = await setAdminCommunityFeatured(post.id, value)
    if (!current() || updated.id !== post.id) return
    post.isFeatured = updated.isFeatured
    const row = posts.value.find(({ id }) => id === post.id)
    if (row) row.isFeatured = updated.isFeatured
    ElMessage.success(updated.isFeatured ? '已设为精选' : '已取消精选')
  } catch (error) {
    if (current()) errorMessage.value = error instanceof Error ? error.message : '精选排序更新失败'
  } finally {
    if (current()) activePostId.value = ''
  }
}

async function rejectPost() {
  const post = selectedPost.value
  if (!post || activePostId.value || !canReject(post)) return
  await changePost(post, () => reviewAdminCommunityPost({ postId: post.id, action: 'reject', remark: reviewRemark.value.trim() || undefined }),
    post.status === 'PUBLISHED' ? '帖子已下架' : '帖子已驳回')
}

async function hideComment(comment: AdminCommunityCommentRecord) {
  const post = selectedPost.value
  if (!post || activePostId.value || !post.comments?.includes(comment) || !canHideComment(comment)) return
  const revision = detailRevision
  activePostId.value = post.id
  errorMessage.value = ''
  try {
    await reviewAdminCommunityComment({ commentId: comment.id, action: 'hide', reason: reviewRemark.value.trim() || undefined })
    if (revision !== detailRevision) return
    await loadDetail(post)
    ElMessage.success('评论已隐藏')
  } catch {
    if (revision === detailRevision) errorMessage.value = '评论隐藏失败，请重试'
  } finally {
    if (revision === detailRevision) activePostId.value = ''
  }
}

function handleFilterChange() {
  pagination.value.current = 1
  void loadPosts()
}

function handlePageChange(page: number) {
  pagination.value.current = page
  void loadPosts()
}

watch(() => auth.token, () => {
  listRevision++
  loading.value = false
  posts.value = []
  closeDetail()
})
onBeforeUnmount(() => {
  listRevision++
  clearDetail()
})
onMounted(loadPosts)
</script>

<style scoped>
.page,
.drawer-body,
.post-detail,
.comments {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}

.toolbar {
  padding: 20px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-card);
}

.toolbar__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.toolbar__actions .el-input {
  width: 240px;
  max-width: 100%;
}

.toolbar__actions .el-select {
  width: 140px;
  max-width: 100%;
}

.eyebrow {
  margin: 0 0 6px;
  color: var(--dd-link);
  font-size: var(--dd-pc-support);
}

.toolbar h2,
.post-detail h3,
.comments h3,
.post-detail p {
  margin: 0;
}

.toolbar h2 {
  font-size: var(--dd-pc-title);
  line-height: var(--dd-leading-title);
}

.page :deep(.el-table),
.comments :deep(.el-table) {
  min-width: 0;
  border-radius: var(--dd-radius);
}

.post-detail {
  padding: 16px;
  overflow-wrap: anywhere;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-card);
}

.post-detail .eyebrow {
  margin-bottom: 6px;
}

.muted {
  display: block;
  color: var(--dd-text-secondary);
}

.tags,
.drawer-actions,
.pagination {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.drawer-actions,
.pagination {
  justify-content: flex-end;
}

.drawer-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.reject-action {
  --el-button-bg-color: var(--dd-surface);
  --el-button-text-color: var(--dd-danger);
  --el-button-border-color: var(--dd-danger);
  --el-button-hover-bg-color: var(--dd-danger-soft);
  --el-button-hover-text-color: var(--dd-danger);
  --el-button-hover-border-color: var(--dd-danger);
}
</style>

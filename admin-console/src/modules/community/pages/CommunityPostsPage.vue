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
          <el-option label="待审核" value="PENDING" />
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
          <small class="muted">{{ getPostStatusLabel(row.status) }}</small>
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
          <el-button link type="primary" @click="loadDetail(row)">审核</el-button>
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

    <el-drawer v-model="detailVisible" size="min(680px, 100vw)" title="社区帖子审核">
      <div v-if="selectedPost" class="drawer-body">
        <section class="post-detail">
          <div>
            <p class="eyebrow">{{ getPostTypeLabel(selectedPost.type) }} · {{ getPostStatusLabel(selectedPost.status) }}</p>
            <h3>{{ selectedPost.title }}</h3>
          </div>
          <p>{{ selectedPost.displayContent }}</p>
          <div class="tags">
            <el-tag v-for="tag in selectedPost.tags" :key="tag" type="info">{{ tag }}</el-tag>
          </div>
          <small class="muted">
            作者 {{ selectedPost.author.nickname || '--' }} · {{ selectedPost.author.phone || '--' }} ·
            {{ selectedPost.likeCount }} 赞 / {{ selectedPost.commentCount }} 评
          </small>
        </section>

        <el-form label-position="top" class="review-form">
          <el-form-item label="精选">
            <el-switch v-model="reviewFeatured" />
          </el-form-item>
          <el-form-item label="审核备注">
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
          </el-table>
        </section>
      </div>
      <template #footer>
        <div v-if="selectedPost" class="drawer-actions">
          <el-button type="primary" plain @click="detailVisible = false">关闭</el-button>
          <el-button
            class="reject-action"
            type="danger"
            plain
            :loading="activePostId === selectedPost.id"
            @click="reviewPost('reject')"
          >
            驳回
          </el-button>
          <el-button
            type="primary"
            :loading="activePostId === selectedPost.id"
            @click="reviewPost('approve')"
          >
            通过
          </el-button>
        </div>
      </template>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import {
  ElAlert,
  ElButton,
  ElDrawer,
  ElForm,
  ElFormItem,
  ElInput,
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
  reviewAdminCommunityPost
} from '@/api/community'
import type { AdminCommunityPostRecord } from '@/api/types/community'
import { formatDateTime } from '@/modules/orders/order-utils'
import {
  buildCommunityPostReviewPlan,
  evaluateCommunityPostsLoad,
  normalizeCommunityPostFilter,
  normalizeCommunityPostListPayload,
  normalizeCommunityPostPayload
} from '../community-posts-page-logic'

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
const reviewFeatured = ref(false)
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
      PENDING: '待审核',
      PUBLISHED: '已发布',
      REJECTED: '已驳回'
    }[status || ''] || status || '--'
  )
}

async function loadPosts() {
  if (evaluateCommunityPostsLoad({ loading: loading.value }).status === 'busy') {
    return
  }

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
    const normalized = normalizeCommunityPostListPayload(payload, pagination.value)
    posts.value = normalized.posts
    pagination.value = normalized.pagination
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '社区帖子加载失败'
  } finally {
    loading.value = false
  }
}

async function loadDetail(post: AdminCommunityPostRecord) {
  activePostId.value = post.id
  errorMessage.value = ''
  try {
    const detail = normalizeCommunityPostPayload(await fetchAdminCommunityPostDetail(post.id))
    selectedPost.value = detail
    reviewFeatured.value = detail.isFeatured
    reviewRemark.value = ''
    detailVisible.value = true
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '社区帖子详情加载失败'
  } finally {
    activePostId.value = ''
  }
}

async function reviewPost(action: 'approve' | 'reject') {
  const plan = buildCommunityPostReviewPlan({
    activePostId: activePostId.value,
    postId: selectedPost.value?.id,
    action,
    remark: reviewRemark.value,
    isFeatured: reviewFeatured.value
  })
  if (plan.status !== 'ready') {
    return
  }

  activePostId.value = plan.postId
  errorMessage.value = ''
  try {
    const result = await reviewAdminCommunityPost(plan.payload)
    selectedPost.value = normalizeCommunityPostPayload(result.post)
    reviewFeatured.value = selectedPost.value.isFeatured
    ElMessage.success(action === 'approve' ? '帖子已通过' : '帖子已驳回')
    await loadPosts()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '社区帖子审核失败'
  } finally {
    activePostId.value = ''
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

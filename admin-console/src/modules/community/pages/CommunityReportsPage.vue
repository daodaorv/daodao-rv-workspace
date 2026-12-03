<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">内容治理</p>
        <h2>评论与举报处理</h2>
      </div>
      <div class="toolbar__actions">
        <el-button type="primary" plain @click="refreshAll">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-tabs v-model="activeTab">
      <el-tab-pane label="评论治理" name="comments">
        <section class="filters">
          <el-input v-model="commentKeyword" clearable placeholder="评论 / 作者 / 帖子" @keyup.enter="loadComments" />
          <el-select v-model="commentStatus" placeholder="评论状态" @change="handleCommentFilterChange">
            <el-option label="全部状态" value="all" />
            <el-option label="公开" value="PUBLISHED" />
            <el-option label="已隐藏" value="HIDDEN" />
          </el-select>
          <el-select v-model="commentType" placeholder="帖子类型" @change="handleCommentFilterChange">
            <el-option label="全部类型" value="all" />
            <el-option label="攻略" value="GUIDE" />
            <el-option label="体验" value="EXPERIENCE" />
            <el-option label="活动" value="ACTIVITY" />
            <el-option label="问答" value="QA" />
          </el-select>
          <el-button type="primary" plain @click="loadComments">查询</el-button>
        </section>

        <el-table v-loading="commentsLoading" :data="comments" row-key="id" border empty-text="暂无社区评论">
          <el-table-column label="评论" min-width="280">
            <template #default="{ row }">
              <strong>{{ row.content }}</strong>
              <small class="muted">{{ row.post.title || '--' }}</small>
            </template>
          </el-table-column>
          <el-table-column label="作者" min-width="160">
            <template #default="{ row }">
              <strong>{{ row.author.nickname || '--' }}</strong>
              <small class="muted">{{ row.author.phone || '--' }}</small>
            </template>
          </el-table-column>
          <el-table-column label="状态" min-width="100">
            <template #default="{ row }">
              <el-tag :type="row.status === 'HIDDEN' ? 'danger' : 'success'">{{ getCommentStatusLabel(row.status) }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="时间" min-width="170">
            <template #default="{ row }">{{ formatDateTime(row.createdAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" min-width="150" fixed="right">
            <template #default="{ row }">
              <el-button
                v-if="row.status !== 'HIDDEN'"
                link
                type="danger"
                :loading="activeCommentId === row.id"
                @click="reviewComment(row.id, 'hide')"
              >
                隐藏
              </el-button>
              <el-button
                v-else
                link
                type="primary"
                :loading="activeCommentId === row.id"
                @click="reviewComment(row.id, 'restore')"
              >
                恢复
              </el-button>
            </template>
          </el-table-column>
        </el-table>

        <div class="pagination">
          <el-pagination
            background
            layout="total, prev, pager, next"
            :current-page="commentPagination.current"
            :page-size="commentPagination.pageSize"
            :total="commentPagination.total"
            @current-change="handleCommentPageChange"
          />
        </div>
      </el-tab-pane>

      <el-tab-pane label="举报处理" name="reports">
        <section class="filters">
          <el-input v-model="reportKeyword" clearable placeholder="举报 / 目标 / 用户" @keyup.enter="loadReports" />
          <el-select v-model="reportStatus" placeholder="处理状态" @change="handleReportFilterChange">
            <el-option label="全部状态" value="all" />
            <el-option label="待处理" value="pending" />
            <el-option label="已处理" value="handled" />
            <el-option label="已驳回" value="rejected" />
          </el-select>
          <el-select v-model="reportTargetType" placeholder="目标类型" @change="handleReportFilterChange">
            <el-option label="全部目标" value="all" />
            <el-option label="帖子" value="post" />
            <el-option label="评论" value="comment" />
          </el-select>
          <el-select v-model="reportReason" placeholder="举报原因" @change="handleReportFilterChange">
            <el-option label="全部原因" value="all" />
            <el-option label="广告" value="spam" />
            <el-option label="辱骂" value="abuse" />
            <el-option label="违法违规" value="illegal" />
            <el-option label="其他" value="other" />
          </el-select>
          <el-button type="primary" plain @click="loadReports">查询</el-button>
        </section>

        <el-table v-loading="reportsLoading" :data="reports" row-key="id" border empty-text="暂无社区举报">
          <el-table-column label="举报目标" min-width="280">
            <template #default="{ row }">
              <strong>{{ getReportTargetTitle(row) }}</strong>
              <small class="muted">{{ row.targetId }}</small>
            </template>
          </el-table-column>
          <el-table-column label="举报人" min-width="160">
            <template #default="{ row }">
              <strong>{{ row.reporter.nickname || '--' }}</strong>
              <small class="muted">{{ row.reporter.phone || '--' }}</small>
            </template>
          </el-table-column>
          <el-table-column label="原因" min-width="180">
            <template #default="{ row }">
              {{ getReportReasonLabel(row.reason) }}
              <small class="muted">{{ row.description || '--' }}</small>
            </template>
          </el-table-column>
          <el-table-column label="状态" min-width="100">
            <template #default="{ row }">
              <el-tag :type="row.status === 'pending' ? 'warning' : row.status === 'handled' ? 'success' : 'info'">
                {{ getReportStatusLabel(row.status) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="提交时间" min-width="170">
            <template #default="{ row }">{{ formatDateTime(row.createdAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" min-width="240" fixed="right">
            <template #default="{ row }">
              <template v-if="row.status === 'pending'">
                <el-button link type="primary" :loading="activeReportId === row.id" @click="handleReport(row.id, 'resolve')">
                  标记处理
                </el-button>
                <el-button link type="warning" :loading="activeReportId === row.id" @click="handleReport(row.id, 'reject')">
                  驳回
                </el-button>
                <el-button
                  v-if="row.targetType === 'comment'"
                  link
                  type="danger"
                  :loading="activeReportId === row.id"
                  @click="handleReport(row.id, 'hide_comment')"
                >
                  隐藏评论
                </el-button>
                <el-button link type="danger" :loading="activeReportId === row.id" @click="handleReport(row.id, 'take_down_post')">
                  下架帖子
                </el-button>
              </template>
              <span v-else class="muted">{{ row.handledRemark || row.handledAction || '已处理' }}</span>
            </template>
          </el-table-column>
        </el-table>

        <div class="pagination">
          <el-pagination
            background
            layout="total, prev, pager, next"
            :current-page="reportPagination.current"
            :page-size="reportPagination.pageSize"
            :total="reportPagination.total"
            @current-change="handleReportPageChange"
          />
        </div>
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import {
  ElAlert,
  ElButton,
  ElInput,
  ElMessage,
  ElOption,
  ElPagination,
  ElSelect,
  ElTabPane,
  ElTable,
  ElTableColumn,
  ElTabs,
  ElTag
} from 'element-plus'
import {
  fetchAdminCommunityComments,
  fetchAdminCommunityReports,
  handleAdminCommunityReport,
  reviewAdminCommunityComment
} from '@/api/community'
import type { AdminCommunityModeratedCommentRecord, AdminCommunityReportRecord, HandleAdminCommunityReportParams } from '@/api/types/community'
import { formatDateTime } from '@/modules/orders/order-utils'
import {
  buildCommunityCommentReviewPlan,
  buildCommunityReportHandlePlan,
  evaluateCommunityReportsLoad,
  normalizeCommunityCommentModerationListPayload,
  normalizeCommunityModerationFilter,
  normalizeCommunityReportListPayload
} from '../community-reports-page-logic'

const activeTab = ref('comments')
const comments = ref<AdminCommunityModeratedCommentRecord[]>([])
const reports = ref<AdminCommunityReportRecord[]>([])
const commentsLoading = ref(false)
const reportsLoading = ref(false)
const errorMessage = ref('')
const activeCommentId = ref('')
const activeReportId = ref('')
const commentKeyword = ref('')
const commentStatus = ref('PUBLISHED')
const commentType = ref('all')
const reportKeyword = ref('')
const reportStatus = ref('pending')
const reportTargetType = ref('all')
const reportReason = ref('all')
const commentPagination = ref({
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
})
const reportPagination = ref({
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
})

function getCommentStatusLabel(status?: string | null) {
  return (
    {
      PUBLISHED: '公开',
      HIDDEN: '已隐藏'
    }[status || ''] || status || '--'
  )
}

function getReportStatusLabel(status?: string | null) {
  return (
    {
      pending: '待处理',
      handled: '已处理',
      rejected: '已驳回'
    }[status || ''] || status || '--'
  )
}

function getReportReasonLabel(reason?: string | null) {
  return (
    {
      spam: '广告',
      abuse: '辱骂',
      illegal: '违法违规',
      other: '其他'
    }[reason || ''] || reason || '--'
  )
}

function getReportTargetTitle(report: AdminCommunityReportRecord) {
  if (report.targetType === 'comment') {
    return report.target.comment?.content || report.target.post?.title || '评论'
  }

  return report.target.post?.title || '帖子'
}

async function loadComments() {
  if (evaluateCommunityReportsLoad({ loading: commentsLoading.value }).status === 'busy') {
    return
  }

  commentsLoading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchAdminCommunityComments({
      status: normalizeCommunityModerationFilter(commentStatus.value),
      type: normalizeCommunityModerationFilter(commentType.value),
      keyword: commentKeyword.value,
      page: commentPagination.value.current,
      pageSize: commentPagination.value.pageSize
    })
    const normalized = normalizeCommunityCommentModerationListPayload(payload, commentPagination.value)
    comments.value = normalized.comments
    commentPagination.value = normalized.pagination
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '社区评论加载失败'
  } finally {
    commentsLoading.value = false
  }
}

async function loadReports() {
  if (evaluateCommunityReportsLoad({ loading: reportsLoading.value }).status === 'busy') {
    return
  }

  reportsLoading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchAdminCommunityReports({
      status: normalizeCommunityModerationFilter(reportStatus.value),
      targetType: normalizeCommunityModerationFilter(reportTargetType.value),
      reason: normalizeCommunityModerationFilter(reportReason.value),
      keyword: reportKeyword.value,
      page: reportPagination.value.current,
      pageSize: reportPagination.value.pageSize
    })
    const normalized = normalizeCommunityReportListPayload(payload, reportPagination.value)
    reports.value = normalized.reports
    reportPagination.value = normalized.pagination
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '社区举报加载失败'
  } finally {
    reportsLoading.value = false
  }
}

async function reviewComment(commentId: string, action: 'hide' | 'restore') {
  const plan = buildCommunityCommentReviewPlan({
    activeCommentId: activeCommentId.value,
    commentId,
    action,
    reason: action === 'hide' ? 'PC 管理端内容治理' : 'PC 管理端复核恢复'
  })
  if (plan.status !== 'ready') {
    return
  }

  activeCommentId.value = plan.commentId
  errorMessage.value = ''
  try {
    await reviewAdminCommunityComment(plan.payload)
    ElMessage.success(action === 'hide' ? '评论已隐藏' : '评论已恢复')
    await Promise.all([loadComments(), loadReports()])
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '评论处理失败'
  } finally {
    activeCommentId.value = ''
  }
}

async function handleReport(reportId: string, action: HandleAdminCommunityReportParams['action']) {
  const plan = buildCommunityReportHandlePlan({
    activeReportId: activeReportId.value,
    reportId,
    action,
    remark: 'PC 管理端举报处理'
  })
  if (plan.status !== 'ready') {
    return
  }

  activeReportId.value = plan.reportId
  errorMessage.value = ''
  try {
    await handleAdminCommunityReport(plan.payload)
    ElMessage.success('举报已处理')
    await Promise.all([loadReports(), loadComments()])
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '举报处理失败'
  } finally {
    activeReportId.value = ''
  }
}

function handleCommentFilterChange() {
  commentPagination.value.current = 1
  void loadComments()
}

function handleReportFilterChange() {
  reportPagination.value.current = 1
  void loadReports()
}

function handleCommentPageChange(page: number) {
  commentPagination.value.current = page
  void loadComments()
}

function handleReportPageChange(page: number) {
  reportPagination.value.current = page
  void loadReports()
}

function refreshAll() {
  void Promise.all([loadComments(), loadReports()])
}

onMounted(refreshAll)
</script>

<style scoped>
.page {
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

.toolbar h2,
.eyebrow {
  margin: 0;
}

.eyebrow {
  margin-bottom: 6px;
  color: var(--dd-link);
  font-size: var(--dd-pc-support);
}

.toolbar h2 {
  font-size: var(--dd-pc-title);
  line-height: var(--dd-leading-title);
}

.page :deep(.el-tabs__header) {
  --el-color-primary: var(--dd-link);
}

.filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
  padding: 12px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-card);
}

.filters .el-input {
  flex: 1 1 220px;
  min-width: 0;
}

.filters .el-select {
  width: 140px;
  max-width: 100%;
}

.page :deep(.el-table) {
  min-width: 0;
  border-radius: var(--dd-radius);
}

.muted {
  display: block;
  color: var(--dd-text-secondary);
}

.pagination {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}

</style>

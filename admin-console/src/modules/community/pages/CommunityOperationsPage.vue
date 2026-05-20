<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">社区运营</p>
        <h2>话题标签与推荐位</h2>
        <p>接入真实 `/api/admin/v1/community/topics` 与 `/api/admin/v1/community/recommendations`。</p>
      </div>
      <el-button type="primary" :loading="loading" @click="loadAll">刷新</el-button>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-tabs v-model="activeTab">
      <el-tab-pane label="话题标签" name="topics">
        <section class="table-toolbar table-toolbar--topics">
          <el-select v-model="topicFilters.status" placeholder="状态" @change="loadTopics">
            <el-option label="全部状态" value="all" />
            <el-option label="启用" value="active" />
            <el-option label="停用" value="inactive" />
          </el-select>
          <el-input v-model="topicFilters.keyword" clearable placeholder="话题名称/描述" @keyup.enter="loadTopics" />
          <el-button :loading="topicsLoading" @click="loadTopics">查询</el-button>
          <el-button type="primary" @click="openTopicEditor()">新建话题</el-button>
        </section>

        <el-table v-loading="topicsLoading" :data="topics" row-key="id" border empty-text="暂无社区话题">
          <el-table-column label="话题" min-width="220">
            <template #default="{ row }">
              <strong>{{ row.name || '--' }}</strong>
              <small class="muted">{{ row.description || '暂无描述' }}</small>
            </template>
          </el-table-column>
          <el-table-column label="帖子数" prop="postCount" min-width="90" />
          <el-table-column label="排序" prop="sort" min-width="80" />
          <el-table-column label="状态" min-width="90">
            <template #default="{ row }">
              <el-tag :type="row.active ? 'success' : 'info'">{{ row.active ? '启用' : '停用' }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" min-width="100">
            <template #default="{ row }">
              <el-button link type="primary" :loading="activeTopicId === row.id" @click="openTopicEditor(row)">编辑</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="推荐位" name="recommendations">
        <section class="table-toolbar table-toolbar--recommendations">
          <el-select v-model="recommendationFilters.status" placeholder="状态" @change="handleRecommendationFilter">
            <el-option label="全部状态" value="all" />
            <el-option label="启用" value="active" />
            <el-option label="停用" value="inactive" />
          </el-select>
          <el-input v-model="recommendationFilters.slot" clearable placeholder="推荐位编码" @keyup.enter="handleRecommendationFilter" />
          <el-input v-model="recommendationFilters.keyword" clearable placeholder="帖子 ID/标题/理由" @keyup.enter="handleRecommendationFilter" />
          <el-button :loading="recommendationsLoading" @click="handleRecommendationFilter">查询</el-button>
          <el-button type="primary" @click="openRecommendationEditor()">新建推荐</el-button>
        </section>

        <el-table v-loading="recommendationsLoading" :data="recommendations" row-key="id" border empty-text="暂无推荐位">
          <el-table-column label="推荐位" min-width="160" prop="slot" />
          <el-table-column label="帖子" min-width="240">
            <template #default="{ row }">
              <strong>{{ row.post?.title || row.title || row.postId }}</strong>
              <small class="muted">{{ row.postId }} · {{ row.reason || '暂无推荐理由' }}</small>
            </template>
          </el-table-column>
          <el-table-column label="排序" prop="sort" min-width="80" />
          <el-table-column label="状态" min-width="90">
            <template #default="{ row }">
              <el-tag :type="row.active ? 'success' : 'info'">{{ row.active ? '启用' : '停用' }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" min-width="160">
            <template #default="{ row }">
              <el-button link type="primary" :loading="activeRecommendationId === row.id" @click="openRecommendationEditor(row)">编辑</el-button>
              <el-button link type="danger" :loading="activeRecommendationId === row.id" @click="handleDeleteRecommendation(row.id)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>

        <el-pagination
          v-if="recommendationPagination.total > 0"
          v-model:current-page="recommendationPagination.current"
          v-model:page-size="recommendationPagination.pageSize"
          class="pager"
          layout="total, sizes, prev, pager, next"
          :page-sizes="[10, 20, 50]"
          :total="recommendationPagination.total"
          @current-change="loadRecommendations"
          @size-change="handleRecommendationPageSizeChange"
        />
      </el-tab-pane>
    </el-tabs>

    <el-drawer v-model="topicDrawerVisible" :title="editingTopicId ? '编辑话题' : '新建话题'" size="420px">
      <div class="drawer-form">
        <label class="field"><span>话题名称</span><el-input v-model="topicDraft.name" maxlength="40" /></label>
        <label class="field"><span>描述</span><el-input v-model="topicDraft.description" type="textarea" :rows="3" maxlength="200" /></label>
        <label class="field"><span>排序</span><el-input-number v-model="topicDraft.sort" :min="0" /></label>
        <div class="switch-row"><span>启用话题</span><el-switch v-model="topicDraft.active" /></div>
        <div class="drawer-actions">
          <el-button @click="topicDrawerVisible = false">取消</el-button>
          <el-button type="primary" :loading="Boolean(activeTopicId)" @click="handleSaveTopic">保存</el-button>
        </div>
      </div>
    </el-drawer>

    <el-drawer v-model="recommendationDrawerVisible" :title="editingRecommendationId ? '编辑推荐位' : '新建推荐位'" size="520px">
      <div class="drawer-form">
        <div class="grid-two">
          <label class="field"><span>推荐位编码</span><el-input v-model="recommendationDraft.slot" placeholder="home_top" /></label>
          <label class="field"><span>帖子 ID</span><el-input v-model="recommendationDraft.postId" :disabled="Boolean(editingRecommendationId)" /></label>
        </div>
        <label class="field"><span>展示标题</span><el-input v-model="recommendationDraft.title" /></label>
        <label class="field"><span>推荐理由</span><el-input v-model="recommendationDraft.reason" type="textarea" :rows="3" /></label>
        <div class="grid-two">
          <label class="field"><span>开始时间 ISO</span><el-input v-model="recommendationDraft.startsAt" placeholder="2026-05-10T00:00:00.000Z" /></label>
          <label class="field"><span>结束时间 ISO</span><el-input v-model="recommendationDraft.endsAt" placeholder="可留空" /></label>
        </div>
        <label class="field"><span>排序</span><el-input-number v-model="recommendationDraft.sort" :min="0" /></label>
        <div class="switch-row"><span>启用推荐位</span><el-switch v-model="recommendationDraft.active" /></div>
        <div class="drawer-actions">
          <el-button @click="recommendationDrawerVisible = false">取消</el-button>
          <el-button type="primary" :loading="Boolean(activeRecommendationId)" @click="handleSaveRecommendation">保存</el-button>
        </div>
      </div>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  createAdminCommunityRecommendation,
  createAdminCommunityTopic,
  deleteAdminCommunityRecommendation,
  fetchAdminCommunityRecommendations,
  fetchAdminCommunityTopics,
  updateAdminCommunityRecommendation,
  updateAdminCommunityTopic
} from '@/api/community'
import type { AdminCommunityRecommendationRecord, AdminCommunityTopicRecord } from '@/api/types'
import {
  buildCommunityRecommendationDeletePlan,
  buildCommunityRecommendationSavePlan,
  buildCommunityTopicSavePlan,
  createEditableCommunityRecommendationDraft,
  createEditableCommunityTopicDraft,
  evaluateCommunityOperationsLoad,
  normalizeCommunityOperationsFilter,
  normalizeCommunityRecommendationListPayload,
  normalizeCommunityTopicListPayload,
  type EditableCommunityRecommendationDraft,
  type EditableCommunityTopicDraft
} from '../community-operations-page-logic'

const activeTab = ref('topics')
const topics = ref<AdminCommunityTopicRecord[]>([])
const recommendations = ref<AdminCommunityRecommendationRecord[]>([])
const topicsLoading = ref(false)
const recommendationsLoading = ref(false)
const errorMessage = ref('')
const activeTopicId = ref('')
const activeRecommendationId = ref('')
const topicDrawerVisible = ref(false)
const recommendationDrawerVisible = ref(false)
const editingTopicId = ref('')
const editingRecommendationId = ref('')
const topicDraft = reactive<EditableCommunityTopicDraft>(createEditableCommunityTopicDraft(null))
const recommendationDraft = reactive<EditableCommunityRecommendationDraft>(createEditableCommunityRecommendationDraft(null))
const topicFilters = reactive({ status: 'all', keyword: '' })
const recommendationFilters = reactive({ status: 'all', slot: '', keyword: '' })
const recommendationPagination = reactive({ current: 1, pageSize: 20, total: 0, pages: 0 })
const loading = computed(() => topicsLoading.value || recommendationsLoading.value)

async function loadTopics() {
  if (evaluateCommunityOperationsLoad({ loading: topicsLoading.value }).status === 'busy') return
  topicsLoading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchAdminCommunityTopics({ status: normalizeCommunityOperationsFilter(topicFilters.status), keyword: topicFilters.keyword })
    topics.value = normalizeCommunityTopicListPayload(payload).topics
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '社区话题加载失败'
  } finally {
    topicsLoading.value = false
  }
}

async function loadRecommendations() {
  if (evaluateCommunityOperationsLoad({ loading: recommendationsLoading.value }).status === 'busy') return
  recommendationsLoading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchAdminCommunityRecommendations({
      status: normalizeCommunityOperationsFilter(recommendationFilters.status),
      slot: normalizeCommunityOperationsFilter(recommendationFilters.slot),
      keyword: recommendationFilters.keyword,
      page: recommendationPagination.current,
      pageSize: recommendationPagination.pageSize
    })
    const normalized = normalizeCommunityRecommendationListPayload(payload, recommendationPagination)
    recommendations.value = normalized.recommendations
    Object.assign(recommendationPagination, normalized.pagination)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '社区推荐位加载失败'
  } finally {
    recommendationsLoading.value = false
  }
}

async function loadAll() {
  await Promise.all([loadTopics(), loadRecommendations()])
}

function openTopicEditor(topic?: AdminCommunityTopicRecord) {
  editingTopicId.value = topic?.id ?? ''
  Object.assign(topicDraft, createEditableCommunityTopicDraft(topic ?? null))
  topicDrawerVisible.value = true
}

function openRecommendationEditor(recommendation?: AdminCommunityRecommendationRecord) {
  editingRecommendationId.value = recommendation?.id ?? ''
  Object.assign(recommendationDraft, createEditableCommunityRecommendationDraft(recommendation ?? null))
  recommendationDrawerVisible.value = true
}

async function handleSaveTopic() {
  const plan = buildCommunityTopicSavePlan({ activeTopicId: activeTopicId.value, topicId: editingTopicId.value, draft: topicDraft })
  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') ElMessage.warning(plan.message)
    return
  }
  activeTopicId.value = plan.mode === 'update' ? plan.topicId : plan.payload.name
  try {
    if (plan.mode === 'update') await updateAdminCommunityTopic(plan.topicId, plan.payload)
    else await createAdminCommunityTopic(plan.payload)
    topicDrawerVisible.value = false
    await loadTopics()
    ElMessage.success('社区话题已保存')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '社区话题保存失败')
  } finally {
    activeTopicId.value = ''
  }
}

async function handleSaveRecommendation() {
  const plan = buildCommunityRecommendationSavePlan({ activeRecommendationId: activeRecommendationId.value, recommendationId: editingRecommendationId.value, draft: recommendationDraft })
  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') ElMessage.warning(plan.message)
    return
  }
  activeRecommendationId.value = plan.mode === 'update' ? plan.recommendationId : plan.payload.postId
  try {
    if (plan.mode === 'update') await updateAdminCommunityRecommendation(plan.recommendationId, plan.payload)
    else await createAdminCommunityRecommendation(plan.payload)
    recommendationDrawerVisible.value = false
    await loadRecommendations()
    ElMessage.success('社区推荐位已保存')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '社区推荐位保存失败')
  } finally {
    activeRecommendationId.value = ''
  }
}

async function handleDeleteRecommendation(recommendationId: string) {
  const plan = buildCommunityRecommendationDeletePlan({ activeRecommendationId: activeRecommendationId.value, recommendationId })
  if (plan.status !== 'ready') return
  activeRecommendationId.value = plan.recommendationId
  try {
    await deleteAdminCommunityRecommendation(plan.recommendationId)
    await loadRecommendations()
    ElMessage.success('社区推荐位已删除')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '社区推荐位删除失败')
  } finally {
    activeRecommendationId.value = ''
  }
}

function handleRecommendationFilter() {
  recommendationPagination.current = 1
  void loadRecommendations()
}

function handleRecommendationPageSizeChange() {
  recommendationPagination.current = 1
  void loadRecommendations()
}

onMounted(() => {
  void loadAll()
})
</script>

<style scoped>
.page { display: grid; gap: 18px; }
.toolbar, .table-toolbar, .drawer-form { border: 1px solid var(--dd-line); border-radius: 16px; background: #fff; }
.toolbar { display: flex; align-items: end; justify-content: space-between; gap: 16px; padding: 18px; }
.toolbar h2, .toolbar p, .eyebrow { margin: 0; }
.eyebrow, .muted, .field span, .switch-row span { color: rgba(22, 33, 47, 0.58); }
.table-toolbar { display: grid; gap: 10px; margin-bottom: 12px; padding: 12px; }
.table-toolbar--topics { grid-template-columns: 160px minmax(220px, 1fr) auto auto; }
.table-toolbar--recommendations { grid-template-columns: 150px 180px minmax(220px, 1fr) auto auto; }
.muted { display: block; margin-top: 4px; font-size: 12px; }
.pager { margin-top: 14px; justify-content: flex-end; }
.drawer-form, .field { display: grid; gap: 12px; }
.grid-two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.switch-row, .drawer-actions { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.drawer-actions { justify-content: flex-end; }
@media (max-width: 960px) { .toolbar, .table-toolbar--topics, .table-toolbar--recommendations, .grid-two { display: grid; grid-template-columns: 1fr; } }
</style>

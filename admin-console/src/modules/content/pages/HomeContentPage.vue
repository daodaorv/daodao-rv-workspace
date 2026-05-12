<template>
  <div class="page">
    <section class="page__hero">
      <div>
        <p class="eyebrow">内容配置</p>
        <h2>首页内容配置</h2>
        <p class="hero-copy">Phase 2：发布前预览差异、影响范围提示与审计回滚，管理动作走 /api/admin/v1。</p>
      </div>
      <div class="page__actions">
        <el-button :loading="loading" @click="loadContent">刷新</el-button>
        <el-button :disabled="!canPublishContent" :loading="previewing" @click="handlePreview">预览差异</el-button>
        <el-button type="primary" :disabled="!canPublishContent" :loading="publishing" @click="handlePublish">发布到小程序</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />
    <el-alert v-if="!canPublishContent" type="warning" :closable="false" title="当前账号缺少 content.home 权限，发布、预览和回滚按钮已禁用" />

    <section v-if="previewSummary" class="card insight-card">
      <div class="card__header">
        <div>
          <h3>发布前预览</h3>
          <p>{{ previewSummary.statusText }} · {{ previewSummary.diffText }}</p>
        </div>
        <el-tag :type="previewResult?.status === 'valid' ? 'success' : 'warning'">{{ previewResult?.status === 'valid' ? '可发布' : '需修正' }}</el-tag>
      </div>
      <p class="impact-copy">{{ previewSummary.impactText }}</p>
      <ul v-if="previewSummary.issueMessages.length" class="issue-list">
        <li v-for="message in previewSummary.issueMessages" :key="message">{{ message }}</li>
      </ul>
      <div v-if="previewResult?.differences.length" class="diff-list">
        <span v-for="diff in previewResult.differences" :key="`${diff.targetType}-${diff.changeType}-${diff.targetId}`">
          {{ diff.targetType === 'banner' ? '轮播' : '公告' }} / {{ diff.changeType }} / {{ diff.label }}
        </span>
      </div>
      <label class="field">
        <span>发布/回滚原因</span>
        <el-input v-model="operationReason" placeholder="例如：五一首页活动发布" />
      </label>
      <div class="rollback-row">
        <el-input v-model="rollbackSnapshotId" placeholder="输入最近发布 snapshotId 执行回滚" />
        <el-button :disabled="!canPublishContent" :loading="rollingBack" @click="handleRollback">回滚版本</el-button>
      </div>
    </section>

    <section class="card">
      <div class="card__header">
        <div>
          <h3>轮播图</h3>
          <p>编辑标题、图片地址和跳转链接。</p>
        </div>
        <div class="card__actions">
          <el-button @click="appendBanner">新增轮播</el-button>
          <el-button type="primary" :loading="savingBanners" @click="handleSaveBanners">保存轮播</el-button>
        </div>
      </div>

      <div v-if="banners.length" class="list">
        <article v-for="(row, index) in bannerRows" :key="row.display.rowKey" class="item">
          <div class="item__header">
            <strong>{{ row.display.title }}</strong>
            <el-button link type="danger" @click="removeBanner(index)">删除</el-button>
          </div>
          <el-input v-model="row.item.title" placeholder="标题（可选）" />
          <el-input v-model="row.item.image" placeholder="图片地址（必填）" />
          <el-input v-model="row.item.link" placeholder="跳转链接（可选）" />
        </article>
      </div>
      <el-empty v-else description="暂无轮播内容，点击“新增轮播”开始配置" />
    </section>

    <section class="card">
      <div class="card__header">
        <div>
          <h3>公告</h3>
          <p>编辑公告文案和跳转链接。</p>
        </div>
        <div class="card__actions">
          <el-button @click="appendNotice">新增公告</el-button>
          <el-button type="primary" :loading="savingNotices" @click="handleSaveNotices">保存公告</el-button>
        </div>
      </div>

      <div v-if="notices.length" class="list">
        <article v-for="(row, index) in noticeRows" :key="row.display.rowKey" class="item">
          <div class="item__header">
            <strong>{{ row.display.title }}</strong>
            <el-button link type="danger" @click="removeNotice(index)">删除</el-button>
          </div>
          <el-input
            v-model="row.item.content"
            type="textarea"
            :rows="3"
            placeholder="公告文案（必填）"
          />
          <el-input v-model="row.item.link" placeholder="跳转链接（可选）" />
        </article>
      </div>
      <el-empty v-else description="暂无公告内容，点击“新增公告”开始配置" />
    </section>
  </div>
</template>

<script setup lang="ts">
import {
  ElAlert,
  ElButton,
  ElEmpty,
  ElInput,
  ElMessage,
  ElTag
} from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import {
  fetchBanners,
  fetchNotices,
  previewAdminHomeContent,
  publishAdminHomeContent,
  rollbackAdminHomeContent,
  saveBanners,
  saveNotices
} from '@/api/content'
import type { AdminHomeContentPreviewPayload, ContentBannerItem, ContentNoticeItem } from '@/api/types'
import {
  buildBannerSavePlan,
  buildHomeContentPreviewPlan,
  buildHomeContentPublishPlan,
  buildHomeContentRollbackPlan,
  buildNoticeSavePlan,
  createBannerEditorDisplay,
  createEditableBanner,
  createEditableNotice,
  createNoticeEditorDisplay,
  evaluateHomeContentLoad,
  normalizeHomeContentPayload,
  summarizeHomeContentPreview
} from '../home-content-page-logic'
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()
const loading = ref(false)
const savingBanners = ref(false)
const savingNotices = ref(false)
const previewing = ref(false)
const publishing = ref(false)
const rollingBack = ref(false)
const errorMessage = ref('')
const banners = ref<ContentBannerItem[]>([])
const notices = ref<ContentNoticeItem[]>([])
const previewResult = ref<AdminHomeContentPreviewPayload | null>(null)
const operationReason = ref('')
const rollbackSnapshotId = ref('')
const bannerRows = computed(() =>
  banners.value.map((item, index) => ({
    item,
    display: createBannerEditorDisplay(item, index)
  }))
)
const canPublishContent = computed(() => authStore.profile?.roles?.some((role) => ['pc_admin', 'content_admin'].includes(role.code)) ?? false)
const previewSummary = computed(() => previewResult.value ? summarizeHomeContentPreview(previewResult.value) : null)
const noticeRows = computed(() =>
  notices.value.map((item, index) => ({
    item,
    display: createNoticeEditorDisplay(item, index)
  }))
)

async function loadContent() {
  const loadPlan = evaluateHomeContentLoad({
    loading: loading.value
  })

  if (loadPlan.status === 'busy') {
    return 'busy'
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const [bannerItems, noticeItems] = await Promise.all([
      fetchBanners(),
      fetchNotices()
    ])
    const contentState = normalizeHomeContentPayload({
      banners: bannerItems,
      notices: noticeItems
    })

    banners.value = contentState.banners
    notices.value = contentState.notices
    return 'loaded'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '首页内容加载失败'
    return 'error'
  } finally {
    loading.value = false
  }
}

function appendBanner() {
  banners.value.push(createEditableBanner())
}

function removeBanner(index: number) {
  banners.value.splice(index, 1)
}

function appendNotice() {
  notices.value.push(createEditableNotice())
}

function removeNotice(index: number) {
  notices.value.splice(index, 1)
}

async function handlePreview() {
  const plan = buildHomeContentPreviewPlan({
    previewing: previewing.value,
    canPublish: canPublishContent.value,
    banners: banners.value,
    notices: notices.value
  })

  if (plan.status !== 'ready') {
    if ('message' in plan) errorMessage.value = plan.message
    return plan.status
  }

  previewing.value = true
  errorMessage.value = ''
  try {
    previewResult.value = await previewAdminHomeContent(plan.payload)
    return 'previewed'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '内容预览失败'
    return 'error'
  } finally {
    previewing.value = false
  }
}

async function handlePublish() {
  const plan = buildHomeContentPublishPlan({
    publishing: publishing.value,
    canPublish: canPublishContent.value,
    banners: banners.value,
    notices: notices.value,
    reason: operationReason.value
  })

  if (plan.status !== 'ready') {
    if ('message' in plan) errorMessage.value = plan.message
    return plan.status
  }

  publishing.value = true
  errorMessage.value = ''
  try {
    const published = await publishAdminHomeContent(plan.payload)
    banners.value = published.banners
    notices.value = published.notices
    rollbackSnapshotId.value = published.snapshotId
    previewResult.value = await previewAdminHomeContent({ banners: published.banners, notices: published.notices })
    ElMessage.success('首页内容已发布')
    return 'published'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '首页内容发布失败'
    return 'error'
  } finally {
    publishing.value = false
  }
}

async function handleRollback() {
  const plan = buildHomeContentRollbackPlan({
    rollingBack: rollingBack.value,
    canPublish: canPublishContent.value,
    snapshotId: rollbackSnapshotId.value,
    reason: operationReason.value
  })

  if (plan.status !== 'ready') {
    if ('message' in plan) errorMessage.value = plan.message
    return plan.status
  }

  rollingBack.value = true
  errorMessage.value = ''
  try {
    const rolledBack = await rollbackAdminHomeContent(plan.payload)
    banners.value = rolledBack.banners
    notices.value = rolledBack.notices
    previewResult.value = await previewAdminHomeContent({ banners: rolledBack.banners, notices: rolledBack.notices })
    ElMessage.success('首页内容已回滚')
    return 'rolled_back'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '首页内容回滚失败'
    return 'error'
  } finally {
    rollingBack.value = false
  }
}
async function handleSaveBanners() {
  const savePlan = buildBannerSavePlan({
    saving: savingBanners.value,
    banners: banners.value
  })

  if (savePlan.status === 'busy') {
    return 'busy'
  }

  if (savePlan.status === 'invalid') {
    errorMessage.value = savePlan.message
    return 'invalid'
  }

  savingBanners.value = true
  errorMessage.value = ''

  try {
    const saved = await saveBanners(savePlan.payload)
    banners.value = normalizeHomeContentPayload({
      banners: saved,
      notices: notices.value
    }).banners
    ElMessage.success('轮播已保存')
    return 'saved'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '轮播保存失败'
    return 'error'
  } finally {
    savingBanners.value = false
  }
}

async function handleSaveNotices() {
  const savePlan = buildNoticeSavePlan({
    saving: savingNotices.value,
    notices: notices.value
  })

  if (savePlan.status === 'busy') {
    return 'busy'
  }

  if (savePlan.status === 'invalid') {
    errorMessage.value = savePlan.message
    return 'invalid'
  }

  savingNotices.value = true
  errorMessage.value = ''

  try {
    const saved = await saveNotices(savePlan.payload)
    notices.value = normalizeHomeContentPayload({
      banners: banners.value,
      notices: saved
    }).notices
    ElMessage.success('公告已保存')
    return 'saved'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '公告保存失败'
    return 'error'
  } finally {
    savingNotices.value = false
  }
}

onMounted(() => {
  void loadContent()
})
</script>

<style scoped>
.page {
  display: grid;
  gap: 20px;
}

.page__hero,
.card,
.item {
  border: 1px solid var(--dd-line);
  border-radius: 24px;
  background: var(--dd-card);
}

.page__hero,
.card__header,
.item__header {
  display: flex;
  justify-content: space-between;
  gap: 16px;
}

.page__hero,
.card {
  padding: 24px;
}

.page__hero {
  align-items: end;
}

.page__actions,
.card__actions,
.rollback-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.page__actions,
.card__actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.eyebrow,
.hero-copy,
.card__header h3,
.card__header p {
  margin: 0;
}

.eyebrow {
  margin-bottom: 8px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  font-size: 12px;
  color: rgba(22, 33, 47, 0.56);
}

.hero-copy,
.card__header p,
.impact-copy {
  margin-top: 10px;
  color: rgba(22, 33, 47, 0.72);
  line-height: 1.6;
}

.field {
  display: grid;
  gap: 8px;
  margin-top: 14px;
}

.field span {
  color: rgba(22, 33, 47, 0.66);
  font-size: 13px;
}

.diff-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 12px 0;
}

.diff-list span,
.issue-list li {
  border-radius: 999px;
  background: #f5f7fb;
  padding: 6px 10px;
  color: rgba(22, 33, 47, 0.74);
  font-size: 12px;
}

.issue-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 12px 0;
  padding: 0;
  list-style: none;
}

.rollback-row {
  margin-top: 12px;
}

.list {
  display: grid;
  gap: 16px;
  margin-top: 20px;
}

.item {
  display: grid;
  gap: 12px;
  padding: 18px;
}

.item__header {
  align-items: center;
}

@media (max-width: 960px) {
  .page__hero,
  .card__header {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>

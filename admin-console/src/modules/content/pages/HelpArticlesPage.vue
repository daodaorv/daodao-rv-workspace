<template>
  <div class="page">
    <section class="page__hero">
      <div>
        <p class="eyebrow">帮助中心</p>
        <h2>帮助文章管理</h2>
        <p class="hero-copy">维护小程序帮助中心、协议政策与热门问题，发布状态会实时影响用户侧可见内容。</p>
      </div>
      <div class="page__actions">
        <el-button type="primary" :disabled="categories.length === 0" @click="openNewArticle">新增文章</el-button>
        <el-button type="primary" plain :loading="loading" @click="loadAll">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <section class="card">
      <div class="filter-grid">
        <label class="field">
          <span>分类</span>
          <el-select v-model="filters.categoryId" placeholder="全部分类">
            <el-option label="全部分类" value="all" />
            <el-option
              v-for="category in categories"
              :key="category.id"
              :label="category.name"
              :value="category.id"
            />
          </el-select>
        </label>
        <label class="field">
          <span>状态</span>
          <el-select v-model="filters.status" placeholder="全部状态">
            <el-option label="全部状态" value="all" />
            <el-option label="已发布" value="published" />
            <el-option label="已隐藏" value="hidden" />
          </el-select>
        </label>
        <label class="field">
          <span>关键字</span>
          <el-input v-model="filters.keyword" placeholder="标题、摘要或正文" clearable @keyup.enter="handleFilterSubmit" />
        </label>
        <div class="filter-actions">
          <el-button type="primary" plain :loading="loading" @click="handleFilterSubmit">查询</el-button>
        </div>
      </div>
    </section>

    <section class="workspace">
      <div class="card">
        <div class="card__header">
          <div>
            <h3>文章列表</h3>
            <p>共 {{ pagination.total }} 篇，按状态、排序和更新时间展示。</p>
          </div>
        </div>

        <div v-if="articles.length" class="article-list">
          <article v-for="article in articles" :key="article.id" class="article-item">
            <div class="article-item__main">
              <div class="article-item__title">
                <strong>{{ article.title || '--' }}</strong>
                <el-tag size="small" :type="article.status === 'published' ? 'success' : 'info'">
                  {{ article.status === 'published' ? '已发布' : '已隐藏' }}
                </el-tag>
                <el-tag v-if="article.isHot" class="hot-tag" size="small">热门</el-tag>
              </div>
              <p>{{ article.summary || '--' }}</p>
              <small>{{ article.categoryName || '--' }} · 浏览 {{ article.views }} · 有帮助 {{ article.helpful }}</small>
            </div>
            <el-button type="primary" link :loading="savingArticleId === article.id" @click="openArticle(article)">编辑</el-button>
          </article>
        </div>
        <el-empty v-else description="暂无帮助文章" :image-size="80" />

        <el-pagination
          v-if="pagination.total > 0"
          v-model:current-page="pagination.current"
          v-model:page-size="pagination.pageSize"
          class="pager"
          layout="total, sizes, prev, pager, next"
          :page-sizes="[10, 20, 50]"
          :total="pagination.total"
          @current-change="loadArticles"
          @size-change="handlePageSizeChange"
        />
      </div>

      <aside class="card">
        <div class="card__header">
          <div>
            <h3>分类维护</h3>
            <p>分类隐藏后，小程序侧不会展示该分类及其文章。</p>
          </div>
        </div>

        <div v-if="categories.length" class="category-list">
          <button
            v-for="category in categories"
            :key="category.id"
            class="category-item"
            type="button"
            @click="openCategory(category)"
          >
            <span>
              <strong>{{ category.name || '--' }}</strong>
              <small>{{ category.icon || '--' }} · {{ category.articleCount }} 篇 · 排序 {{ category.sort }}</small>
            </span>
            <el-tag size="small" :type="category.active ? 'success' : 'info'">
              {{ category.active ? '启用' : '停用' }}
            </el-tag>
          </button>
        </div>
        <el-empty v-else description="暂无分类" :image-size="70" />
      </aside>
    </section>

    <FullPagePanel
      v-model="articleDrawerVisible"
      class="help-article-panel"
      :title="selectedArticle ? '编辑帮助文章' : '新增帮助文章'"
    >
      <div class="drawer-form card">
        <label class="field">
          <span>分类</span>
          <el-select v-model="articleDraft.categoryId">
            <el-option
              v-for="category in categories"
              :key="category.id"
              :label="category.name"
              :value="category.id"
            />
          </el-select>
        </label>
        <label class="field">
          <span>标题</span>
          <el-input v-model="articleDraft.title" />
        </label>
        <label class="field">
          <span>摘要</span>
          <el-input v-model="articleDraft.summary" type="textarea" :rows="2" />
        </label>
        <div class="field">
          <span>正文</span>
          <RichContentEditor
            v-model="articleDraft.draftText"
            :folder-name="articleDraft.title" folder-domain="help" :owner-id="selectedArticle?.id"
            :visible="articleDrawerVisible"
            :draft-key="selectedArticle?.id"

            :upload="uploadHelpAsset"
            @uploading="editorUploading = $event"
          />
        </div>
        <div class="article-options">
          <label class="field">
            <span>排序</span>
            <el-input-number v-model="articleDraft.sort" :min="0" />
          </label>
          <div class="field">
            <span>热门</span>
            <el-switch v-model="articleDraft.isHot" aria-label="热门" />
          </div>
        </div>
        <label class="field">
          <span>发布状态</span>
          <el-select v-model="articleDraft.status">
            <el-option label="已发布" value="published" />
            <el-option label="已隐藏" value="hidden" />
          </el-select>
        </label>
        <div class="drawer-actions">
          <el-button type="primary" plain @click="articleDrawerVisible = false">取消</el-button>
          <el-button type="primary" :loading="Boolean(savingArticleId)" :disabled="editorUploading" @click="handleSaveArticle">
            保存文章
          </el-button>
        </div>
      </div>
    </FullPagePanel>

    <el-drawer v-model="categoryDrawerVisible" title="编辑帮助分类" size="420px">
      <div v-if="selectedCategory" class="drawer-form">
        <label class="field">
          <span>分类名称</span>
          <el-input v-model="categoryDraft.name" />
        </label>
        <label class="field">
          <span>图标标识</span>
          <el-input v-model="categoryDraft.icon" />
        </label>
        <label class="field">
          <span>排序</span>
          <el-input-number v-model="categoryDraft.sort" :min="0" />
        </label>
        <label class="switch-row">
          <span>启用分类</span>
          <el-switch v-model="categoryDraft.active" />
        </label>
        <div class="drawer-actions">
          <el-button type="primary" plain @click="categoryDrawerVisible = false">取消</el-button>
          <el-button type="primary" :loading="savingCategoryId === selectedCategory.id" @click="handleSaveCategory">
            保存分类
          </el-button>
        </div>
      </div>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import RichContentEditor from '@/shared/components/RichContentEditor.vue'
import FullPagePanel from '@/shared/components/FullPagePanel.vue'
import {
  ElAlert,
  ElButton,
  ElDrawer,
  ElEmpty,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElPagination,
  ElSelect,
  ElSwitch,
  ElTag
} from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { useVehicleDraftMediaUpload } from '@/modules/vehicles/composables/use-rich-text-editor'
import {
  createAdminHelpArticle,
  fetchAdminHelpArticleDetail,
  fetchAdminHelpArticles,
  fetchAdminHelpCategories,
  updateAdminHelpArticle,
  updateAdminHelpCategory
} from '@/api/help'
import type { AdminHelpArticleRecord, AdminHelpCategoryRecord } from '@/api/types/help'
import {
  buildHelpArticleUpdatePlan,
  buildHelpCategoryUpdatePlan,
  createEditableHelpArticleDraft,
  createEditableHelpCategoryDraft,
  evaluateHelpArticlesLoad,
  normalizeHelpArticleListPayload,
  normalizeHelpCategoryListPayload,
  type EditableHelpArticleDraft,
  type EditableHelpCategoryDraft
} from '../help-articles-page-logic'

const fallbackPagination = {
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
}

const loading = ref(false)
const errorMessage = ref('')

function uploadHelpAsset(file: File, kind: 'image' | 'video') {
  return articleUploads.upload(file, kind)
}
const savingArticleId = ref('')
const savingCategoryId = ref('')
const filters = ref({
  categoryId: 'all',
  status: 'all',
  keyword: ''
})
const pagination = ref({ ...fallbackPagination })
const categories = ref<AdminHelpCategoryRecord[]>([])
const articles = ref<AdminHelpArticleRecord[]>([])
const selectedArticle = ref<AdminHelpArticleRecord | null>(null)
const selectedCategory = ref<AdminHelpCategoryRecord | null>(null)
const editorUploading = ref(false)
const articleDrawerVisible = ref(false)
const articleUploads = useVehicleDraftMediaUpload({ domain: 'help', visible: articleDrawerVisible, draftKey: computed(() => selectedArticle.value?.id) })
const categoryDrawerVisible = ref(false)
const articleDraft = ref<EditableHelpArticleDraft>(createEditableHelpArticleDraft(null))
const categoryDraft = ref<EditableHelpCategoryDraft>(createEditableHelpCategoryDraft(null))

async function loadCategories() {
  const payload = await fetchAdminHelpCategories()
  categories.value = normalizeHelpCategoryListPayload(payload).categories
}

async function loadArticles() {
  const loadPlan = evaluateHelpArticlesLoad({ loading: loading.value })
  if (loadPlan.status === 'busy') {
    return 'busy'
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const payload = await fetchAdminHelpArticles({
      categoryId: filters.value.categoryId,
      status: filters.value.status,
      keyword: filters.value.keyword,
      page: pagination.value.current,
      pageSize: pagination.value.pageSize
    })
    const normalized = normalizeHelpArticleListPayload(payload, fallbackPagination)
    articles.value = normalized.articles
    pagination.value = normalized.pagination
    return 'loaded'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '帮助文章加载失败'
    return 'error'
  } finally {
    loading.value = false
  }
}

async function loadAll() {
  try {
    await loadCategories()
    await loadArticles()
    return 'loaded'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '帮助中心加载失败'
    return 'error'
  }
}

function handleFilterSubmit() {
  pagination.value.current = 1
  void loadArticles()
}

function handlePageSizeChange() {
  pagination.value.current = 1
  void loadArticles()
}

function openNewArticle() {
  const categoryId = categories.value[0]?.id ?? ''
  selectedArticle.value = null
  articleDraft.value = createEditableHelpArticleDraft({ categoryId, status: 'hidden' })
  articleDrawerVisible.value = true
}

async function openArticle(article: AdminHelpArticleRecord) {
  savingArticleId.value = article.id
  errorMessage.value = ''

  try {
    const detail = await fetchAdminHelpArticleDetail(article.id)
    selectedArticle.value = detail
    articleDraft.value = createEditableHelpArticleDraft(detail)
    articleDrawerVisible.value = true
    return 'opened'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '文章详情加载失败'
    return 'error'
  } finally {
    savingArticleId.value = ''
  }
}

async function handleSaveArticle() {
  const savePlan = buildHelpArticleUpdatePlan({
    activeArticleId: savingArticleId.value,
    allowCreate: !selectedArticle.value,
    articleId: selectedArticle.value?.id,
    ...articleDraft.value
  })

  if (savePlan.status === 'busy') {
    return 'busy'
  }

  if (savePlan.status === 'invalid') {
    errorMessage.value = savePlan.message
    return 'invalid'
  }

  savingArticleId.value = savePlan.articleId
  errorMessage.value = ''

  try {
    const updated = savePlan.articleId
      ? await updateAdminHelpArticle(savePlan.articleId, savePlan.payload)
      : await createAdminHelpArticle({ categoryId: articleDraft.value.categoryId, title: articleDraft.value.title, summary: articleDraft.value.summary, richContent: savePlan.payload.richContent, isHot: articleDraft.value.isHot, status: articleDraft.value.status, sort: articleDraft.value.sort })
    selectedArticle.value = updated
    articleDraft.value = createEditableHelpArticleDraft(updated)
    articleDrawerVisible.value = false
    await loadArticles()
    await loadCategories()
    ElMessage.success('帮助文章已保存')
    return 'saved'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '帮助文章保存失败'
    return 'error'
  } finally {
    savingArticleId.value = ''
  }
}

function openCategory(category: AdminHelpCategoryRecord) {
  selectedCategory.value = category
  categoryDraft.value = createEditableHelpCategoryDraft(category)
  categoryDrawerVisible.value = true
}

async function handleSaveCategory() {
  const savePlan = buildHelpCategoryUpdatePlan({
    activeCategoryId: savingCategoryId.value,
    categoryId: selectedCategory.value?.id,
    ...categoryDraft.value
  })

  if (savePlan.status === 'busy') {
    return 'busy'
  }

  if (savePlan.status === 'invalid') {
    errorMessage.value = savePlan.message
    return 'invalid'
  }

  savingCategoryId.value = savePlan.categoryId
  errorMessage.value = ''

  try {
    const updated = await updateAdminHelpCategory(savePlan.categoryId, savePlan.payload)
    selectedCategory.value = updated
    categoryDraft.value = createEditableHelpCategoryDraft(updated)
    categoryDrawerVisible.value = false
    await loadCategories()
    await loadArticles()
    ElMessage.success('帮助分类已保存')
    return 'saved'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '帮助分类保存失败'
    return 'error'
  } finally {
    savingCategoryId.value = ''
  }
}

onMounted(() => {
  void loadAll()
})
</script>

<style scoped>
.page {
  display: grid;
  gap: 20px;
}

.page__hero,
.card,
.article-item {
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-card);
}

.page__hero,
.card__header,
.article-item,
.switch-row {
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

.page__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}

.page__actions :deep(.el-button + .el-button),
.drawer-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.eyebrow,
.page__hero h2,
.hero-copy,
.card__header h3,
.card__header p,
.article-item p {
  margin: 0;
}

.eyebrow {
  margin-bottom: 8px;
  font-size: 12px;
  color: var(--dd-nav);
}

.page__hero h2 {
  font-size: var(--dd-pc-title);
}

.card__header h3 {
  font-size: var(--dd-pc-section);
}

.hero-copy,
.card__header p,
.article-item p,
.article-item small,
.category-item small {
  margin-top: 10px;
  color: var(--dd-text-secondary);
  line-height: 1.6;
}

.filter-grid {
  display: grid;
  grid-template-columns: minmax(140px, 220px) minmax(120px, 180px) minmax(160px, 1fr) auto;
  align-items: end;
  gap: 16px;
}

.filter-actions {
  display: flex;
  justify-content: flex-end;
}

.field,
.drawer-form,
.article-list,
.category-list {
  display: grid;
  gap: 12px;
}

.field {
  min-width: 0;
}

.field > span {
  font-size: 13px;
  color: var(--dd-text-secondary);
}

.workspace {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  gap: 20px;
}

.article-list,
.category-list {
  margin-top: 20px;
}

.article-item {
  align-items: center;
  padding: 18px;
}

.article-item__main {
  min-width: 0;
}

.article-item__title {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.article-item__title strong {
  overflow-wrap: anywhere;
}

.hot-tag {
  --el-tag-bg-color: var(--dd-orange-100);
  --el-tag-border-color: var(--dd-orange-100);
  --el-tag-text-color: var(--dd-ink);
}

.category-item {
  display: flex;
  justify-content: space-between;
  align-items: start;
  gap: 12px;
  width: 100%;
  padding: 14px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-card);
  color: var(--dd-ink);
  text-align: left;
  cursor: pointer;
}

.category-item:hover,
.category-item:focus-visible {
  border-color: var(--dd-accent);
  background: var(--dd-accent-soft);
}

.category-item > span:first-child {
  display: grid;
  gap: 4px;
}

.category-item small {
  margin-top: 0;
  overflow-wrap: anywhere;
}

.pager {
  margin-top: 20px;
  flex-wrap: wrap;
}

.drawer-form {
  align-content: start;
}

:global(.help-article-panel.full-page-panel.el-dialog) {
  background: var(--dd-bg);
}

.article-options {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 24px;
}

.editor-hint {
  color: var(--dd-text-secondary);
}

.drawer-form :deep(.rich-editor__toolbar) {
  background: var(--dd-bg);
  border-color: var(--dd-line);
}

.drawer-form :deep(.rich-editor__content) {
  border-color: var(--dd-line);
}

.drawer-form :deep(.rich-editor__content:focus) {
  border-color: var(--dd-orange-600);
}

.switch-row {
  align-items: center;
  padding: 14px 0;
}

.drawer-actions {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  margin-top: 12px;
}

@media (max-width: 1180px) {
  .workspace {
    grid-template-columns: 1fr;
  }

  .filter-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .page__hero,
  .card__header {
    flex-direction: column;
    align-items: stretch;
  }
}

@media (max-width: 720px) {
  .filter-grid {
    grid-template-columns: 1fr;
  }
}
</style>

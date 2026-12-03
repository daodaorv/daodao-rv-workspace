<template>
  <div class="page">
    <section class="page__hero">
      <div>
        <p class="eyebrow">租车须知</p>
        <h2>租车须知配置</h2>
        <p class="hero-copy">首期版本：维护小程序订单确认页使用的租车须知文档，直接对接后端真实规则接口。</p>
      </div>
      <div class="page__actions">
        <el-button :loading="loading" @click="loadRules">刷新</el-button>
        <el-button type="primary" :loading="saving" @click="handleSave">保存须知</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <section class="card">
      <div class="card__header">
        <div>
          <h3>文档范围</h3>
          <p>按产品类型维护规则文档，小程序订单确认页会直接读取这里的最新配置。</p>
        </div>
        <el-radio-group v-model="productType" @change="handleProductTypeChange">
          <el-radio-button label="vehicle">常规租车</el-radio-button>
          <el-radio-button label="special-offer">特惠套餐</el-radio-button>
        </el-radio-group>
      </div>

      <div class="meta-grid">
        <label class="field">
          <span>版本号</span>
          <el-input v-model="version" placeholder="例如 2026.04.17" />
        </label>
      </div>
    </section>

    <section class="card">
      <div class="card__header">
        <div><h3>须知文章</h3><p>统一使用内容编辑模板，支持文字排版、图片和视频。</p></div>
        <el-button type="primary" plain @click="appendSection">新增须知</el-button>
      </div>
      <div v-if="sections.length" class="article-list">
        <article v-for="(row, index) in sectionRows" :key="row.display.rowKey" class="article-row">
          <div><strong>{{ row.display.title }}</strong><p>{{ richContentToPlainText(htmlToRichContentDocument(row.item.draftText || '')) || row.item.summary || '暂无正文' }}</p></div>
          <div class="row-actions"><el-button link type="primary" @click="editSection(index)">编辑</el-button><el-button link type="danger" @click="removeSection(index)">删除</el-button></div>
        </article>
      </div>
      <el-empty v-else description="暂无须知，点击“新增须知”开始录入" />
    </section>

    <FullPagePanel class="rental-rules-editor" :model-value="editorVisible" :title="editingIndex === null ? '新增租车须知' : '编辑租车须知'" @update:model-value="closeEditor">
      <div v-if="editorSection" class="drawer-form">
        <label class="field"><span>标题</span><el-input v-model="editorSection.title" maxlength="60" show-word-limit placeholder="例如：取还车流程" /></label>
        <label class="field"><span>正文</span><RichContentEditor :model-value="editorSection.draftText || ''" :visible="editorVisible" :draft-key="editorSection.id" :upload="uploadRentalAsset" @update:model-value="editorSection.draftText = $event" @uploading="editorUploading = $event" /></label>
        <div class="drawer-actions"><el-button @click="closeEditor">取消</el-button><el-button type="primary" :disabled="editorUploading" @click="commitEditor">完成</el-button></div>
      </div>
    </FullPagePanel>
  </div>
</template>

<script setup lang="ts">
import RichContentEditor from '@/shared/components/RichContentEditor.vue'
import FullPagePanel from '@/shared/components/FullPagePanel.vue'
import { htmlToRichContentDocument, richContentToPlainText } from '@/shared/rich-content'
import {
  ElAlert,
  ElButton,
  ElEmpty,
  ElInput,
  ElMessage,
  ElRadioButton,
  ElRadioGroup
} from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { fetchRentalRules, saveRentalRules, uploadRentalRuleAsset } from '@/api/content'
import type { RentalRuleProductType, RentalRuleSection } from '@/api/types/rental-rules'
import {
  buildRentalRulesSavePlan,
  createEditableRentalRuleSection,
  createRentalRuleSectionDisplay,
  evaluateRentalRulesLoad,
  normalizeRentalRuleDocumentState
} from '../rental-rules-page-logic'

const loading = ref(false)

async function uploadRentalAsset(file: File, kind: 'image' | 'video') {
  const section = editorSection.value
  if (!section?.id) throw new Error('请先填写并保存当前须知区块，再上传正文媒体')
  return uploadRentalRuleAsset(productType.value, section.id, file, kind)
}
const saving = ref(false)
const errorMessage = ref('')
const productType = ref<RentalRuleProductType>('vehicle')
const version = ref('')
const sections = ref<RentalRuleSection[]>([])
const sectionRows = computed(() =>
  sections.value.map((item, index) => ({
    item,
    display: createRentalRuleSectionDisplay(item, index)
  }))
)
const editorUploading = ref(false)
const editorVisible = ref(false)
const editingIndex = ref<number | null>(null)
const editorSection = ref<RentalRuleSection | null>(null)

function hydrateDocument(document: Parameters<typeof normalizeRentalRuleDocumentState>[0]) {
  const state = normalizeRentalRuleDocumentState(document)
  version.value = state.version
  sections.value = state.sections
}

async function loadRules() {
  const loadPlan = evaluateRentalRulesLoad({
    loading: loading.value
  })

  if (loadPlan.status === 'busy') {
    return 'busy'
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const document = await fetchRentalRules(productType.value)
    hydrateDocument(document)
    return 'loaded'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '租车须知加载失败'
    return 'error'
  } finally {
    loading.value = false
  }
}

function handleProductTypeChange() {
  void loadRules()
}

function appendSection() {
  editingIndex.value = null
  editorUploading.value = false
  editorSection.value = { ...createEditableRentalRuleSection(), id: `section-${Date.now()}` }
  editorVisible.value = true
}

function editSection(index: number) {
  editingIndex.value = index
  editorUploading.value = false
  editorSection.value = { ...sections.value[index] }
  editorVisible.value = true
}

function closeEditor() {
  editorVisible.value = false
}

function commitEditor() {
  const section = editorSection.value
  if (section && (section.title.trim() || section.draftText?.trim())) {
    if (editingIndex.value === null) sections.value.push(section)
    else sections.value.splice(editingIndex.value, 1, section)
  }
  closeEditor()
}
function removeSection(index: number) {
  sections.value.splice(index, 1)
}


async function handleSave() {
  const savePlan = buildRentalRulesSavePlan({
    saving: saving.value,
    productType: productType.value,
    version: version.value,
    sections: sections.value
  })

  if (savePlan.status === 'busy') {
    return 'busy'
  }

  if (savePlan.status === 'invalid') {
    errorMessage.value = savePlan.message
    return 'invalid'
  }

  saving.value = true
  errorMessage.value = ''

  try {
    const saved = await saveRentalRules(savePlan.payload)
    hydrateDocument(saved)
    ElMessage.success('租车须知已保存')
    return 'saved'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '租车须知保存失败'
    return 'error'
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  void loadRules()
})
</script>

<style scoped>
.page {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  overflow-wrap: anywhere;
  color: var(--dd-ink);
  background: var(--dd-bg);
}

.page__hero,
.card,
.drawer-form {
  padding: clamp(12px, 3vw, 24px);
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}

.page__hero,
.card__header,
.article-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
}

.page__hero h2,
.card__header h3 {
  margin: 0;
  line-height: var(--dd-leading-title);
}

.page__hero h2 { font-size: var(--dd-pc-title); }
.card__header h3 { font-size: var(--dd-pc-section); }

.eyebrow {
  margin: 0 0 4px;
  color: var(--dd-nav);
  font-size: var(--dd-pc-support);
}

.hero-copy,
.card__header p,
.article-row p {
  margin: 4px 0 0;
  color: var(--dd-text-secondary);
}

.page__actions,
.row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.page__actions :deep(.el-button + .el-button),
.row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.meta-grid,
.article-list {
  margin-top: 16px;
}

.article-row {
  padding: 12px 0;
  border-top: 1px solid var(--dd-line);
}

.field,
.drawer-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
}

.meta-grid { max-width: 320px; }
.drawer-form { gap: 16px; }

.card__header :deep(.el-radio-button) {
  --el-radio-button-checked-bg-color: var(--dd-teal-100);
  --el-radio-button-checked-text-color: var(--dd-nav);
  --el-radio-button-checked-border-color: var(--dd-nav);
}

:global(.full-page-panel.el-dialog.rental-rules-editor) {
  background: var(--dd-bg);
}

:global(.rental-rules-editor .el-dialog__header),
.rental-rules-editor .drawer-actions {
  border-color: var(--dd-line);
  background: var(--dd-surface);
}
</style>

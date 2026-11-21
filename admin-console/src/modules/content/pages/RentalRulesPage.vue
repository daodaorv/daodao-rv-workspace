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
        <el-button type="primary" @click="appendSection">新增须知</el-button>
      </div>
      <div v-if="sections.length" class="article-list">
        <article v-for="(row, index) in sectionRows" :key="row.display.rowKey" class="article-row">
          <div><strong>{{ row.display.title }}</strong><p>{{ richContentToPlainText(htmlToRichContentDocument(row.item.draftText || '')) || row.item.summary || '暂无正文' }}</p></div>
          <div class="row-actions"><el-button @click="editSection(index)">编辑</el-button><el-button link type="danger" @click="removeSection(index)">删除</el-button></div>
        </article>
      </div>
      <el-empty v-else description="暂无须知，点击“新增须知”开始录入" />
    </section>

    <FullPagePanel :model-value="editorVisible" :title="editingIndex === null ? '新增租车须知' : '编辑租车须知'" @update:model-value="closeEditor">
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
.hidden-file-input{display:none}.image-list{display:flex;gap:12px;flex-wrap:wrap;align-items:center}.image-item{display:flex;flex-direction:column;gap:4px}.image-item img{width:120px;height:80px;object-fit:cover;border-radius:8px;border:1px solid var(--dd-line)}
.page {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  overflow-wrap: anywhere;
  gap: 20px;
}

.page__hero,
.card,
.item,
.nested-card {
  border: 1px solid var(--dd-line);
  border-radius: 24px;
  background: var(--dd-card);
}

.page__hero,
.card__header,
.item__header,
.nested-card__header {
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
.card__header p {
  margin-top: 10px;
  color: rgba(22, 33, 47, 0.72);
  line-height: 1.6;
}

.meta-grid,
.list,
.nested-list {
  display: grid;
  gap: 16px;
}

.meta-grid,
.list {
  margin-top: 20px;
}

.item,
.nested-card {
  padding: 18px;
}

.item {
  display: grid;
  gap: 16px;
}

.grid-two {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.field {
  display: grid;
  gap: 8px;
}

.field span {
  font-size: 13px;
  color: rgba(22, 33, 47, 0.72);
}

.nested-card {
  display: grid;
  gap: 12px;
}

.nested-card__header {
  align-items: center;
}

.nested-item {
  display: grid;
  gap: 10px;
  padding: 14px;
  border-radius: 18px;
  background: rgba(247, 241, 231, 0.68);
}

.nested-actions {
  display: flex;
  justify-content: flex-end;
}

@media (max-width: 1100px) {
  .page__hero,
  .card__header,
  .item__header,
  .nested-card__header {
    flex-direction: column;
    align-items: stretch;
  }

  .grid-two {
    grid-template-columns: 1fr;
  }
}
</style>

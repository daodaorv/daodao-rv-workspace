<template>
  <div class="page">
    <input ref="imageUploadInput" class="hidden-file-input" type="file" accept="image/*" @change="handleImageUpload" />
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
        <div>
          <h3>规则区块</h3>
          <p>最小录入字段：区块 ID、标题、摘要、重点提示、步骤项、补充段落。</p>
        </div>
        <el-button @click="appendSection">新增区块</el-button>
      </div>

      <div v-if="sections.length" class="list">
        <article
          v-for="(row, sectionIndex) in sectionRows"
          :key="row.display.rowKey"
          class="item"
        >
          <div class="item__header">
            <strong>{{ row.display.title }}</strong>
            <el-button link type="danger" @click="removeSection(sectionIndex)">删除</el-button>
          </div>

          <div class="grid-two">
            <label class="field">
              <span>区块 ID</span>
              <el-input v-model="row.item.id" placeholder="例如 取车须知" />
            </label>
            <label class="field">
              <span>标题</span>
              <el-input v-model="row.item.title" placeholder="例如 取还车流程" />
            </label>
          </div>

          <label class="field">
            <span>摘要</span>
            <el-input v-model="row.item.summary" placeholder="可选，展示简短摘要" />
          </label>
          <div class="field"><span>图文资源</span><div class="image-list"><div v-for="(image,imageIndex) in row.item.images || []" :key="`${row.display.rowKey}-image-${imageIndex}`" class="image-item"><img :src="image" alt="租车须知配图" /><el-button link type="danger" @click="removeImage(sectionIndex,imageIndex)">移除</el-button></div><el-button size="small" @click="startImageUpload(sectionIndex)">上传图片</el-button></div></div>

          <label class="field">
            <span>重点提示</span>
            <el-input v-model="row.item.highlight" placeholder="可选，展示醒目提醒" />
          </label>

          <div class="nested-card">
            <div class="nested-card__header">
              <strong>步骤项</strong>
              <el-button size="small" @click="appendItem(sectionIndex)">新增步骤</el-button>
            </div>

            <div v-if="row.item.items?.length" class="nested-list">
              <div
                v-for="(item, itemIndex) in row.item.items"
                :key="createRentalRuleItemDisplay(item, sectionIndex, itemIndex).rowKey"
                class="nested-item"
              >
                <strong>{{ createRentalRuleItemDisplay(item, sectionIndex, itemIndex).title }}</strong>
                <div class="grid-two">
                  <label class="field">
                    <span>步骤标题</span>
                    <el-input v-model="item.title" placeholder="例如 到店核验" />
                  </label>
                  <label class="field">
                    <span>步骤说明</span>
                    <el-input v-model="item.description" placeholder="例如 携带身份证与驾驶证到店核验" />
                  </label>
                </div>
                <div class="nested-actions">
                  <el-button link type="danger" @click="removeItem(sectionIndex, itemIndex)">删除步骤</el-button>
                </div>
              </div>
            </div>
            <el-empty v-else description="暂无步骤项" :image-size="60" />
          </div>

          <div class="nested-card">
            <div class="nested-card__header">
              <strong>补充段落</strong>
              <el-button size="small" @click="appendParagraph(sectionIndex)">新增段落</el-button>
            </div>

            <div v-if="row.item.paragraphs?.length" class="nested-list">
              <div
                v-for="(_paragraph, paragraphIndex) in row.item.paragraphs"
                :key="createRentalRuleParagraphDisplay(_paragraph, sectionIndex, paragraphIndex).rowKey"
                class="nested-item"
              >
                <label class="field">
                  <span>{{ createRentalRuleParagraphDisplay(_paragraph, sectionIndex, paragraphIndex).title }}</span>
                  <el-input
                    v-model="row.item.paragraphs![paragraphIndex]"
                    type="textarea"
                    :rows="2"
                    placeholder="例如 如需延时请先联系门店。"
                  />
                </label>
                <div class="nested-actions">
                  <el-button link type="danger" @click="removeParagraph(sectionIndex, paragraphIndex)">删除段落</el-button>
                </div>
              </div>
            </div>
            <el-empty v-else description="暂无补充段落" :image-size="60" />
          </div>
        </article>
      </div>

      <el-empty v-else description="暂无规则区块，点击“新增区块”开始配置" />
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
  ElRadioButton,
  ElRadioGroup
} from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { fetchRentalRules, saveRentalRules, uploadContentAsset } from '@/api/content'
import type {
  RentalRuleProductType,
  RentalRuleSection
} from '@/api/types'
import {
  buildRentalRulesSavePlan,
  createEditableRentalRuleItem,
  createEditableRentalRuleSection,
  createRentalRuleItemDisplay,
  createRentalRuleParagraphDisplay,
  createRentalRuleSectionDisplay,
  evaluateRentalRulesLoad,
  normalizeRentalRuleDocumentState
} from '../rental-rules-page-logic'

const loading = ref(false)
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
const imageUploadInput = ref<HTMLInputElement | null>(null)
const imageUploadSectionIndex = ref<number | null>(null)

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
  sections.value.push(createEditableRentalRuleSection())
}

function removeSection(index: number) {
  sections.value.splice(index, 1)
}

function appendItem(sectionIndex: number) {
  sections.value[sectionIndex]?.items?.push(createEditableRentalRuleItem())
}

function removeItem(sectionIndex: number, itemIndex: number) {
  sections.value[sectionIndex]?.items?.splice(itemIndex, 1)
}

function appendParagraph(sectionIndex: number) {
  sections.value[sectionIndex]?.paragraphs?.push('')
}

function removeParagraph(sectionIndex: number, paragraphIndex: number) {
  sections.value[sectionIndex]?.paragraphs?.splice(paragraphIndex, 1)
}
function startImageUpload(sectionIndex: number) { imageUploadSectionIndex.value = sectionIndex; imageUploadInput.value?.click() }
function removeImage(sectionIndex: number, imageIndex: number) { sections.value[sectionIndex]?.images?.splice(imageIndex, 1) }
async function handleImageUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  const index = imageUploadSectionIndex.value
  input.value = ''
  if (!file || index === null) return
  try {
    if (file.size > 10 * 1024 * 1024) throw new Error('图片不能超过10MB')
    const asset = await uploadContentAsset(file)
    const section = sections.value[index]
    if (section) { section.images = [...(section.images || []), asset.url] }
    ElMessage.success('图片已上传，请保存须知')
  } catch (error) { errorMessage.value = error instanceof Error ? error.message : '图片上传失败' }
  imageUploadSectionIndex.value = null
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
  display: grid;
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

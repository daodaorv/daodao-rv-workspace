<template>
  <div class="page">
    <input ref="assetUploadInput" class="hidden-file-input" type="file" accept="image/*" @change="handleAssetUpload" />

    <section class="hero">
      <div>
        <p class="eyebrow">Page Decoration</p>
        <h2>小程序页面装修</h2>
        <p class="hero-copy">
          首页 Banner、公告、优惠券商城轮播、会员视觉图、社区业务入口卡、托管空状态图与推广海报底图统一在这里维护。
        </p>
      </div>
      <div class="hero-actions">
        <el-button type="primary" plain :loading="loading" @click="loadPageRegistry">刷新</el-button>
        <el-button type="primary" plain :loading="saving" @click="saveDraft">保存草稿</el-button>
        <el-button type="success" :loading="saving" @click="publishCurrentPage">发布</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />
    <el-alert
      v-if="previewErrors.length > 0"
      type="warning"
      :closable="false"
      title="当前草稿校验未通过"
      :description="previewErrors.join('；')"
    />

    <section class="summary-grid">
      <article class="summary-card">
        <span>当前页面</span>
        <strong>{{ currentDefinition.title }}</strong>
        <small>{{ currentDefinition.key }}</small>
      </article>
      <article class="summary-card">
        <span>发布状态</span>
        <strong>{{ statusText }}</strong>
        <small>版本 {{ pageState.publishedVersionNo || '未发布' }}</small>
      </article>
      <article class="summary-card">
        <span>区块数量</span>
        <strong>{{ blocks.length }}</strong>
        <small>启用 {{ enabledBlockCount }}</small>
      </article>
      <article class="summary-card">
        <span>历史版本</span>
        <strong>{{ versions.length }}</strong>
        <small>{{ currentDefinition.description }}</small>
      </article>
    </section>

    <section class="panel">
      <div class="panel-header">
        <div>
          <p class="eyebrow">Registry</p>
          <h3>页面列表</h3>
        </div>
      </div>
      <div class="page-card-grid">
        <button
          v-for="item in pageCards"
          :key="item.key"
          type="button"
          class="page-card"
          :class="{ 'page-card--active': item.key === currentPageKey }"
          @click="selectPage(item.key)"
        >
          <div class="page-card__top">
            <strong>{{ item.title }}</strong>
            <el-tag size="small" :type="resolveStatusTagType(item.status)">{{ resolveStatusLabel(item.status) }}</el-tag>
          </div>
          <p>{{ item.description }}</p>
          <small>{{ item.key }}</small>
        </button>
      </div>
    </section>

    <section class="panel">
      <div class="panel-header">
        <div>
          <p class="eyebrow">Meta</p>
          <h3>页面基础信息</h3>
        </div>
        <div class="panel-actions">
          <el-button type="primary" plain :loading="saving" @click="restoreDefaultBlocks">恢复默认区块</el-button>
          <el-button type="warning" plain :disabled="pageState.status !== 'published'" :loading="saving" @click="offlinePage">
            下线页面
          </el-button>
        </div>
      </div>
      <div class="meta-grid">
        <label>
          <span>页面标题</span>
          <el-input v-model="pageState.title" />
        </label>
        <label>
          <span>页面说明</span>
          <el-input v-model="pageState.description" />
        </label>
        <label class="meta-grid__full">
          <span>变更说明</span>
          <el-input v-model="remark" placeholder="用于保存、发布、回滚时记录本次调整说明" />
        </label>
      </div>
    </section>

    <section class="panel">
      <div class="panel-header">
        <div>
          <p class="eyebrow">Blocks</p>
          <h3>页面区块</h3>
        </div>
        <div class="panel-actions">
          <el-select v-model="newBlockType" style="width: 220px">
            <el-option v-for="item in availableBlockTypes" :key="item.value" :label="item.label" :value="item.value" />
          </el-select>
          <el-button type="primary" @click="addBlock">新增区块</el-button>
          <el-button type="primary" plain @click="previewDraft">预览校验</el-button>
        </div>
      </div>

      <div v-if="blocks.length === 0" class="empty">
        当前页面还没有区块，点击“新增区块”或“恢复默认区块”即可开始配置。
      </div>

      <div v-else class="block-list">
        <article v-for="(block, index) in blocks" :key="block.id" class="block-card">
          <div class="block-card__header">
            <div>
              <strong>{{ index + 1 }}. {{ block.title || resolveBlockLabel(block.type) }}</strong>
              <small>{{ resolveBlockLabel(block.type) }}</small>
            </div>
            <div class="block-card__actions">
              <el-button link :disabled="index === 0" @click="moveBlock(index, -1)">上移</el-button>
              <el-button link :disabled="index === blocks.length - 1" @click="moveBlock(index, 1)">下移</el-button>
              <el-switch v-model="block.enabled" active-text="启用" inactive-text="停用" />
              <el-button link type="danger" @click="removeBlock(index)">删除</el-button>
            </div>
          </div>

          <div class="block-grid">
            <label>
              <span>区块类型</span>
              <el-select v-model="block.type" @change="handleBlockTypeChange(block, index)">
                <el-option v-for="item in availableBlockTypes" :key="item.value" :label="item.label" :value="item.value" />
              </el-select>
            </label>
            <label>
              <span>管理标题</span>
              <el-input v-model="block.title" />
            </label>
            <label>
              <span>排序</span>
              <el-input-number v-model="block.sort" :min="0" :max="99" :controls="false" />
            </label>
          </div>

          <div v-if="block.type === 'banner'" class="config-grid">
            <label class="config-grid__full">
              <span>图片地址</span>
              <div class="asset-row">
                <el-input v-model="block.config.image" placeholder="上传后自动回填图片地址" />
                <LibraryMediaPicker :folder-name="pageState.title" folder-domain="content-pages" :owner-id="currentPageKey" @select="assets => { block.config.image = assets[0].url; block.config.imageAssetId = assets[0].id }" />
                <el-button type="primary" plain @click="uploadBlockImage(block, 'image')">上传图片</el-button>
              </div>
              <img v-if="block.config.image" class="asset-preview" :src="block.config.image" alt="banner preview" />
            </label>
            <label>
              <span>展示文案</span>
              <el-input v-model="block.config.title" />
            </label>
            <label class="config-grid__full">
              <span>跳转路径</span>
              <el-input v-model="block.config.link" placeholder="/pages/..." />
            </label>
          </div>

          <div v-else-if="block.type === 'notice'" class="config-grid">
            <label class="config-grid__full">
              <span>公告内容</span>
              <el-input v-model="block.config.content" type="textarea" :rows="3" />
            </label>
            <label class="config-grid__full">
              <span>跳转路径</span>
              <el-input v-model="block.config.link" placeholder="/pages/..." />
            </label>
          </div>

          <div v-else-if="block.type === 'visual_hero'" class="config-grid">
            <label class="config-grid__full">
              <span>背景图</span>
              <div class="asset-row">
                <el-input v-model="block.config.image" />
                <LibraryMediaPicker :folder-name="pageState.title" folder-domain="content-pages" :owner-id="currentPageKey" @select="assets => { block.config.image = assets[0].url; block.config.imageAssetId = assets[0].id }" />
                <el-button type="primary" plain @click="uploadBlockImage(block, 'image')">上传图片</el-button>
              </div>
              <img v-if="block.config.image" class="asset-preview" :src="block.config.image" alt="hero preview" />
            </label>
            <label>
              <span>主标题</span>
              <el-input v-model="block.config.title" />
            </label>
            <label>
              <span>副标题</span>
              <el-input v-model="block.config.subtitle" />
            </label>
          </div>

          <div v-else-if="block.type === 'feature_card'" class="config-grid">
            <label class="config-grid__full">
              <span>卡片背景图</span>
              <div class="asset-row">
                <el-input v-model="block.config.image" />
                <LibraryMediaPicker :folder-name="pageState.title" folder-domain="content-pages" :owner-id="currentPageKey" @select="assets => { block.config.image = assets[0].url; block.config.imageAssetId = assets[0].id }" />
                <el-button type="primary" plain @click="uploadBlockImage(block, 'image')">上传图片</el-button>
              </div>
              <img v-if="block.config.image" class="asset-preview" :src="block.config.image" alt="feature preview" />
            </label>
            <label>
              <span>业务标识</span>
              <el-input v-model="block.config.key" placeholder="如 campsite / tour" />
            </label>
            <label>
              <span>主标题</span>
              <el-input v-model="block.config.title" />
            </label>
            <label class="config-grid__full">
              <span>副标题</span>
              <el-input v-model="block.config.subtitle" />
            </label>
            <label class="config-grid__full">
              <span>跳转路径</span>
              <el-input v-model="block.config.link" placeholder="/pages/..." />
            </label>
          </div>

          <div v-else-if="block.type === 'empty_state'" class="config-grid">
            <label class="config-grid__full">
              <span>空状态图片</span>
              <div class="asset-row">
                <el-input v-model="block.config.image" />
                <LibraryMediaPicker :folder-name="pageState.title" folder-domain="content-pages" :owner-id="currentPageKey" @select="assets => { block.config.image = assets[0].url; block.config.imageAssetId = assets[0].id }" />
                <el-button type="primary" plain @click="uploadBlockImage(block, 'image')">上传图片</el-button>
              </div>
              <img v-if="block.config.image" class="asset-preview" :src="block.config.image" alt="empty preview" />
            </label>
            <label>
              <span>标题</span>
              <el-input v-model="block.config.title" />
            </label>
            <label>
              <span>按钮文案</span>
              <el-input v-model="block.config.buttonText" />
            </label>
            <label class="config-grid__full">
              <span>说明文案</span>
              <el-input v-model="block.config.subtitle" type="textarea" :rows="3" />
            </label>
            <label class="config-grid__full">
              <span>按钮跳转</span>
              <el-input v-model="block.config.link" placeholder="/pages/..." />
            </label>
          </div>

          <div v-else-if="block.type === 'poster_template'" class="config-grid">
            <label class="config-grid__full">
              <span>海报底图</span>
              <div class="asset-row">
                <el-input v-model="block.config.image" />
                <LibraryMediaPicker :folder-name="pageState.title" folder-domain="content-pages" :owner-id="currentPageKey" @select="assets => { block.config.image = assets[0].url; block.config.imageAssetId = assets[0].id }" />
                <el-button type="primary" plain @click="uploadBlockImage(block, 'image')">上传图片</el-button>
              </div>
              <img v-if="block.config.image" class="asset-preview" :src="block.config.image" alt="poster preview" />
            </label>
            <label>
              <span>主标题</span>
              <el-input v-model="block.config.title" />
            </label>
            <label>
              <span>副标题</span>
              <el-input v-model="block.config.subtitle" />
            </label>
          </div>

          <div v-else class="config-grid">
            <label class="config-grid__full">
              <span>配置 JSON</span>
              <el-input
                v-model="block.config.__raw"
                type="textarea"
                :rows="6"
                placeholder="当前区块暂以 JSON 形式补充配置"
              />
            </label>
          </div>
        </article>
      </div>
    </section>

    <section class="panel">
      <div class="panel-header">
        <div>
          <p class="eyebrow">Preview</p>
          <h3>页面预览</h3>
        </div>
      </div>
      <DecorationPagePreview :model="previewModel" :preview-errors="previewErrors" :preview-json="previewText" />
    </section>

    <section class="panel">
      <div class="panel-header">
        <div>
          <p class="eyebrow">Versions</p>
          <h3>版本记录</h3>
        </div>
      </div>
      <el-table class="version-table" :data="versions" empty-text="暂无版本">
        <el-table-column prop="versionNo" label="版本" width="90" />
        <el-table-column prop="status" label="状态" width="120" />
        <el-table-column prop="sourceVersionNo" label="来源版本" width="120" />
        <el-table-column prop="remark" label="备注" />
        <el-table-column prop="createdAt" label="创建时间" width="220" />
        <el-table-column label="操作" width="120">
          <template #default="{ row }">
            <el-button link type="primary" :loading="saving" @click="rollbackTo(row.versionNo)">回滚</el-button>
          </template>
        </el-table-column>
      </el-table>
    </section>
  </div>
</template>

<script setup lang="ts">
import LibraryMediaPicker from '@/shared/components/LibraryMediaPicker.vue'
import { computed, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import DecorationPagePreview from '../components/DecorationPagePreview.vue'
import {
  createContentPage,
  fetchContentPage,
  fetchContentPages,
  offlineContentPage,
  previewContentPage,
  publishContentPage,
  rollbackContentPage,
  saveContentPageDraft,
  uploadContentAsset
} from '@/api/content'
import type { ContentPageBlockType, ContentPagePreviewPayload, ContentPageRecord, ContentPageVersionRecord } from '@/api/types/content'
import {
  buildDecorationBlockPayload,
  buildDecorationPreviewModel,
  createDecorationBlock,
  createDecorationPageBlocks,
  decorationBlockTypeOptions,
  getManagedDecorationPage,
  managedDecorationPages,
  normalizeDecorationBlock,
  type EditableDecorationBlock
} from '../page-decoration-page-logic'

const loading = ref(false)
const saving = ref(false)
const errorMessage = ref('')
const previewErrors = ref<string[]>([])
const lastPreviewPayload = ref<ContentPagePreviewPayload | null>(null)
const remark = ref('')
const currentPageKey = ref('home')
const newBlockType = ref<ContentPageBlockType>('banner')
const assetUploadInput = ref<HTMLInputElement | null>(null)
const pendingAssetUpload = ref<{ blockId: string; field: string } | null>(null)
const blocks = ref<EditableDecorationBlock[]>([])
const versions = ref<ContentPageVersionRecord[]>([])
const pageRegistry = ref<ContentPageRecord[]>([])
const pageState = ref({
  key: '',
  title: '',
  description: '',
  status: 'draft',
  publishedVersionNo: null as number | null
})

const currentDefinition = computed(() => getManagedDecorationPage(currentPageKey.value))
const pageCards = computed(() =>
  managedDecorationPages.map((definition) => {
    const record = pageRegistry.value.find((item) => item.key === definition.key)
    return {
      ...definition,
      status: record?.status ?? 'draft',
      publishedVersionNo: record?.publishedVersionNo ?? null
    }
  })
)
const enabledBlockCount = computed(() => blocks.value.filter((block) => block.enabled !== false).length)
const availableBlockTypes = computed(() => {
  const presetTypes = currentDefinition.value.defaultBlocks.map((item) => item.type)
  const activeTypes = blocks.value.map((item) => item.type)
  const typeSet = new Set<ContentPageBlockType>([...presetTypes, ...activeTypes])
  return decorationBlockTypeOptions.filter((item) => typeSet.has(item.value))
})
const statusText = computed(() => resolveStatusLabel(pageState.value.status))
const previewModel = computed(() => buildDecorationPreviewModel(currentPageKey.value, blocks.value))
const previewText = computed(() =>
  JSON.stringify(lastPreviewPayload.value ?? buildLocalPreviewPayload(), null, 2)
)

watch(
  blocks,
  () => {
    lastPreviewPayload.value = null
  },
  { deep: true }
)

watch(currentPageKey, () => {
  lastPreviewPayload.value = null
})

function resolveStatusLabel(status: string) {
  const map: Record<string, string> = {
    draft: '草稿',
    published: '已发布',
    offline: '已下线',
    archived: '已归档'
  }
  return map[status] ?? status
}

function resolveStatusTagType(status: string) {
  if (status === 'published') return 'success'
  if (status === 'offline') return 'warning'
  if (status === 'archived') return 'info'
  return 'info'
}

function resolveBlockLabel(type: ContentPageBlockType) {
  return decorationBlockTypeOptions.find((item) => item.value === type)?.label ?? type
}

function serializeBlocks(source: EditableDecorationBlock[]) {
  return [...source]
    .sort((left, right) => left.sort - right.sort || left.title.localeCompare(right.title))
    .map((block, index) => buildDecorationBlockPayload(block, index))
}

function buildLocalPreviewPayload() {
  return {
    pageKey: currentPageKey.value,
    source: 'local',
    validation: {
      ok: previewErrors.value.length === 0,
      errors: []
    },
    blocks: serializeBlocks(blocks.value)
  }
}

function normalizeBlocksForSave() {
  const serialized = serializeBlocks(blocks.value)
  blocks.value = serialized.map((block) => normalizeDecorationBlock(block, currentPageKey.value))
  return serialized
}

function applyPage(page: ContentPageRecord) {
  pageState.value = {
    key: page.key,
    title: page.title,
    description: page.description,
    status: page.status,
    publishedVersionNo: page.publishedVersionNo
  }
  blocks.value = Array.isArray(page.blocks) && page.blocks.length > 0
    ? page.blocks.map((block) => normalizeDecorationBlock(block, page.key))
    : createDecorationPageBlocks(page.key)
  versions.value = Array.isArray(page.versions) ? page.versions : []
  lastPreviewPayload.value = null
}

async function ensurePageExists(pageKey: string) {
  const definition = getManagedDecorationPage(pageKey)
  await createContentPage({
    key: definition.key,
    title: definition.title,
    channel: definition.channel,
    description: definition.description
  })
  await saveContentPageDraft(pageKey, {
    blocks: createDecorationPageBlocks(pageKey).map((block, index) => buildDecorationBlockPayload(block, index)),
    remark: '初始化页面装修默认区块'
  })
}

async function loadPageRegistry() {
  if (loading.value) return
  loading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchContentPages({ channel: 'miniprogram', page: 1, pageSize: 50 })
    pageRegistry.value = payload.pages
    await loadCurrentPage()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '页面列表加载失败'
  } finally {
    loading.value = false
  }
}

async function loadCurrentPage() {
  errorMessage.value = ''
  previewErrors.value = []
  try {
    const page = await fetchContentPage(currentPageKey.value)
    applyPage(page)
  } catch (error) {
    if (error instanceof Error && error.message.includes('not found')) {
      await ensurePageExists(currentPageKey.value)
      const page = await fetchContentPage(currentPageKey.value)
      applyPage(page)
      return
    }
    errorMessage.value = error instanceof Error ? error.message : '页面详情加载失败'
  }
}

async function selectPage(pageKey: string) {
  if (pageKey === currentPageKey.value && pageState.value.key) {
    return
  }
  currentPageKey.value = pageKey
  newBlockType.value = availableBlockTypes.value[0]?.value ?? 'banner'
  await loadCurrentPage()
}

function addBlock() {
  blocks.value.push(createDecorationBlock(newBlockType.value, blocks.value.length, currentPageKey.value))
}

function removeBlock(index: number) {
  blocks.value.splice(index, 1)
  blocks.value.forEach((block, blockIndex) => {
    block.sort = blockIndex
  })
}

function moveBlock(index: number, delta: number) {
  const targetIndex = index + delta
  if (targetIndex < 0 || targetIndex >= blocks.value.length) {
    return
  }
  const next = [...blocks.value]
  const current = next[index]
  next[index] = next[targetIndex]
  next[targetIndex] = current
  next.forEach((block, blockIndex) => {
    block.sort = blockIndex
  })
  blocks.value = next
}

function handleBlockTypeChange(block: EditableDecorationBlock, index: number) {
  const nextBlock = createDecorationBlock(block.type, index, currentPageKey.value)
  block.title = nextBlock.title
  block.config = nextBlock.config
}

async function uploadBlockImage(block: EditableDecorationBlock, field: string) {
  pendingAssetUpload.value = {
    blockId: block.id,
    field
  }
  if (!assetUploadInput.value) {
    errorMessage.value = '上传控件尚未初始化，请刷新页面后重试'
    return
  }
  assetUploadInput.value.value = ''
  assetUploadInput.value.click()
}

async function handleAssetUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  const target = pendingAssetUpload.value
  input.value = ''
  if (!file || !target) {
    pendingAssetUpload.value = null
    return
  }

  try {
    const uploaded = await uploadContentAsset(file, currentPageKey.value, 'gallery')
    const block = blocks.value.find((item) => item.id === target.blockId)
    if (!block) {
      throw new Error('当前区块已被移除，请重新上传')
    }
    block.config[target.field] = uploaded.url
    block.config[`${target.field}AssetId`] = uploaded.assetId || ''
    ElMessage.success('图片上传成功')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '图片上传失败'
  } finally {
    pendingAssetUpload.value = null
  }
}

async function saveDraft(showSuccess = true) {
  if (saving.value) return
  saving.value = true
  errorMessage.value = ''
  try {
    const page = await saveContentPageDraft(currentPageKey.value, {
      blocks: normalizeBlocksForSave(),
      remark: remark.value
    })
    applyPage(page)
    const registry = await fetchContentPages({ channel: 'miniprogram', page: 1, pageSize: 50 })
    pageRegistry.value = registry.pages
    if (showSuccess) {
      ElMessage.success('草稿已保存')
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '草稿保存失败'
    throw error
  } finally {
    saving.value = false
  }
}

async function publishCurrentPage() {
  if (saving.value) return
  try {
    await saveDraft(false)
    saving.value = true
    const page = await publishContentPage(currentPageKey.value, { remark: remark.value })
    applyPage(page)
    const registry = await fetchContentPages({ channel: 'miniprogram', page: 1, pageSize: 50 })
    pageRegistry.value = registry.pages
    ElMessage.success('页面已发布')
  } catch (error) {
    if (!errorMessage.value) {
      errorMessage.value = error instanceof Error ? error.message : '页面发布失败'
    }
  } finally {
    saving.value = false
  }
}

async function previewDraft() {
  try {
    await saveDraft(false)
    const preview = await previewContentPage(currentPageKey.value)
    lastPreviewPayload.value = preview
    previewErrors.value = preview.validation.errors.map((item) => `${item.blockId}.${item.field}: ${item.message}`)
  } catch {
    // handled in request / saveDraft
  }
}

async function restoreDefaultBlocks() {
  blocks.value = createDecorationPageBlocks(currentPageKey.value)
  previewErrors.value = []
  lastPreviewPayload.value = null
  ElMessage.success('已恢复默认区块，可继续调整后保存')
}

async function rollbackTo(versionNo: number) {
  if (saving.value) return
  saving.value = true
  errorMessage.value = ''
  try {
    const page = await rollbackContentPage(currentPageKey.value, {
      versionNo,
      remark: remark.value || `回滚到版本 ${versionNo}`
    })
    applyPage(page)
    const registry = await fetchContentPages({ channel: 'miniprogram', page: 1, pageSize: 50 })
    pageRegistry.value = registry.pages
    ElMessage.success(`已回滚到版本 ${versionNo}`)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '页面回滚失败'
  } finally {
    saving.value = false
  }
}

async function offlinePage() {
  if (saving.value) return
  saving.value = true
  errorMessage.value = ''
  try {
    const page = await offlineContentPage(currentPageKey.value, {
      remark: remark.value || '运营下线页面'
    })
    applyPage(page)
    const registry = await fetchContentPages({ channel: 'miniprogram', page: 1, pageSize: 50 })
    pageRegistry.value = registry.pages
    ElMessage.success('页面已下线')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '页面下线失败'
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  void loadPageRegistry()
})
</script>

<style scoped>
.page {
  display: grid;
  min-width: 0;
  gap: 20px;
  background: var(--dd-bg);
}

.hero,
.panel,
.summary-card,
.page-card,
.block-card {
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}

.hero,
.panel {
  min-width: 0;
  padding: 20px;
  box-shadow: var(--dd-shadow-card);
}

.hero,
.panel-header,
.hero-actions,
.panel-actions,
.block-card__header,
.block-card__actions,
.asset-row,
.page-card__top {
  display: flex;
  align-items: center;
}

.hero,
.panel-header,
.block-card__header {
  justify-content: space-between;
  gap: 16px;
}

.hero {
  align-items: flex-start;
  border-top: 3px solid var(--dd-nav);
}

.hero-actions,
.panel-actions,
.block-card__actions,
.asset-row {
  flex-wrap: wrap;
  gap: 8px;
}

.hero-actions,
.panel-actions {
  flex-shrink: 0;
}

.hero-actions :deep(.el-button + .el-button),
.panel-actions :deep(.el-button + .el-button),
.block-card__actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.panel-header {
  margin-bottom: 16px;
}

.eyebrow {
  margin: 0 0 8px;
  font-size: 12px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--dd-nav);
}

.hero h2,
.panel h3 {
  margin: 0;
}

.panel h3,
.summary-card strong,
.block-card__header strong {
  color: var(--dd-nav);
}

.summary-card strong {
  font-size: 20px;
}

.hero-copy {
  margin: 8px 0 0;
  color: var(--dd-text-secondary);
  line-height: 1.6;
}

.summary-grid,
.page-card-grid,
.meta-grid,
.block-grid,
.config-grid {
  display: grid;
  gap: 16px;
}

.summary-grid {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.summary-card {
  display: grid;
  gap: 8px;
  padding: 16px;
}

.summary-card span,
.summary-card small,
.page-card p,
.page-card small {
  color: var(--dd-text-secondary);
}

.page-card-grid {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.page-card {
  display: grid;
  gap: 12px;
  padding: 16px;
  color: var(--dd-ink);
  text-align: left;
  cursor: pointer;
}

.page-card:hover,
.page-card--active {
  border-color: var(--dd-link);
  background: var(--dd-teal-50);
}

.page-card p {
  margin: 0;
}

.block-card {
  background: var(--dd-bg);
}

.version-table {
  --el-table-header-bg-color: var(--dd-teal-50);
  --el-table-header-text-color: var(--dd-nav);
}

.panel :deep(.preview-device__frame) {
  background: var(--dd-nav);
  box-shadow: none;
}

.panel :deep(.preview-device__status) {
  color: var(--dd-surface);
}

.panel :deep(.preview-device__screen) {
  background: var(--dd-bg);
}

.panel :deep(.preview-side__card:not(.preview-side__raw)) {
  background: var(--dd-success-soft);
}

.panel :deep(.preview-side__card--error) {
  border-color: var(--dd-warning);
  background: var(--dd-warning-soft);
}

.panel :deep(.preview-banner__thumb-badge) {
  background: var(--dd-teal-100);
  color: var(--dd-nav);
}

.panel :deep(.preview-empty button) {
  background: var(--dd-action-primary);
  color: var(--dd-surface);
}

.page-card__top {
  justify-content: space-between;
  gap: 12px;
}

.meta-grid,
.config-grid {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.meta-grid label,
.block-grid label,
.config-grid label {
  display: grid;
  gap: 8px;
}

.meta-grid span,
.block-grid span,
.config-grid span {
  font-size: 13px;
  color: var(--dd-text-secondary);
}

.meta-grid__full,
.config-grid__full {
  grid-column: 1 / -1;
}

.block-list {
  display: grid;
  gap: 16px;
}

.block-card {
  display: grid;
  gap: 16px;
  padding: 16px;
}

.block-card__header strong {
  display: block;
}

.block-card__header small {
  color: var(--dd-text-secondary);
}

.block-grid {
  grid-template-columns: 220px minmax(0, 1fr) 160px;
}

.asset-row :deep(.el-input) {
  flex: 1;
}

.asset-preview {
  display: block;
  max-width: 280px;
  max-height: 160px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  object-fit: cover;
}

.hidden-file-input {
  display: none;
}

.empty {
  padding: 20px;
  border: 1px dashed var(--dd-line);
  border-radius: var(--dd-radius);
  color: var(--dd-text-secondary);
}

@media (max-width: 1280px) {
  .summary-grid,
  .page-card-grid,
  .meta-grid,
  .config-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 960px) {
  .summary-grid,
  .page-card-grid,
  .meta-grid,
  .block-grid,
  .config-grid {
    grid-template-columns: 1fr;
  }

  .hero,
  .panel-header,
  .block-card__header {
    align-items: flex-start;
    flex-direction: column;
  }

  .hero-actions,
  .panel-actions,
  .block-card__actions {
    flex-wrap: wrap;
  }
}
</style>

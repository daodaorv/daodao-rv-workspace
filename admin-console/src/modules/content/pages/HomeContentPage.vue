<template>
  <div class="page">
    <section class="page__hero">
      <div>
        <p class="eyebrow">内容配置</p>
        <h2>首页内容配置</h2>
        <p class="hero-copy">首期版本：管理首页轮播图与公告，直接对接后端内容接口。</p>
      </div>
      <div class="page__actions">
        <el-button :loading="loading" @click="loadContent">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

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
  ElMessage
} from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { fetchBanners, fetchNotices, saveBanners, saveNotices } from '@/api/content'
import type { ContentBannerItem, ContentNoticeItem } from '@/api/types'
import {
  buildBannerSavePlan,
  buildNoticeSavePlan,
  createBannerEditorDisplay,
  createEditableBanner,
  createEditableNotice,
  createNoticeEditorDisplay,
  evaluateHomeContentLoad,
  normalizeHomeContentPayload
} from '../home-content-page-logic'

const loading = ref(false)
const savingBanners = ref(false)
const savingNotices = ref(false)
const errorMessage = ref('')
const banners = ref<ContentBannerItem[]>([])
const notices = ref<ContentNoticeItem[]>([])
const bannerRows = computed(() =>
  banners.value.map((item, index) => ({
    item,
    display: createBannerEditorDisplay(item, index)
  }))
)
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
.card__header p {
  margin-top: 10px;
  color: rgba(22, 33, 47, 0.72);
  line-height: 1.6;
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

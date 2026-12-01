<template>
  <view class="screen direction-b-screen">
    <view v-if="error" class="error">{{ error }}</view>
    <form v-if="!draft" class="card help-form" @submit="load(1)">
      <picker :range="tabs" range-key="label" :value="index" @change="switchTab">
        <view class="field picker-field section-title">{{ tabs[index].label }} <text>▾</text></view>
      </picker>
      <input v-model.trim="keyword" class="field" placeholder="搜索关键词" />
      <picker :range="states" range-key="label" :value="filter" @change="filter = Number($event.detail.value)">
        <view class="field picker-field">状态：{{ states[filter].label }} <text>▾</text></view>
      </picker>
      <picker
        v-if="index === 0"
        :range="categoryOptions"
        range-key="name"
        :value="category"
        @change="category = Number($event.detail.value)"
      >
        <view class="field picker-field">分类：{{ categoryOptions[category]?.name }} <text>▾</text></view>
      </picker>
      <view class="actions">
        <button class="action action-primary" :disabled="busy" form-type="submit">查询</button>
        <button v-if="index === 0 && categories.length" class="action" :disabled="busy" @tap="edit()">
          新建文章
        </button>
      </view>
    </form>
    <form v-if="draft" class="card help-form" @submit="save">
      <view class="section-title">{{ index === 1 ? '编辑分类' : draft.id ? '编辑文章' : '新建文章' }}</view>
      <label class="field-label">名称<input v-model.trim="draft.name" class="field" maxlength="80" /></label>
      <template v-if="index === 0">
        <label class="field-label">
          分类
          <picker
            :range="categories"
            range-key="name"
            :value="draftCategory"
            @change="draft.categoryId = categories[Number($event.detail.value)].id"
          >
            <view class="field picker-field">{{ categories[draftCategory]?.name }} <text>▾</text></view>
          </picker>
        </label>
        <label class="field-label">摘要<textarea v-model.trim="draft.summary" class="field" maxlength="180" /></label>
        <BrandDescriptionEditor
          title="文章正文"
          removable
          :document="draft.richContent"
          @update="draft.richContent = $event"
          @editing="editing = $event"
        />
        <view v-if="draft.id" class="actions">
          <button class="action" :disabled="busy || editing" @tap="upload('image')">上传图片</button>
          <button class="action" :disabled="busy || editing" @tap="upload('video')">上传视频</button>
        </view>
      </template>
      <label v-else class="field-label">
        分类图标<input v-model.trim="draft.icon" class="field" maxlength="40" />
      </label>
      <label class="field-label">排序<input v-model="draft.sort" class="field" type="number" /></label>
      <label v-if="index === 0" class="switch-row">
        热门文章
        <switch color="#055E6B" :checked="draft.isHot" @change="draft.isHot = $event.detail.value" />
      </label>
      <label class="switch-row">
        {{ index === 0 ? '发布文章' : '启用分类' }}
        <switch color="#055E6B" :checked="draft.enabled" @change="draft.enabled = $event.detail.value" />
      </label>
      <view class="actions">
        <button class="action action-primary" :disabled="busy || editing" form-type="submit">保存</button>
        <button class="action" :disabled="busy" @tap="cancel">取消</button>
      </view>
    </form>
    <view v-if="busy" class="support list-message">正在处理</view>
    <view v-else-if="!draft && !rows.length && !error" class="card support list-message">暂无记录</view>
    <template v-if="!draft">
      <view v-for="row in rows" :key="row.id" class="card result-card">
        <template v-if="index === 2">
          <view class="section-title">版本 {{ row.version }}</view>
          <text class="agreement-content" selectable>{{ row.content }}</text>
        </template>
        <template v-else>
          <view class="result-heading">
            <view class="section-title">{{ row.title || row.name }}</view>
            <text class="status-pill" :class="{ 'status-neutral': index === 0 ? row.status !== 'published' : !row.active }">
              {{ index === 0 ? (row.status === 'published' ? '已发布' : '已隐藏') : row.active ? '启用' : '停用' }}
            </text>
          </view>
          <view v-if="row.summary" class="support">{{ row.summary }}</view>
          <view v-if="index === 0" class="support">
            {{ row.categoryName }} · 浏览 {{ row.views }} · 有帮助 {{ row.helpful }}<text v-if="row.isHot"> · 热门</text>
          </view>
          <view v-if="index === 1" class="support">
            {{ row.articleCount }} 篇文章 · 排序 {{ row.sort }}<text v-if="row.icon"> · {{ row.icon }}</text>
          </view>
          <view class="actions">
            <button class="action" :disabled="busy" @tap="edit(row)">编辑</button>
            <button v-if="index === 0" class="action danger-action" :disabled="busy" @tap="remove(row)">删除文章</button>
          </view>
        </template>
      </view>
      <button v-if="page < pages" class="action" :disabled="busy" @tap="load(page + 1)">加载更多</button>
    </template>
  </view>
</template>
<script setup>
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import BrandDescriptionEditor from '../../components/BrandDescriptionEditor.vue'
import { request, requireSession, getSessionAccountId, uploadPhoto } from '../../utils/api.js'
const tabs = [
  { label: '帮助文章', key: 'articles', states: { published: '已发布', hidden: '已隐藏' } },
  { label: '文章分类', key: 'categories', states: { active: '启用', inactive: '停用' } },
  { label: '协议版本', key: 'agreements', states: { published: '已发布', draft: '草稿', archived: '已归档' } }
]
const base = '/ops/v1/help/',
  index = ref(0),
  filter = ref(0),
  keyword = ref(''),
  category = ref(0),
  categories = ref([]),
  draft = ref(null),
  editing = ref(false)
const states = computed(() => [
  { code: '', label: '全部' },
  ...Object.entries(tabs[index.value].states).map(([code, label]) => ({ code, label }))
])
const categoryOptions = computed(() => [{ id: '', name: '全部分类' }, ...categories.value])
const draftCategory = computed(() => categories.value.findIndex((x) => x.id === draft.value?.categoryId))
const rows = ref([]),
  page = ref(0),
  pages = ref(0),
  busy = ref(false),
  error = ref('')
let version = 0,
  owner = '',
  applied = {}
function switchTab(e) {
  index.value = Number(e.detail.value)
  filter.value = 0
  keyword.value = ''
  category.value = 0
  load(1)
}
function cancel() {
  draft.value = null
  editing.value = false
}
async function load(next) {
  if (!requireSession()) return
  const v = ++version,
    actor = getSessionAccountId(),
    key = tabs[index.value].key
  busy.value = true
  error.value = ''
  if (next === 1) {
    rows.value = []
    page.value = 0
    pages.value = 0
    applied = {
      keyword: keyword.value || undefined,
      status: states.value[filter.value].code || undefined,
      ...(key === 'articles' ? { categoryId: categoryOptions.value[category.value]?.id || undefined } : {})
    }
  }
  try {
    if (key === 'articles' && next === 1) {
      const cat = await request(base + 'categories')
      if (v !== version || actor !== getSessionAccountId()) return
      categories.value = cat.categories
    }
    const result = await request(base + key, { data: { ...applied, page: next, pageSize: 20 } })
    if (v !== version || actor !== getSessionAccountId()) return
    rows.value.push(...result[key])
    page.value = next
    pages.value = result.pagination?.pages || 0
  } catch (cause) {
    if (v === version) error.value = cause.message
  } finally {
    if (v === version) busy.value = false
  }
}
function edit(row) {
  error.value = ''
  editing.value = false
  draft.value =
    index.value === 0
      ? {
          id: row?.id,
          name: row?.title || '',
          categoryId: row?.categoryId || categories.value[0]?.id,
          summary: row?.summary || '',
          richContent: row
            ? JSON.parse(JSON.stringify(row.richContent))
            : { schema: 'daodaorv.rich-content', version: 1, nodes: [], assets: [] },
          sort: row?.sort || 0,
          isHot: !!row?.isHot,
          enabled: row?.status === 'published'
        }
      : { ...row, enabled: row.active }
}
async function save() {
  if (busy.value || editing.value) return
  const d = draft.value,
    article = index.value === 0,
    sort = Number(d.sort)
  if (
    !d.name ||
    !Number.isSafeInteger(sort) ||
    sort < 0 ||
    (article ? !d.summary || !d.categoryId : !d.icon)
  ) {
    error.value = '请填写必填资料并核对排序'
    return
  }
  const data = article
    ? {
        title: d.name,
        categoryId: d.categoryId,
        summary: d.summary,
        richContent: d.richContent,
        sort,
        isHot: d.isHot,
        status: d.enabled ? 'published' : 'hidden'
      }
    : { name: d.name, icon: d.icon, sort, active: d.enabled }
  const v = version
  busy.value = true
  error.value = ''
  try {
    await request(base + tabs[index.value].key + (d.id ? '/' + encodeURIComponent(d.id) : ''), {
      method: d.id ? 'PATCH' : 'POST',
      data
    })
    if (v !== version) return
    cancel()
    await load(1)
  } catch (cause) {
    if (v === version) error.value = cause.message
  } finally {
    if (v === version) busy.value = false
  }
}
async function remove(row) {
  if (busy.value) return
  const v = version
  busy.value = true
  error.value = ''
  try {
    const res = await new Promise((resolve, reject) =>
      uni.showModal({
        title: '删除帮助文章',
        content: '确定删除《' + row.title + '》？',
        success: resolve,
        fail: reject
      })
    )
    if (!res.confirm || v !== version) return
    await request(base + 'articles/' + encodeURIComponent(row.id), { method: 'DELETE' })
    if (v === version) await load(1)
  } catch (cause) {
    if (v === version) error.value = cause.message
  } finally {
    if (v === version) busy.value = false
  }
}
async function upload(kind) {
  if (busy.value || !draft.value?.id) return
  const v = version,
    d = draft.value
  busy.value = true
  error.value = ''
  try {
    const picked = await new Promise((resolve, reject) =>
      uni.chooseMedia({ count: 1, mediaType: [kind], success: resolve, fail: reject })
    )
    if (v !== version) return
    const media = await uploadPhoto(
      base +
        'articles/' +
        encodeURIComponent(d.id) +
        '/assets/upload?purpose=' +
        (kind === 'video' ? 'video' : 'gallery'),
      picked.tempFiles[0].tempFilePath
    )
    if (v !== version) return
    if (!d.richContent.assets.some((x) => x.assetId === media.id))
      d.richContent.assets.push({ assetId: media.id, url: media.url, version: '', hash: '' })
    d.richContent.nodes.push({ type: kind, assetId: media.id })
  } catch (cause) {
    if (v === version && !String(cause.errMsg).includes('cancel')) error.value = cause.message || '上传失败'
  } finally {
    if (v === version) busy.value = false
  }
}
onShow(() => {
  if (!requireSession()) return
  const actor = getSessionAccountId()
  if (actor !== owner) {
    owner = actor
    categories.value = []
    cancel()
    load(1)
  } else if (!draft.value) load(1)
})
</script>

<style scoped>
.help-form,
.result-card {
  display: grid;
  gap: 16rpx;
}

.direction-b-screen .section-title { margin-bottom: 0; }

.field-label {
  display: grid;
  gap: 8rpx;
  font-weight: 600;
}

.field {
  box-sizing: border-box;
  width: 100%;
  min-height: 96rpx;
  padding: 20rpx;
  border: 1rpx solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
  font-weight: 400;
}

.field:focus { border-color: var(--dd-action-primary); }
textarea.field { height: 160rpx; }

.picker-field,
.switch-row,
.result-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.picker-field text { color: var(--dd-nav); }
.switch-row { min-height: 88rpx; }
.result-heading { align-items: start; }
.status-pill { flex-shrink: 0; }
.agreement-content { white-space: pre-wrap; overflow-wrap: anywhere; }

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
}

.direction-b-screen .action.danger-action:not([disabled]) {
  color: var(--dd-danger);
  border-color: var(--dd-danger);
}

.list-message { padding: 24rpx; text-align: center; }
.error { margin-bottom: 16rpx; }
</style>

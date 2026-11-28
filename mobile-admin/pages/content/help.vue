<template>
  <view class="screen">
    <view v-if="error" class="error">{{ error }}</view>
    <form v-if="!draft" class="card" @submit="load(1)">
      <picker :range="tabs" range-key="label" :value="index" @change="switchTab"
        ><view>{{ tabs[index].label }} ▾</view></picker
      >
      <input v-model.trim="keyword" placeholder="搜索关键词" />
      <picker :range="states" range-key="label" :value="filter" @change="filter = Number($event.detail.value)"
        ><view>状态：{{ states[filter].label }}</view></picker
      >
      <picker
        v-if="index === 0"
        :range="categoryOptions"
        range-key="name"
        :value="category"
        @change="category = Number($event.detail.value)"
        ><view>分类：{{ categoryOptions[category]?.name }}</view></picker
      >
      <button size="mini" :disabled="busy" form-type="submit">查询</button
      ><button v-if="index === 0 && categories.length" size="mini" :disabled="busy" @tap="edit()">
        新建文章
      </button>
    </form>
    <form v-if="draft" class="card" @submit="save">
      <label>名称<input v-model.trim="draft.name" maxlength="80" /></label>
      <template v-if="index === 0">
        <picker
          :range="categories"
          range-key="name"
          :value="draftCategory"
          @change="draft.categoryId = categories[Number($event.detail.value)].id"
          ><view>分类：{{ categories[draftCategory]?.name }}</view></picker
        >
        <label>摘要<textarea v-model.trim="draft.summary" maxlength="180" /></label>
        <BrandDescriptionEditor
          title="文章正文"
          removable
          :document="draft.richContent"
          @update="draft.richContent = $event"
          @editing="editing = $event"
        />
        <button v-if="draft.id" size="mini" :disabled="busy || editing" @tap="upload('image')">
          上传图片</button
        ><button v-if="draft.id" size="mini" :disabled="busy || editing" @tap="upload('video')">
          上传视频
        </button>
        <label>热门文章<switch :checked="draft.isHot" @change="draft.isHot = $event.detail.value" /></label>
      </template>
      <label v-else>分类图标<input v-model.trim="draft.icon" maxlength="40" /></label>
      <label>排序<input type="number" v-model="draft.sort" /></label>
      <label
        >{{ index === 0 ? '发布文章' : '启用分类'
        }}<switch :checked="draft.enabled" @change="draft.enabled = $event.detail.value"
      /></label>
      <button :disabled="busy || editing" form-type="submit" size="mini">保存</button
      ><button :disabled="busy" size="mini" @tap="cancel">取消</button>
    </form>
    <view v-if="busy">正在处理</view><view v-else-if="!draft && !rows.length && !error">暂无记录</view>
    <template v-if="!draft"
      ><view v-for="row in rows" :key="row.id" class="card">
        <view>{{ row.title || row.name }}</view>
        <view v-if="row.summary">{{ row.summary }}</view>
        <view v-if="index === 0">
          {{ row.categoryName }} · 浏览 {{ row.views }} · 有帮助 {{ row.helpful }}<text v-if="row.isHot"> · 热门</text>
        </view>
        <view v-if="index === 1">{{ row.articleCount }} 篇文章 · 排序 {{ row.sort }}<text v-if="row.icon"> · {{ row.icon }}</text></view>
        <view v-if="index === 2"
          >版本 {{ row.version }}<text selectable>{{ row.content }}</text></view
        >
        <template v-else
          ><view>{{
            index === 0 ? (row.status === 'published' ? '已发布' : '已隐藏') : row.active ? '启用' : '停用'
          }}</view
          ><button size="mini" :disabled="busy" @tap="edit(row)">编辑</button
          ><button v-if="index === 0" size="mini" :disabled="busy" @tap="remove(row)">
            删除文章
          </button></template
        > </view
      ><button v-if="page < pages" size="mini" :disabled="busy" @tap="load(page + 1)">
        加载更多
      </button></template
    >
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

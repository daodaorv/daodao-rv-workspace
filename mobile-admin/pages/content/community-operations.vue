<template>
  <view class="screen direction-b-screen operation-screen">
    <view v-if="identityError || error" class="error">{{ identityError || error }}</view>
    <view v-if="identity && !allowed">无社区运营权限</view>
    <template v-if="allowed">
      <view class="mode-tabs">
        <button
          class="action"
          :class="{ 'mode-selected': topics }"
          :aria-pressed="topics"
          :disabled="busy"
          @tap="switchTab(true)"
        >话题标签</button>
        <button
          class="action"
          :class="{ 'mode-selected': !topics }"
          :aria-pressed="!topics"
          :disabled="busy"
          @tap="switchTab(false)"
        >推荐位</button>
      </view>
      <template v-if="!draft">
        <view class="card">
          <input v-model.trim="keyword" :placeholder="topics ? '话题名称或描述' : '帖子编号、标题或推荐理由'" />
          <input v-if="!topics" v-model.trim="slot" placeholder="推荐位编码" />
          <picker
            :range="statuses"
            range-key="label"
            :value="status"
            @change="status = Number($event.detail.value)"
          ><view>状态：{{ statuses[status].label }}</view></picker>
          <view class="operation-actions">
            <button class="action action-primary" :disabled="busy" @tap="load(1)">查询</button>
            <button class="action" :disabled="busy" @tap="edit()">{{ topics ? '新建话题' : '新建推荐' }}</button>
          </view>
        </view>
        <view v-for="row in rows" :key="row.id" class="card">
          <view class="section-title">{{ topics ? row.name : row.post?.title || row.title || row.postId }}</view>
          <view v-if="topics" class="support">{{ row.description }} · {{ row.postCount }} 篇帖子</view>
          <template v-else>
            <view class="support">{{ row.slot }} · 帖子 {{ row.postId }}</view>
            <view>{{ row.reason }}</view>
          </template>
          <view>{{ row.active ? '启用' : '停用' }} · 排序 {{ row.sort }}</view>
          <view class="operation-actions">
            <button class="action" :disabled="busy" @tap="edit(row)">编辑</button>
            <button v-if="!topics" class="action action-danger" :disabled="busy" @tap="remove(row)">删除推荐</button>
          </view>
        </view>
        <view v-if="!busy && !rows.length">暂无记录</view>
        <button v-if="page < pages" class="action" :disabled="busy" @tap="load(page + 1)">加载更多</button>
      </template>
      <view v-else class="card">
        <template v-if="topics">
          <label>话题名称<input v-model.trim="draft.name" maxlength="30" /></label>
          <label>描述<textarea v-model.trim="draft.description" maxlength="200" /></label>
        </template>
        <template v-else>
          <label>推荐位编码<input v-model.trim="draft.slot" maxlength="60" /></label>
          <label>帖子编号<input v-model.trim="draft.postId" :disabled="!!draft.id" /></label>
          <label>展示标题<input v-model.trim="draft.title" maxlength="80" /></label>
          <label>推荐理由<textarea v-model.trim="draft.reason" maxlength="200" /></label>
          <label>
            开始时间（北京时间，可留空）<input v-model.trim="draft.startsAt" placeholder="年-月-日 时:分:秒" />
          </label>
          <label>
            结束时间（北京时间，可留空）<input v-model.trim="draft.endsAt" placeholder="年-月-日 时:分:秒" />
          </label>
        </template>
        <label>排序<input v-model="draft.sort" type="number" /></label>
        <label class="switch-field">
          启用<switch :checked="draft.active" @change="draft.active = $event.detail.value" />
        </label>
        <view class="operation-actions">
          <button class="action" :disabled="busy" @tap="draft = null">取消</button>
          <button class="action action-primary" :disabled="busy" @tap="save">保存</button>
        </view>
      </view>
    </template>
  </view>
</template>
<script setup>
import { computed, ref, watch } from 'vue'
import { useStaffIdentity } from '../../utils/staff-identity.js'
import { getSessionAccountId, request } from '../../utils/api.js'
const { identity, identityError } = useStaffIdentity()
const allowed = computed(
  () => identity.value?.isPlatform && identity.value.permissions.includes('community.operations.manage')
)
const topics = ref(true),
  keyword = ref(''),
  slot = ref(''),
  status = ref(0),
  rows = ref([]),
  draft = ref(null)
const busy = ref(false),
  error = ref(''),
  page = ref(0),
  pages = ref(0)
const statuses = [
  { label: '全部', value: 'all' },
  { label: '启用', value: 'active' },
  { label: '停用', value: 'inactive' }
]
const path = computed(() => '/ops/v1/community/' + (topics.value ? 'topics' : 'recommendations'))
let revision = 0,
  filters = {}
function switchTab(value) {
  if (topics.value === value) return
  topics.value = value
  keyword.value = ''
  slot.value = ''
  status.value = 0
  draft.value = null
  load(1)
}
watch(identity, () => {
  revision++
  rows.value = []
  draft.value = null
  error.value = ''
  busy.value = false
  pages.value = 0
  if (allowed.value) load(1)
})
async function run(work) {
  if (!allowed.value || busy.value) return
  const version = ++revision,
    actor = getSessionAccountId()
  const current = () => version === revision && actor === getSessionAccountId()
  busy.value = true
  error.value = ''
  try {
    await work(current)
  } catch (cause) {
    if (current()) error.value = cause.message
  } finally {
    if (current()) busy.value = false
  }
}
async function fetchPage(n, current) {
  if (n === 1) {
    rows.value = []
    page.value = 0
    pages.value = 0
    filters = {
      status: statuses[status.value].value,
      keyword: keyword.value || undefined,
      ...(topics.value ? {} : { slot: slot.value || undefined })
    }
  }
  const result = await request(path.value, {
    data: topics.value ? filters : { ...filters, page: n, pageSize: 20 }
  })
  if (!current()) return
  rows.value = [...(n === 1 ? [] : rows.value), ...(topics.value ? result.topics : result.recommendations)]
  page.value = n
  pages.value = result.pagination?.pages || 0
}
function load(n) {
  return run((current) => fetchPage(n, current))
}
function localTime(iso) {
  return iso ? new Date(Date.parse(iso) + 8 * 3600000).toISOString().slice(0, 19).replace('T', ' ') : ''
}
function utcTime(value) {
  if (!value) return undefined
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) throw new Error('时间请按年-月-日 时:分:秒填写')
  const date = new Date(value.replace(' ', 'T') + '+08:00')
  if (!Number.isFinite(date.getTime()) || localTime(date.toISOString()) !== value)
    throw new Error('请输入有效日期和时间')
  return date.toISOString()
}
function edit(row = {}) {
  error.value = ''
  draft.value = {
    ...row,
    sort: row.sort ?? 0,
    active: row.active ?? true,
    name: row.name || '',
    description: row.description || '',
    slot: row.slot || '',
    postId: row.postId || '',
    title: row.title || '',
    reason: row.reason || '',
    startsAt: localTime(row.startsAt),
    endsAt: localTime(row.endsAt)
  }
}
function save() {
  return run(async (current) => {
    const d = draft.value,
      sort = Number(d.sort)
    if (!Number.isInteger(sort) || sort < 0 || sort > 100000) throw new Error('排序须为零至十万之间的整数')
    if (topics.value ? !d.name : !d.slot || !d.postId)
      throw new Error(topics.value ? '请填写话题名称' : '请填写推荐位编码和帖子编号')
    let data
    if (topics.value) data = { name: d.name, description: d.description, active: d.active, sort }
    else {
      const startsAt = utcTime(d.startsAt),
        endsAt = utcTime(d.endsAt)
      if (startsAt && endsAt && startsAt > endsAt) throw new Error('结束时间不能早于开始时间')
      data = {
        slot: d.slot,
        ...(d.id ? {} : { postId: d.postId }),
        title: d.title,
        reason: d.reason,
        active: d.active,
        sort,
        startsAt: startsAt ?? (d.id ? null : undefined),
        endsAt: endsAt ?? (d.id ? null : undefined)
      }
    }
    await request(path.value + (d.id ? '/' + encodeURIComponent(d.id) : ''), {
      method: d.id ? 'PATCH' : 'POST',
      data
    })
    if (current()) {
      draft.value = null
      await fetchPage(1, current)
    }
  })
}
function remove(row) {
  return run(async (current) => {
    const confirmed = await new Promise((resolve) =>
      uni.showModal({
        title: '删除推荐',
        content: `确认删除推荐位「${row.slot}」中的这条推荐？`,
        success: (r) => resolve(r.confirm),
        fail: () => resolve(false)
      })
    )
    if (!confirmed || !current()) return
    await request(path.value + '/' + encodeURIComponent(row.id), { method: 'DELETE' })
    if (current()) await fetchPage(1, current)
  })
}
</script>
<style scoped src="../../styles/operations-direction-b.css"></style>
<style scoped src="../../styles/tour-mode-tabs.css"></style>
<style scoped>
.operation-screen .action-danger:not([disabled]) {
  color: var(--dd-danger);
  border-color: var(--dd-danger);
}
.switch-field {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
</style>

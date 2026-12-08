<template>
  <view class="screen direction-b-screen">
    <MediaSourcePicker ref="mediaPicker" />
    <view class="card">
      <picker :disabled="busy || editing" :range="types" range-key="label" :value="index" @change="switchType"><view class="field">适用产品：{{ types[index].label }}</view></picker>
      <button class="action action-secondary" size="mini" :disabled="busy || editing" @tap="refresh">刷新须知</button>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-if="document">
      <view class="card">
        <input class="field" :disabled="busy" v-model.trim="document.version" maxlength="40" placeholder="须知版本号" />
      </view>
      <view v-for="(section, i) in document.sections" :key="section.id" class="card">
        <input class="field" :disabled="busy" v-model.trim="section.title" maxlength="60" placeholder="须知标题" />
        <view class="actions">
          <button class="action action-secondary" size="mini" :disabled="busy || editing" @tap="selected = selected === section.id ? '' : section.id">{{ selected === section.id ? '收起正文' : '编辑正文' }}</button>
          <button class="action action-danger" size="mini" :disabled="busy || editing" @tap="remove(i)">删除须知</button>
        </view>
        <view v-if="selected === section.id" class="body-editor">
          <BrandDescriptionEditor :media-busy="busy" @insert-media="appendMedia(section, $event.kind, $event.position)" v-if="!busy" :document="section.richContent" title="须知正文" rental-rules-theme removable @update="section.richContent = $event" @editing="editing = $event" />
        </view>
      </view>
      <view class="actions form-actions">
        <button class="action action-secondary" :disabled="busy || editing" @tap="add">新增须知</button>
        <button class="action action-primary" :disabled="busy || editing" @tap="save">保存租车须知</button>
      </view>
    </view>
  </view>
</template>
<script setup>
import { appendRichMedia } from '../../utils/media-source.js'
import MediaSourcePicker from '../../components/MediaSourcePicker.vue'
import { ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import BrandDescriptionEditor from '../../components/BrandDescriptionEditor.vue'
import { getSessionAccountId, request, requireSession, uploadPhoto } from '../../utils/api.js'
const mediaPicker = ref(null)
const path = '/ops/v1/rules/rental'
const types = [{ code: 'vehicle', label: '普通租车' }, { code: 'special-offer', label: '特惠租车' }]
const index = ref(0), document = ref(null), selected = ref('')
const busy = ref(false), editing = ref(false), error = ref('')
let owner = '', baseline = '', revision = 0
function accept(data) {
  document.value = data
  baseline = JSON.stringify(data)
}
async function load() {
  const current = ++revision
  document.value = null
  selected.value = ''; editing.value = false; error.value = ''
  if (!requireSession()) return
  owner = getSessionAccountId()
  busy.value = true
  try {
    const data = await request(path, { data: { productType: types[index.value].code } })
    if (current === revision && owner === getSessionAccountId()) accept(data)
  } catch (cause) { if (current === revision) error.value = cause.message }
  finally { if (current === revision) busy.value = false }
}
async function confirm(content) {
  return new Promise(resolve => uni.showModal({ title: '请确认', content, success: result => resolve(result.confirm), fail: () => resolve(false) }))
}
async function refresh() {
  if (document.value && JSON.stringify(document.value) !== baseline && !await confirm('刷新会放弃本次修改，是否继续？')) return
  await load()
}
async function switchType(event) {
  const next = Number(event.detail.value)
  if (next === index.value || (document.value && JSON.stringify(document.value) !== baseline && !await confirm('切换产品会放弃本次修改，是否继续？'))) return
  index.value = next
  await load()
}
function add() {
  const id = `section-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  document.value.sections.push({ id, title: '', items: [], images: [], richContent: { schema: 'daodaorv.rich-content', version: 1, nodes: [], assets: [] } })
  selected.value = id
}
async function remove(i) {
  if (await confirm('确定移除这篇须知吗？保存后生效。')) document.value.sections.splice(i, 1)
}
async function save() {
  if (busy.value || editing.value || !requireSession()) return
  if (!document.value.version || document.value.sections.some(section => !section.title)) { error.value = '请填写版本号和每篇须知的标题'; return }
  busy.value = true; error.value = ''
  const current = revision
  try {
    const saved = await request(path, { method: 'PUT', data: document.value })
    if (current !== revision || owner !== getSessionAccountId()) return
    accept(saved)
    uni.showToast({ title: '已保存', icon: 'success' })
  } catch (cause) { if (current === revision) error.value = cause.message }
  finally { if (current === revision) busy.value = false }
}
async function appendMedia(section, kind, position) {
  if (busy.value || !requireSession()) return
  const current = revision
  busy.value = true; error.value = ''
  try {
    const source = await mediaPicker.value.choose(kind, section.title)
    if (!source || current !== revision || owner !== getSessionAccountId()) return
    const purpose = kind === 'image' ? 'gallery' : 'video'
    const asset = source.asset || await uploadPhoto(path + '/assets/draft?purpose=' + purpose, source.file, '须知媒体上传失败，请重试')
    if (current === revision && owner === getSessionAccountId()) appendRichMedia(section.richContent, kind, asset, position)
  } catch (cause) { if (current === revision && !String(cause.errMsg || '').includes('cancel')) error.value = cause.message || '选择媒体失败，请重试' }
  finally { if (current === revision) busy.value = false }
}
onLoad(load)
onShow(() => { if (owner !== getSessionAccountId()) load() })
</script>

<style scoped>
.field {
  box-sizing: border-box;
  min-height: 96rpx;
  width: 100%;
  margin: 16rpx 0;
  padding: 20rpx;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
  color: var(--dd-ink);
}

input.field:focus {
  border-color: var(--dd-orange-600);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin: 16rpx 0;
}

.direction-b-screen .action-secondary {
  border-color: var(--dd-nav);
}

.direction-b-screen .actions .action[size="mini"] {
  font-size: var(--dd-mobile-support);
}

.direction-b-screen .action[disabled] {
  border-color: var(--dd-line);
}

.body-editor {
  padding-top: 16rpx;
  border-top: 1px solid var(--dd-line-soft);
}

.direction-b-screen .action-danger {
  border-color: var(--dd-danger);
  color: var(--dd-danger);
}

.direction-b-screen .action-danger[disabled] {
  border-color: var(--dd-line);
  color: var(--dd-text-secondary);
}

.form-actions .action {
  flex: 1 1 auto;
}
</style>

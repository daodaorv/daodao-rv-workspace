<template>
  <view :class="{ 'rental-rules-editor': rentalRulesTheme }">
    <view class="editor-title">{{ title }}</view>
    <view v-for="(node, index) in document.nodes" :key="index" class="block">
      <text v-if="node.type === 'text'">{{ node.text }}</text>
      <image v-else-if="node.type === 'image'" mode="widthFix" :src="assetUrl(node.assetId)" />
      <video v-else-if="node.type === 'video'" :src="assetUrl(node.assetId)" :poster="assetUrl(node.posterAssetId)" />
      <rich-text v-else :nodes="node.html" />
      <button v-if="editable(node)" size="mini" @tap="open(index)">编辑此段</button>
      <button v-if="removable" size="mini" :disabled="active >= 0" @tap="remove(index)">移除此段</button>
      <button v-if="index > 0" size="mini" @tap="moveUp(index)">上移</button>
    </view>
    <view v-if="active < 0" class="media-insert">
      <picker v-if="document.nodes.length" :range="positions" :disabled="mediaBusy" :value="mediaPosition" @change="mediaPosition = Number($event.detail.value)"><view>插入位置 · {{ positions[mediaPosition] || positions[0] }} ▾</view></picker>
      <button size="mini" :disabled="mediaBusy || document.nodes.length >= 500" @tap="insertMedia('image')">插入图片</button>
      <button size="mini" :disabled="mediaBusy || document.nodes.length >= 500" @tap="insertMedia('video')">插入视频</button>
    </view>
    <button size="mini" :disabled="document.nodes.length >= 500" @tap="open(document.nodes.length)">添加段落</button>
    <view v-if="active >= 0" :key="generation" class="block">
      <button v-for="format in formats" :key="format.label" size="mini" @tap="editor?.format(format.name, format.value)">{{ format.label }}</button>
      <editor id="brandParagraphEditor" class="editor" :placeholder="`输入${title}`" @ready="ready" @input="change" />
      <button size="mini" :disabled="!changed" @tap="apply">应用段落</button>
      <button size="mini" @tap="close">取消段落编辑</button>
    </view>
  </view>
</template>
<script setup>
import { computed, getCurrentInstance, ref, shallowRef } from 'vue'
const props = defineProps({ document: { type: Object, required: true }, title: { type: String, default: '车辆详情' }, removable: Boolean, mediaBusy: Boolean, rentalRulesTheme: Boolean })
const emit = defineEmits(['update', 'editing', 'insert-media'])
const instance = getCurrentInstance()
const active = ref(-1)
const mediaPosition = ref(0)
const positions = computed(() => ['正文末尾', ...props.document.nodes.map((_, i) => '第 ' + (i + 1) + ' 段之前')])
function insertMedia(kind) {
  const position = mediaPosition.value > 0 && mediaPosition.value <= props.document.nodes.length ? mediaPosition.value - 1 : props.document.nodes.length
  emit('insert-media', { kind, position })
}
const generation = ref(0)
const changed = ref(false)
const editor = shallowRef(null)
let html = ''
let initialized = false
const formats = [ { label: '加粗', name: 'bold' }, { label: '斜体', name: 'italic' }, { label: '标题', name: 'header', value: 'H2' }, { label: '居中', name: 'align', value: 'center' }, { label: '项目列表', name: 'list', value: 'bullet' } ]
function assetUrl(id) { return props.document.assets.find(asset => asset.assetId === id)?.url || '' }
function editable(node) { return node.type === 'text' || (typeof node.html === 'string' && !/<(?:img|video|audio|source)\b/i.test(node.html)) }
function open(index) {
  if (active.value >= 0) return
  active.value = index
  generation.value++
  changed.value = false
  initialized = false
  emit('editing', true)
}
function ready() {
  const version = generation.value
  uni.createSelectorQuery().in(instance.proxy).select('#brandParagraphEditor').context(result => {
    if (generation.value !== version || active.value < 0 || !result?.context) return
    editor.value = result.context
    const node = props.document.nodes[active.value]
    const source = node?.type === 'text' ? node.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') : node?.html || ''
    editor.value.setContents({ html: source, success: () => { if (generation.value === version) initialized = true } })
  }).exec()
}
function change(event) { if (initialized) { html = event.detail.html; changed.value = true } }
function close() { generation.value++; active.value = -1; editor.value = null; initialized = false; emit('editing', false) }
function apply() {
  if (!changed.value || active.value < 0) return
  const nodes = [...props.document.nodes]
  const type = /^<h[1-6]\b/i.test(html) ? 'heading' : /^<[uo]l\b/i.test(html) ? 'list' : /^<blockquote\b/i.test(html) ? 'blockquote' : 'paragraph'
  nodes.splice(active.value, 1, { type, html })
  emit('update', { ...props.document, nodes })
  close()
}
function remove(index) {
  const nodes = props.document.nodes.filter((_, i) => i !== index)
  const references = new Set(nodes.flatMap(node => [node.assetId, node.posterAssetId]).filter(Boolean))
  const removed = props.document.nodes[index]
  const candidates = new Set([removed.assetId, removed.posterAssetId].filter(Boolean))
  const assets = props.document.assets.filter(asset => !candidates.has(asset.assetId) || references.has(asset.assetId))
  emit('update', { ...props.document, nodes, assets })
}
function moveUp(index) {
  if (active.value >= 0) return
  const nodes = [...props.document.nodes]
  nodes.splice(index - 1, 0, nodes.splice(index, 1)[0])
  emit('update', { ...props.document, nodes })
}
</script>
<style scoped>
.block { padding: 16rpx 0; }
.editor { min-height: 180rpx; border: 1px solid #c6cbd1; }

.rental-rules-editor .editor-title {
  color: var(--dd-nav);
  font-weight: 700;
}
.rental-rules-editor .block {
  border-top: 1px solid var(--dd-line-soft);
}
.rental-rules-editor .editor {
  margin: 12rpx 0;
  border-color: var(--dd-line);
  border-radius: var(--dd-radius);
}
.rental-rules-editor button {
  min-height: 88rpx;
  margin: 4rpx 12rpx 4rpx 0;
  padding: 12rpx 20rpx;
  border: 1px solid var(--dd-nav);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
  color: var(--dd-nav);
  font-size: var(--dd-mobile-support);
  line-height: var(--dd-leading-body);
}
.rental-rules-editor button::after { border: 0; }
.rental-rules-editor button[disabled] {
  border-color: var(--dd-line);
  background: var(--dd-line-soft);
  color: var(--dd-text-secondary);
}
</style>

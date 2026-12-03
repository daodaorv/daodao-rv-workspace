<template>
  <view class="operation-panel">
    <view class="section-title">请车主或授权人在框内签名</view>
    <canvas id="hosting-signature" canvas-id="hosting-signature" class="pad" :disable-scroll="true"
      @touchstart="start" @touchmove.stop.prevent="move" @touchend="end" @touchcancel="clear" />
    <view class="operation-actions">
      <button class="action" size="mini" :disabled="disabled || saving" @tap="clear">清除重写</button>
      <button class="action" size="mini" :disabled="disabled || saving || !hasInk" @tap="save">保存签名</button>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
  </view>
</template>

<script setup>
import { getCurrentInstance, onMounted, ref } from 'vue'
const props = defineProps({ disabled: Boolean })
const emit = defineEmits(['ready'])
const instance = getCurrentInstance()
const hasInk = ref(false)
const saving = ref(false)
const error = ref('')
let context
let previous
let bounds
onMounted(() => {
  uni.createSelectorQuery().in(instance.proxy).select('#hosting-signature').boundingClientRect(rect => {
    if (!rect) return
    bounds = rect
    context = uni.createCanvasContext('hosting-signature', instance.proxy)
    clear()
  }).exec()
})
function clear() {
  if (!context || props.disabled || saving.value) return
  context.setFillStyle('#ffffff')
  context.fillRect(0, 0, bounds.width, bounds.height)
  context.setStrokeStyle('#182b23')
  context.setLineWidth(3)
  context.setLineCap('round')
  context.draw()
  previous = null
  hasInk.value = false
  error.value = ''
}
function start(event) {
  if (context && !props.disabled && !saving.value) previous = event.touches[0]
}
function move(event) {
  if (!previous || props.disabled || saving.value) return
  const point = event.touches[0]
  if (!point || (point.x === previous.x && point.y === previous.y)) return
  context.beginPath()
  context.moveTo(previous.x, previous.y)
  context.lineTo(point.x, point.y)
  context.stroke()
  context.draw(true)
  hasInk.value = true
  previous = point
}
function end() { previous = null }
function save() {
  if (!hasInk.value || props.disabled || saving.value) return
  saving.value = true
  error.value = ''
  context.draw(true, () => uni.canvasToTempFilePath({
    canvasId: 'hosting-signature',
    success: result => emit('ready', result.tempFilePath),
    fail: () => { error.value = '签名图片生成失败，请重试' },
    complete: () => { saving.value = false },
  }, instance.proxy))
}
</script>

<style scoped>
.pad { width: 100%; height: 220px; background: var(--dd-surface); border: 1px solid var(--dd-line); border-radius: var(--dd-radius); }
</style>
<style scoped src="../styles/operations-direction-b.css"></style>

<template>
  <view class="media-panel">
    <label>
      上传目录
      <input v-model.trim="directory" placeholder="例如 营地/夏季" />
    </label>
    <view class="media-panel__actions">
      <button class="media-button" :disabled="busy" size="mini" @tap="pick(false)">选择照片和视频</button>
      <button class="media-button" :disabled="busy" size="mini" @tap="pick(true)">从聊天文件选择</button>
    </view>
    <view v-for="file in files" :key="file.path" class="media-panel__item">
      <label>
        相对文件路径
        <input v-model.trim="file.name" :disabled="busy || file.done" />
      </label>
      <text>{{ file.status }}</text>
    </view>
    <button class="media-button media-button--primary" v-if="files.length" :disabled="busy" @tap="upload">
      上传未完成文件
    </button>
    <view v-if="message">{{ message }}</view>
  </view>
</template>

<script setup>
import { onUnmounted, ref } from 'vue'
import { getSessionAccountId, uploadPhoto } from '../utils/api.js'
const emit = defineEmits(['uploaded'])
const directory = ref(''), files = ref([]), busy = ref(false), message = ref('')
let alive = true
onUnmounted(() => { alive = false })
async function pick(chat) {
  if (busy.value) return
  try {
    const selected = await new Promise((resolve, reject) => {
      const callbacks = { count: 9, success: resolve, fail: reject }
      if (chat) wx.chooseMessageFile({ ...callbacks, type: 'all' })
      else wx.chooseMedia({ ...callbacks, mediaType: ['image', 'video'], sourceType: ['album','camera'] })
    })
    for (const file of selected.tempFiles) {
      const path = file.tempFilePath || file.path
      if (!path || files.value.some(item => item.path === path)) continue
      files.value.push({ path, name: file.name || path.split('/').pop(), status: '等待上传', done: false })
    }
  } catch (cause) { if (!String(cause.errMsg).includes('cancel')) message.value = '文件选择失败，请重试' }
}
async function upload() {
  if (busy.value) return
  busy.value = true; message.value = ''
  const account = getSessionAccountId()
  try {
    for (const file of files.value.filter(item => !item.done)) {
      if (!alive || !account || account !== getSessionAccountId()) break
      const relativePath = [directory.value, file.name].filter(Boolean).join('/')
      if (!file.name || !/\.(jpe?g|png|webp|mp4|mov)$/i.test(file.name) || /(^|\/)\.\.(\/|$)|^\/|\\/.test(relativePath)) { file.status = '请核对目录与文件扩展名'; continue }
      file.status = '上传中'
      try { await uploadPhoto('/ops/v1/media-library/assets/upload', file.path, '上传失败，请核对文件格式、大小和网络', { relativePath }); file.done = true; file.status = '已上传' }
      catch (cause) { file.status = cause.message || '上传失败' }
    }
    if (alive) { message.value = `已上传 ${files.value.filter(file => file.done).length} / ${files.value.length} 个文件`; emit('uploaded') }
  } finally { busy.value = false }
}
</script>

<style scoped src="./media-library-panel.css"></style>

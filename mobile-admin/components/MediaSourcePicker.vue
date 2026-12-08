<template>
  <view v-if="visible" class="media-mask" @tap.self="cancel">
    <view class="media-sheet">
      <view class="media-heading"><text>选择{{ kind === 'video' ? '视频' : '图片' }}</text><button size="mini" @tap="cancel">取消</button></view>
      <picker :range="folders" range-key="name" :value="folderIndex" @change="changeFolder"><view class="media-field">目录 · {{ folders[folderIndex]?.name || '全部素材' }} ▾</view></picker>
      <view class="media-search"><input v-model.trim="keyword" placeholder="搜索素材名称" confirm-type="search" @confirm="load(1)" /><button size="mini" @tap="load(1)">搜索</button></view>
      <view v-if="videoUrl"><video :src="videoUrl" controls /><button size="mini" @tap="videoUrl = ''">关闭预览</button></view>
      <scroll-view scroll-y class="media-list">
        <view v-for="asset in assets" :key="asset.id" class="media-item" @tap="select(asset)">
          <image v-if="kind === 'image'" :src="asset.url" mode="aspectFill" lazy-load /><text v-else class="media-video">视频</text><text>{{ asset.filename }}</text><button size="mini" @tap.stop="preview(asset)">预览</button>
        </view>
        <view v-if="error" class="media-message">{{ error }}<button size="mini" @tap="retry">重试</button></view>
        <view v-else-if="loading" class="media-message">正在读取素材</view>
        <view v-else-if="!assets.length" class="media-message">当前目录暂无匹配素材</view>
        <button v-if="!error && !loading && page < pages" size="mini" @tap="load(page + 1)">加载更多</button>
      </scroll-view>
    </view>
  </view>
</template>
<script setup>
import { onUnmounted, ref } from 'vue'
import { getSessionAccountId, request } from '../utils/api.js'
const videoUrl = ref('')
const visible = ref(false), kind = ref('image'), folders = ref([]), folderIndex = ref(0), keyword = ref('')
const assets = ref([]), loading = ref(false), error = ref(''), page = ref(0), pages = ref(0)
let owner, sequence = 0, finish, folderName = '', initialized = false
function cancel() { videoUrl.value = ''; finish?.(null); finish = undefined; visible.value = false; sequence++ }
onUnmounted(cancel)
async function choose(type = 'image', preferred = '') {
  cancel()
  const opening = sequence
  const actor = getSessionAccountId()
  if (!actor) return null
  const source = await new Promise((resolve, reject) => uni.showActionSheet({ itemList: ['从手机上传', '从素材库选择'], success: res => resolve(res.tapIndex), fail: err => /cancel/i.test(err.errMsg) ? resolve(null) : reject(err) }))
  if (source === null || opening !== sequence || getSessionAccountId() !== actor) return null
  if (source === 0) {
    const file = await new Promise((resolve, reject) => {
      const fail = err => /cancel/i.test(err.errMsg) ? resolve(null) : reject(err)
      if (type === 'video') uni.chooseVideo({ sourceType: ['album', 'camera'], success: res => resolve(res.tempFilePath), fail })
      else uni.chooseImage({ count: 1, sourceType: ['album', 'camera'], success: res => resolve(res.tempFilePaths[0]), fail })
    })
    return file && opening === sequence && getSessionAccountId() === actor ? { file } : null
  }
  owner = actor; kind.value = type; folderName = preferred; initialized = false
  folders.value = [{ id: '', name: '全部素材' }]; folderIndex.value = 0; keyword.value = ''; assets.value = []; page.value = 0; pages.value = 0
  visible.value = true
  const picked = new Promise(resolve => { finish = resolve })
  void load(1)
  return picked
}
function changeFolder(event) { folderIndex.value = Number(event.detail.value); load(1) }
function retry() { load(assets.value.length ? page.value + 1 : 1) }
async function load(number) {
  if (!visible.value || owner !== getSessionAccountId()) { cancel(); return }
  const token = ++sequence
  loading.value = true; error.value = ''
  if (number === 1) { assets.value = []; page.value = 0; pages.value = 0 }
  const current = () => visible.value && token === sequence && owner === getSessionAccountId()
  try {
    if (!initialized) {
      const options = await request('/ops/v1/media-library/folders', { data: { selectable: 'true' } })
      if (!current()) return
      folders.value = [{ id: '', name: '全部素材' }, ...options]; folderIndex.value = Math.max(0, folders.value.findIndex(item => item.name === folderName)); initialized = true
    }
    const folderId = folders.value[folderIndex.value]?.id
    const result = await request('/ops/v1/media-library/assets', { data: { selectable: 'true', mediaType: kind.value, visibility: 'public', page: number, pageSize: 24, ...(folderId ? { folderId } : {}), ...(keyword.value ? { keyword: keyword.value } : {}) } })
    if (!current()) return
    assets.value = [...assets.value, ...result.items.filter(item => item.mimeType?.startsWith(kind.value + '/'))]; page.value = number; pages.value = result.pagination.pages
  } catch (cause) { if (current()) error.value = cause.message || '读取素材失败' }
  finally { if (current()) loading.value = false }
}
function preview(asset) {
  if (owner !== getSessionAccountId()) { cancel(); return }
  if (kind.value === 'image') { uni.previewImage({ urls: [asset.url] }); return }
  videoUrl.value = asset.url
}
function select(asset) {
  if (loading.value) return
  if (owner === getSessionAccountId()) { finish?.({ asset }); finish = undefined }
  cancel()
}
defineExpose({ choose })
</script>
<style scoped>
.media-mask { position: fixed; inset: 0; z-index: 100; display: flex; align-items: flex-end; background: rgba(0,0,0,.42); }
.media-sheet { box-sizing: border-box; width: 100%; padding: 28rpx 28rpx calc(24rpx + env(safe-area-inset-bottom)); background: #fff; border-radius: 24rpx 24rpx 0 0; color: #16454b; }
.media-heading,.media-search,.media-item { display: flex; align-items: center; gap: 16rpx; }
.media-heading { justify-content: space-between; font-weight: bold; }
.media-heading button,.media-search button { margin: 0; }
.media-field,.media-search { margin: 16rpx 0; padding: 12rpx; border: 1px solid #c3d4d3; border-radius: 8rpx; }
.media-search input { flex: 1; }
.media-list { height: 52vh; }
.media-item { min-height: 80rpx; border-bottom: 1px solid #dce5e4; overflow-wrap: anywhere; }
.media-item button { margin-left: auto; flex-shrink: 0; }
.media-item image,.media-video { width: 80rpx; height: 72rpx; flex-shrink: 0; }
.media-video,.media-message { padding: 12rpx; }
</style>

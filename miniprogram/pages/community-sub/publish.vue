<template>
  <view class="publish-page" :style="navigationStyle">
    <view class="custom-navbar" :class="{ 'native-actions': nativeNavigation }">
      <view class="navbar-content">
        <view class="navbar-left" aria-label="取消发布" @click="handleCancel">
          <text v-if="nativeNavigation">取消</text>
          <u-icon v-else name="close" size="24" color="#333333" />
        </view>
        <view v-if="!nativeNavigation" class="navbar-title">发布内容</view>
      </view>
    </view>

    <view v-if="pageReady" class="page-content">
      <view class="type-section">
        <view class="section-title">选择类型</view>
        <view class="type-list">
          <view
            v-for="type in postTypes"
            :key="type.value"
            class="type-item"
            :class="{ active: formData.type === type.value }"
            @click="selectType(type.value)"
          >
            <u-icon :name="type.icon" size="24" :color="formData.type === type.value ? '#FF8A1F' : '#999999'" />
            <text class="type-name">{{ type.label }}</text>
          </view>
        </view>
      </view>

      <view class="title-section">
        <textarea
          v-model="formData.title"
          class="title-input"
          placeholder="请输入标题（必填）"
          maxlength="50"
          :auto-height="true"
        />
        <view class="char-count">{{ formData.title.length }}/50</view>
      </view>

      <view class="content-section">
        <textarea
          v-model="formData.content"
          class="content-input"
          placeholder="分享你的房车旅行故事..."
          maxlength="5000"
          :auto-height="true"
        />
        <view class="char-count">{{ formData.content.length }}/5000</view>
      </view>

      <view class="image-section">
        <view class="section-title">添加图片（最多 9 张）</view>
        <view class="image-list">
          <view v-for="(image, index) in images" :key="image.assetId" class="image-item">
            <image :src="image.url" class="image" mode="aspectFill" />
            <view class="image-delete" @click="deleteImage(index)">
              <u-icon name="close" size="16" color="#FFFFFF" />
            </view>
          </view>
          <view v-if="images.length < 9" class="image-upload" @click="chooseImage">
            <u-icon name="camera" size="32" color="#CCCCCC" />
            <text class="upload-text">上传图片</text>
          </view>
        </view>
      </view>

      <view class="tag-section">
        <view class="section-title">添加标签（最多 5 个）</view>
        <view class="tag-input-wrapper">
          <input v-model="tagInput" class="tag-input" placeholder="输入标签后按完成添加" @confirm="addTag" />
        </view>
        <view v-if="formData.tags.length > 0" class="tag-list">
          <view v-for="(tag, index) in formData.tags" :key="tag" class="tag-item">
            <text class="tag-text">{{ tag }}</text>
            <view class="tag-delete" @click="deleteTag(index)">
              <u-icon name="close" size="12" color="#FF8A1F" />
            </view>
          </view>
        </view>
        <view class="tag-suggestions">
          <text class="suggestion-title">推荐标签：</text>
          <view
            v-for="tag in suggestedTags"
            :key="tag"
            class="suggestion-tag"
            @click="addSuggestedTag(tag)"
          >
            {{ tag }}
          </view>
        </view>
      </view>

      <view class="location-section" @click="chooseLocation">
        <view class="section-title">添加位置（可选）</view>
        <view class="location-display">
          <u-icon name="map-fill" size="20" color="#999999" />
          <text class="location-text">{{ formData.location || '点击添加位置' }}</text>
          <u-icon name="arrow-right" size="16" color="#CCCCCC" />
        </view>
      </view>

      <view class="notice-section">
        <view class="notice-title">
          <u-icon name="info" size="16" color="#FF8A1F" />
          <text>发布须知</text>
        </view>
        <view class="notice-content">
          <text>1. 审核中的内容暂不公开，检测通过后自动公开。</text>
          <text>2. 请在网络稳定时上传图片。</text>
          <text>3. 请勿发布违法违规、营销灌水或侵权内容。</text>
        </view>
      </view>
    </view>

    <view v-if="pageReady" class="bottom-bar">
      <view class="publish-button" :class="{ disabled: !canPublish || isPublishing || uploading }" @click="handlePublish">
        {{ isPublishing ? '提交中...' : '提交发布' }}
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { useNavigationBar } from '@/utils/use-navigation-bar'
import { computed, ref } from 'vue'
import { onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import { bindCommunityWechat, createCommunityUploadSession, createPost, isCommunityBindingRequired, PostType, uploadImage, type CreatePostParams } from '@/api/community'
import { AUTH_SESSION_CLEARED_EVENT } from '@/utils/auth-session'
import { readCommunityViewerKey } from '@/utils/community-comment-likes'
import { logger } from '@/utils/logger'
import { richContentFromPlainText } from '@/utils/rich-content'

const { style: navigationStyle, native: nativeNavigation } = useNavigationBar()

const pageReady = ref(false)
const isPublishing = ref(false)
const tagInput = ref('')
const uploadSessionId = ref('')

let routeParams: Record<string, string | undefined> = {}

type CommunityDraftForm = Pick<CreatePostParams, 'type' | 'title' | 'tags' | 'location' | 'relatedProduct'> & { content: string }

const emptyDraft = (): CommunityDraftForm => ({
  type: PostType.GUIDE,
  title: '',
  content: '',
  tags: [],
  location: '',
  relatedProduct: undefined
})

const formData = ref(emptyDraft())
const images = ref<Array<{ url: string; assetId: string }>>([])
const uploading = ref(false)
let viewer = readCommunityViewerKey()
let revision = 0

function syncViewer() {
  const next = readCommunityViewerKey()
  if (viewer === next) return
  viewer = next
  revision++
  pageReady.value = Boolean(next)
  formData.value = emptyDraft()
  images.value = []
  tagInput.value = ''
  uploadSessionId.value = ''
  if (uploading.value || isPublishing.value) uni.hideLoading()
  isPublishing.value = false
  uploading.value = false
}

function captureViewer() {
  const active = revision
  return () => active === revision && viewer === readCommunityViewerKey()
}

const postTypes = [
  { value: PostType.GUIDE, label: '攻略', icon: 'map' },
  { value: PostType.EXPERIENCE, label: '体验', icon: 'heart' },
  { value: PostType.ACTIVITY, label: '活动', icon: 'pushpin' },
  { value: PostType.QA, label: '问答', icon: 'question-circle' }
]

const suggestedTags = ['房车旅行', '自驾游', '露营', '川西', '新疆', '西藏', '海南', '云南']

const canPublish = computed(() => formData.value.title.trim() !== '' && formData.value.content.trim() !== '')

function buildRedirectUrl(path: string, params: Record<string, string | undefined>) {
  const query = Object.entries(params)
    .filter(([, value]) => typeof value === 'string' && value !== '')
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value as string)}`)
    .join('&')

  return query ? `${path}?${query}` : path
}

function hasToken() {
  const token = uni.getStorageSync('token')
  return typeof token === 'string' && token.length > 0
}

function ensureAuth() {
  if (hasToken()) {
    pageReady.value = true
    return true
  }

  pageReady.value = false
  uni.navigateTo({
    url: `/pages/auth/login?redirect=${encodeURIComponent(buildRedirectUrl('/pages/community-sub/publish', routeParams))}`
  })
  return false
}

function selectType(type: PostType) {
  formData.value.type = type
}

async function chooseImage() {
  syncViewer()
  if (uploading.value || isPublishing.value || !ensureAuth()) return
  const current = captureViewer()
  const remainingCount = 9 - images.value.length
  if (remainingCount <= 0) {
    return
  }

  uploading.value = true
  uni.chooseImage({
    fail: () => { if (current()) uploading.value = false },
    count: remainingCount,
    sizeType: ['compressed'],
    sourceType: ['album', 'camera'],
    success: async (res) => {
      const tempFilePaths = Array.isArray(res.tempFilePaths) ? res.tempFilePaths : []
      if (!current()) return
      if (tempFilePaths.length === 0) {
        uploading.value = false
        return
      }

      uni.showLoading({ title: '上传中...' })
      try {
        if (!uploadSessionId.value) {
          const session = await createCommunityUploadSession()
          if (!current()) return
          if (!session.sessionId) throw new Error('未获取到上传会话')
          uploadSessionId.value = session.sessionId
        }
        const sessionId = uploadSessionId.value
        const uploaded = await Promise.all(tempFilePaths.map((filePath) => uploadImage(filePath, sessionId)))
        if (!current()) return
        images.value.push(...uploaded)
        uni.showToast({
          title: '上传成功',
          icon: 'success'
        })
      } catch (error) {
        if (!current()) return
        logger.error('社区图片上传失败', error)
        uni.showToast({
          title: '上传失败',
          icon: 'none'
        })
      } finally {
        if (current()) {
          uploading.value = false
          uni.hideLoading()
        }
      }
    }
  })
}

function deleteImage(index: number) {
  if (isPublishing.value || uploading.value) return
  const current = captureViewer()
  const target = images.value[index]
  uni.showModal({
    title: '提示',
    content: '确定删除这张图片吗？',
    success: (res) => {
      if (res.confirm && current() && !isPublishing.value && images.value[index] === target) {
        images.value.splice(index, 1)
      }
    }
  })
}

function addTag() {
  const tag = tagInput.value.trim()
  if (!tag) {
    return
  }

  if (formData.value.tags.length >= 5) {
    uni.showToast({
      title: '最多添加 5 个标签',
      icon: 'none'
    })
    return
  }

  if (formData.value.tags.includes(tag)) {
    uni.showToast({
      title: '标签已存在',
      icon: 'none'
    })
    return
  }

  formData.value.tags.push(tag)
  tagInput.value = ''
}

function addSuggestedTag(tag: string) {
  tagInput.value = tag
  addTag()
}

function deleteTag(index: number) {
  formData.value.tags.splice(index, 1)
}

function chooseLocation() {
  const current = captureViewer()
  uni.chooseLocation({
    success: (res) => {
      if (current()) formData.value.location = res.name || res.address
    }
  })
}

function handleCancel() {
  if (isPublishing.value || uploading.value) return
  const current = captureViewer()
  if (formData.value.title || formData.value.content || images.value.length > 0) {
    uni.showModal({
      title: '提示',
      content: '确定放弃本次发布吗？',
      success: (res) => {
        if (res.confirm && current()) {
          uni.navigateBack()
        }
      }
    })
    return
  }

  uni.navigateBack()
}

async function handlePublish() {
  syncViewer()
  if (!ensureAuth() || isPublishing.value || uploading.value) return
  if (!canPublish.value) {
    uni.showToast({
      title: '请填写标题和内容',
      icon: 'none'
    })
    return
  }

  if (images.value.length && !uploadSessionId.value) {
    uni.showToast({ title: '请重新上传图片', icon: 'none' })
    return
  }

  const current = captureViewer()
  isPublishing.value = true
  let navigating = false
  uni.showLoading({ title: '提交中...' })

  try {
    const created = await createPost({
      type: formData.value.type,
      title: formData.value.title.trim(),
      richContent: richContentFromPlainText(formData.value.content),
      tags: formData.value.tags.slice(0, 5),
      imageAssetIds: images.value.map(({ assetId }) => assetId),
      location: formData.value.location,
      relatedProduct: formData.value.relatedProduct,
      ...(images.value.length ? { uploadSessionId: uploadSessionId.value } : {})
    })

    if (!current()) return
    uni.hideLoading()
    if (created.status === 'PUBLISHED') {
      uni.showToast({ title: '已公开发布', icon: 'success' })
    } else if (created.status === 'PENDING') {
      uni.showToast({ title: '内容审核中，通过后自动公开', icon: 'none' })
    } else {
      uni.showToast({ title: '内容未通过审核', icon: 'none' })
      return
    }
    navigating = true
    setTimeout(() => {
      if (!current()) return
      uni.redirectTo({
        url: `/pages/community-sub/detail?id=${encodeURIComponent(created.id)}`,
        fail: () => { if (current()) isPublishing.value = false }
      })
    }, 300)
  } catch (error) {
    if (!current()) return
    uni.hideLoading()
    if (isCommunityBindingRequired(error)) {
      const confirmed = await new Promise<boolean>((resolve) => {
        uni.showModal({
          title: '绑定微信账号',
          content: '请先绑定当前小程序微信账号',
          success: ({ confirm }) => resolve(confirm),
          fail: () => resolve(false)
        })
      })
      if (!confirmed || !current()) return
      try {
        await bindCommunityWechat()
        if (current()) uni.showToast({ title: '绑定成功，请重新提交', icon: 'none' })
      } catch {
        if (current()) uni.showToast({ title: '绑定失败，请重试', icon: 'none' })
      }
      return
    }
    logger.error('发布社区内容失败', error)
    uni.showToast({ title: '发布失败', icon: 'none' })
  } finally {
    if (current() && !navigating) isPublishing.value = false
  }
}

onLoad((options) => {
  routeParams = (options || {}) as Record<string, string | undefined>
  ensureAuth()
})

uni.$on(AUTH_SESSION_CLEARED_EVENT, syncViewer)
onShow(syncViewer)
onUnload(() => {
  revision++
  uni.$off(AUTH_SESSION_CLEARED_EVENT, syncViewer)
  if (uploading.value || isPublishing.value) uni.hideLoading()
})
</script>

<style lang="scss" scoped>
.publish-page {
  min-height: 100vh;
  background: $uni-bg-color;
  position: relative;
}

.custom-navbar {
  position: sticky;
  top: 0;
  left: 0;
  right: 0;
  background: #ffffff;
  border-bottom: 1rpx solid $uni-border-color-light;
  z-index: 1000;
}

.navbar-content {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: var(--navigation-row);
  padding: var(--navigation-top) max(16rpx, var(--navigation-right)) 0 max(16rpx, var(--navigation-left));
}

.navbar-left {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  min-height: 44px;
}

.native-actions .navbar-left { color: $dd-teal-700; }

.navbar-title {
  flex: 1;
  text-align: center;
  font-size: 32rpx;
  font-weight: 500;
  color: $uni-text-color;
}

.page-content {
  min-height: 100vh;
  padding-bottom: calc(120rpx + env(safe-area-inset-bottom));
}

.type-section,
.title-section,
.content-section,
.image-section,
.tag-section,
.location-section,
.product-section {
  background: #ffffff;
  padding: $uni-spacing-lg;
  margin: 0 $uni-spacing-md $uni-spacing-md;
  border: 1rpx solid $uni-border-color;
  border-radius: $uni-radius-lg;
}

.section-title {
  font-size: 28rpx;
  font-weight: 500;
  color: $uni-text-color;
  margin-bottom: $uni-spacing-md;
}

.type-list,
.product-types {
  display: flex;
  gap: $uni-spacing-md;
}

.type-item,
.product-type-item {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $uni-spacing-sm;
  padding: $uni-spacing-md 0;
  background: $uni-bg-color;
  border-radius: $uni-radius-md;
  border: 2rpx solid transparent;
}

.type-item.active,
.product-type-item.active {
  background: $uni-bg-color;
  border-color: $uni-color-primary;
}

.type-name,
.product-type-name {
  font-size: 24rpx;
  color: $uni-text-color-secondary;
}

.title-section,
.content-section {
  position: relative;
}

.title-input,
.content-input {
  width: 100%;
}

.title-input {
  font-size: 32rpx;
  font-weight: 500;
  color: $uni-text-color;
  line-height: 1.5;
  min-height: 80rpx;
}

.content-input {
  font-size: 28rpx;
  color: $uni-text-color-secondary;
  line-height: 1.8;
  min-height: 300rpx;
}

.char-count {
  position: absolute;
  right: $uni-spacing-lg;
  bottom: $uni-spacing-md;
  font-size: 24rpx;
  color: $uni-text-color-placeholder;
}

.image-list {
  display: flex;
  flex-wrap: wrap;
  gap: $uni-spacing-md;
}

.image-item {
  position: relative;
  width: 200rpx;
  height: 200rpx;
}

.image {
  width: 100%;
  height: 100%;
  border-radius: $uni-radius-sm;
}

.image-delete {
  position: absolute;
  top: $uni-spacing-xs;
  right: $uni-spacing-xs;
  width: 40rpx;
  height: 40rpx;
  background: rgba(0, 0, 0, 0.5);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.image-upload {
  width: 200rpx;
  height: 200rpx;
  background: $uni-bg-color;
  border: 2rpx dashed $uni-border-color-light;
  border-radius: $uni-radius-sm;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: $uni-spacing-sm;
}

.upload-text {
  font-size: 24rpx;
  color: $uni-text-color-placeholder;
}

.tag-input {
  display: block;
  width: auto;
  height: 80rpx;
  padding: 0 $uni-spacing-md;
  background: $uni-bg-color;
  border-radius: $uni-radius-sm;
  font-size: 28rpx;
  color: $uni-text-color;
}

.tag-list,
.tag-suggestions {
  display: flex;
  flex-wrap: wrap;
  gap: $uni-spacing-md;
  margin-top: $uni-spacing-md;
}

.tag-item {
  display: flex;
  align-items: center;
  gap: $uni-spacing-xs;
  padding: $uni-spacing-xs $uni-spacing-md;
  background: $uni-bg-color;
  border: 1rpx solid $uni-color-primary;
  border-radius: 32rpx;
}

.tag-text {
  font-size: 24rpx;
  color: $uni-color-primary;
}

.suggestion-title {
  font-size: 24rpx;
  color: $uni-text-color-placeholder;
}

.suggestion-tag {
  padding: $uni-spacing-xs $uni-spacing-md;
  background: $uni-bg-color;
  border-radius: 32rpx;
  font-size: 24rpx;
  color: $uni-text-color-secondary;
}

.location-display,
.selector-display {
  display: flex;
  align-items: center;
  gap: $uni-spacing-sm;
  padding: $uni-spacing-md;
  background: $uni-bg-color;
  border-radius: $uni-radius-sm;
}

.location-text,
.selector-text {
  flex: 1;
  font-size: 28rpx;
  color: $uni-text-color-secondary;
}

.section-desc {
  font-size: 24rpx;
  color: $uni-text-color-placeholder;
  margin-bottom: $uni-spacing-md;
}

.product-selector {
  margin-top: $uni-spacing-md;
}

.selected-product {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: $uni-spacing-md;
  background: $uni-bg-color;
  border: 1rpx solid $uni-color-primary;
  border-radius: $uni-radius-md;
  margin-top: $uni-spacing-md;
}

.product-info {
  display: flex;
  align-items: center;
  gap: $uni-spacing-md;
  flex: 1;
}

.product-image {
  width: 100rpx;
  height: 100rpx;
  border-radius: $uni-radius-sm;
}

.product-details {
  display: flex;
  flex-direction: column;
  gap: $uni-spacing-xs;
}

.product-name {
  font-size: 28rpx;
  font-weight: 500;
  color: $uni-text-color;
}

.product-price {
  font-size: 24rpx;
  color: $uni-color-primary;
}

.notice-section {
  background: #ffffff;
  padding: $uni-spacing-lg;
  margin: 0 $uni-spacing-lg;
  border-radius: $uni-radius-md;
}

.notice-title {
  display: flex;
  align-items: center;
  gap: $uni-spacing-xs;
  margin-bottom: $uni-spacing-md;
}

.notice-title text {
  font-size: 28rpx;
  font-weight: 500;
  color: $uni-text-color;
}

.notice-content {
  display: flex;
  flex-direction: column;
  gap: $uni-spacing-sm;
}

.notice-content text {
  font-size: 24rpx;
  color: $uni-text-color-placeholder;
  line-height: 1.6;
}

.bottom-bar {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  background: #ffffff;
  padding: $uni-spacing-md $uni-spacing-lg;
  padding-bottom: calc(#{$uni-spacing-md} + env(safe-area-inset-bottom));
  box-shadow: 0 -4rpx 16rpx rgba(0, 0, 0, 0.08);
  z-index: 999;
}

.publish-button {
  width: 100%;
  height: 88rpx;
  background: $uni-color-primary;
  color: var(--dd-action-primary-text);
  font-size: 32rpx;
  font-weight: 500;
  border-radius: $uni-radius-lg;
  display: flex;
  align-items: center;
  justify-content: center;
}
.publish-button:not([disabled]):hover,
.publish-button:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}

.publish-button.disabled {
  background: #cccccc;
  opacity: 0.6;
}
</style>

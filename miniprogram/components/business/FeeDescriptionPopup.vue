<template>
  <view v-if="fee" class="fee-mask" @tap="$emit('close')">
    <view class="fee-panel" role="dialog" aria-label="费用说明" @tap.stop>
      <view class="fee-heading"><text>{{ fee.name }} · 费用说明</text><button class="fee-close" @tap="$emit('close')">关闭</button></view>
      <scroll-view scroll-y class="fee-body">
        <view v-for="(block, index) in blocks" :key="index" class="fee-block">
          <rich-text v-if="block.type === 'html'" :nodes="block.content" />
          <text v-else-if="block.type === 'text'" class="fee-text">{{ block.content }}</text>
          <image v-else-if="block.type === 'image'" class="fee-image" :src="block.url" mode="widthFix" @tap="preview(block.url)" />
          <video v-else-if="block.type === 'video'" class="fee-video" :src="block.url" :poster="block.poster" controls :autoplay="false" />
        </view>
      </scroll-view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { feeDescriptionBlocks, type FeeDescription } from '@/utils/fee-description'

const props = defineProps<{ fee: FeeDescription | null }>()
defineEmits<{ close: [] }>()
const blocks = computed(() => props.fee ? feeDescriptionBlocks(props.fee) : [])
function preview(current: string) {
  uni.previewImage({ current, urls: blocks.value.flatMap(block => block.type === 'image' ? [block.url] : []) })
}
</script>

<style scoped>
.fee-mask { position: fixed; inset: 0; z-index: 11000; display: flex; align-items: flex-end; background: rgba(0,0,0,.45); }
.fee-panel { width: 100%; box-sizing: border-box; padding: 28rpx 32rpx calc(28rpx + env(safe-area-inset-bottom)); border-radius: 24rpx 24rpx 0 0; background: #fff; color: #20313c; }
.fee-heading { display: flex; justify-content: space-between; align-items: center; gap: 16rpx; margin-bottom: 16rpx; font-size: 32rpx; font-weight: 600; }
.fee-close { flex: none; margin: 0; padding: 6rpx 20rpx; border: 0; font-size: 28rpx; line-height: 2; }
.fee-body { max-height: 68vh; }
.fee-block { margin-bottom: 14rpx; font-size: 28rpx; line-height: 1.6; overflow-wrap: anywhere; }
.fee-text { white-space: pre-wrap; }
.fee-image, .fee-video { display: block; width: 100%; }
.fee-video { height: 380rpx; }
</style>

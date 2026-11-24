<template>
  <u-popup :show="show" mode="bottom" round="16" @close="close">
    <view class="sheet">
      <text class="heading">分享</text>
      <!-- #ifdef MP-WEIXIN -->
      <button open-type="share" @tap="close">分享给好友</button>
      <button v-if="poster" @tap="choose(0)">生成海报</button>
      <button v-if="link" @tap="choose(1)">复制链接</button>
      <!-- #endif -->
      <!-- #ifndef MP-WEIXIN -->
      <text>可通过小程序右上角菜单查看可用分享方式</text>
      <!-- #endif -->
      <button @tap="close">取消</button>
    </view>
  </u-popup>
</template>
<script setup lang="ts">
defineProps<{ show: boolean; poster?: boolean; link?: boolean }>()
const emit = defineEmits<{ (e: 'update:show', value: boolean): void; (e: 'select', index: number): void; (e: 'close'): void }>()
function choose(index: number) { emit('select', index); close() }
function close() { emit('update:show', false); emit('close') }
</script>
<style scoped>
.sheet { padding: 24rpx 32rpx; display: grid; gap: 14rpx; text-align: center; }
.heading { font-weight: 600; }
.sheet button { width: 100%; font-size: 30rpx; }
</style>

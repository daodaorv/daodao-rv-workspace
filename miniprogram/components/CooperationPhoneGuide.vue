<template>
  <view class="phone-guide">
    <text class="title">合作方功能需先绑定手机号</text>
    <text class="description">{{ description }}</text>
    <view class="actions">
      <button class="primary" @tap="openBusinessPhoneBinding('cooperation')">去绑定手机号</button>
      <button @tap="backToTab('/pages/profile/index')">返回上一页</button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { backToTab, openBusinessPhoneBinding } from '@/utils/business-phone'

defineProps<{ description: string }>()
</script>

<style scoped>
.phone-guide { padding: 28rpx; background: var(--dd-surface); border: 1px solid var(--dd-line); border-radius: 16rpx; }
.title, .description { display: block; }
.title { margin-bottom: 12rpx; color: var(--dd-nav); font-weight: 700; }
.description { line-height: var(--dd-leading-body); }
.actions { display: flex; flex-wrap: wrap; gap: 16rpx; margin-top: 24rpx; }
.actions button { flex: 1; min-width: 220rpx; margin: 0; font-size: var(--dd-mini-button); color: var(--dd-nav); background: var(--dd-surface); }
.actions .primary { background: var(--dd-action-primary); color: var(--dd-action-primary-text); }
.actions .primary:hover,
.actions .primary:active { background: var(--dd-orange-700); color: var(--dd-action-primary-interactive-text); }
@media (max-width: 350px) { .actions { flex-direction: column; } }
</style>

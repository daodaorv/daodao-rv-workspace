<template>
  <view class="about-page">
    <view class="logo-section">
      <image class="logo" src="/static/logo.png" mode="aspectFit"></image>
      <image class="app-name" src="/static/brand/wordmark-official-transparent.png" mode="aspectFit" aria-label="叨叨房车" />
      <text class="version">版本 {{ APP_VERSION }}</text>
    </view>
    
    <view class="info-section">
      <view class="info-item">
        <text class="label">官方网站</text>
        <text class="value">www.daodao.com</text>
      </view>
      <view class="info-item">
        <text class="label">客服电话</text>
        <text class="value">{{ hotline || '暂无客服电话' }}</text>
      </view>
      <view class="info-item">
        <text class="label">微信公众号</text>
        <text class="value">叨叨房车</text>
      </view>
    </view>
    
    <view class="copyright">
      <text>© 2025 叨叨房车 版权所有</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { receptionEntry } from '@/api/reception'
const hotline = ref('')
onMounted(() => { void receptionEntry().then(entry => { hotline.value = entry.hotline || '' }).catch(() => {}) })
import { APP_VERSION } from '@/utils/app-version'
</script>

<style scoped lang="scss">
.about-page {
  min-height: 100vh;
  background-color: var(--dd-bg);
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 60rpx $uni-spacing-xl;
}

.logo-section {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-bottom: 80rpx;

  .logo {
    width: 160rpx;
    height: 160rpx;
    margin-bottom: $uni-spacing-xl;
    border-radius: $uni-radius-lg;
    box-shadow: var(--dd-shadow-card);
  }

  .app-name {
    width: 240rpx;
    height: 72rpx;
    margin-bottom: $uni-spacing-md;
  }

  .version {
    font-size: $uni-font-size-xs;
    color: var(--dd-text-muted);
  }
}

.info-section {
  width: 100%;
  box-sizing: border-box;
  border-radius: var(--dd-radius-lg);
  background: var(--dd-surface);
  box-shadow: var(--dd-shadow-card);
  padding: 0 $uni-spacing-xl;

  .info-item {
    display: flex;
    justify-content: space-between;
    padding: $uni-spacing-xl 0;
    border-bottom: 1rpx solid var(--dd-line-soft);
    transition: all 0.2s ease;

    &:last-child {
      border-bottom: none;
    }

    .label {
      font-size: $uni-font-size-base;
      color: var(--dd-ink);
    }

    .value {
      font-size: $uni-font-size-base;
      color: var(--dd-text-secondary);
    }
  }
}

.copyright {
  margin-top: auto;
  font-size: 20rpx;
  color: var(--dd-text-muted);
  padding-bottom: 40rpx;
}
</style>

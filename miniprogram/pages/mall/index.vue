<template>
  <view class="mall-page">
    <view class="hero"><text class="hero-title">房车商城</text><text class="hero-subtitle">新车、二手车与寄售车源</text></view>
    <view class="entry-grid">
      <view v-for="entry in visibleEntries" :key="entry.title" class="entry" :class="{ upcoming: entry.upcoming }" @tap="entry.action"><text class="entry-title">{{ entry.title }}</text><text class="entry-desc">{{ entry.desc }}</text></view>
    </view>
    <button class="progress-entry" @tap="openProgress">我的咨询进度</button>
    <view class="section-title">精选车源</view>
    <view v-if="loading" class="state">正在加载车源…</view>
    <view v-else-if="error" class="state error" @tap="load">{{ error }}，点击重试</view>
    <view v-else-if="items.length === 0" class="state">暂时没有已上架车源</view>
    <view v-else class="listing-list">
      <view v-for="item in items" :key="item.id" class="listing" @tap="openListing(item.id)">
        <image v-if="firstImage(item.media)" class="listing-image" :src="firstImage(item.media)" mode="aspectFill" lazy-load />
        <view class="listing-info"><text class="listing-title">{{ item.title }}</text><text class="listing-type">{{ typeLabel(item.listingType) }}</text><text v-if="item.quote" class="listing-price">¥{{ (item.quote.amountCents / 100).toFixed(2) }}</text></view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { onShareAppMessage } from '@dcloudio/uni-app'
import { getMallListings, type MallListing } from '@/api/mall'

const items = ref<MallListing[]>([])
const loading = ref(false)
const error = ref('')
const entries = [
  { title: '新车', desc: '现车与车型预售', action: () => uni.navigateTo({ url: '/pages/mall-sub/index?type=new_stock' }) },
  { title: '二手车', desc: '车况透明可预约', action: () => uni.navigateTo({ url: '/pages/mall-sub/index?type=used' }) },
  { title: '卖车寄售', desc: '提交资料获取评估', action: () => uni.navigateTo({ url: '/pages/mall-sub/sell' }) },
  { title: '房车配件', desc: '即将开放', upcoming: true, visible: false, action: () => uni.showToast({ title: '房车配件即将开放', icon: 'none' }) },
  { title: '维修保养', desc: '即将开放', upcoming: true, visible: false, action: () => uni.showToast({ title: '维修保养即将开放', icon: 'none' }) }
]
const visibleEntries = entries.filter(entry => entry.visible !== false)

async function load(listingType?: string) {
  loading.value = true; error.value = ''
  try { items.value = (await getMallListings({ listingType, page: 1, pageSize: 6 })).items } catch (e) { error.value = e instanceof Error ? e.message : '车源加载失败' } finally { loading.value = false }
}
function openProgress() {
  uni.navigateTo({ url: '/pages/mall-sub/progress' })
}
function openListing(id: string) { uni.navigateTo({ url: `/pages/mall-sub/detail?id=${encodeURIComponent(id)}` }) }
function typeLabel(type: MallListing['listingType']) { return type === 'new_stock' ? '新车现车' : type === 'new_preorder' ? '新车预售' : '二手车' }
function firstImage(media: unknown) { if (!Array.isArray(media)) return ''; const first = media[0]; return typeof first === 'string' ? first : first && typeof first.url === 'string' ? first.url : '' }
onMounted(() => { void load() })
onShareAppMessage(() => ({ title: '房车商城｜新车、二手车与寄售', path: '/pages/mall/index' }))
</script>

<style lang="scss" scoped>
.mall-page {
  min-height: 100vh;
  box-sizing: border-box;
  padding: 24rpx;
  background: $uni-bg-color;
  color: $uni-text-color;
}
.hero {
  padding: 40rpx 32rpx;
  border-radius: $uni-radius-md;
  background: $uni-color-secondary;
  color: $uni-text-color-inverse;
}
.hero-title {
  display: block;
  font-size: 44rpx;
  font-weight: 700;
}
.hero-subtitle {
  display: block;
  margin-top: 12rpx;
  font-size: $uni-font-size-base;
}
.entry-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16rpx;
  margin: 24rpx 0;
}
.entry:last-child:nth-child(odd) {
  grid-column: 1 / -1;
}
.entry,
.listing,
.state {
  background: $uni-bg-color-card;
  border: 1px solid $uni-border-color;
  border-radius: $uni-radius-sm;
  padding: 24rpx;
}
.entry-title,
.entry-desc,
.listing-title,
.listing-type,
.listing-price {
  display: block;
}
.entry-title {
  font-size: 30rpx;
  font-weight: 600;
  color: $uni-color-secondary;
}
.entry-desc,
.listing-type {
  margin-top: 8rpx;
  color: $uni-text-color-secondary;
  font-size: $uni-font-size-sm;
}
.upcoming {
  background: $uni-bg-color-grey;
}
.upcoming .entry-title {
  color: $uni-text-color-secondary;
}
.progress-entry {
  margin: 0;
  min-height: 88rpx;
  border: 1px solid $uni-color-secondary;
  border-radius: $uni-radius-btn;
  background: $uni-bg-color-card;
  color: $uni-color-secondary;
  font-size: $uni-font-size-md;
}
.progress-entry::after {
  border: 0;
}
.section-title {
  font-size: $uni-font-size-lg;
  font-weight: 600;
  margin: 32rpx 0 16rpx;
}
.state {
  text-align: center;
  color: $uni-text-color-secondary;
}
.error {
  color: $uni-color-error;
}
.listing {
  display: flex;
  gap: 20rpx;
  margin-bottom: 16rpx;
}
.listing-image {
  flex: none;
  width: 220rpx;
  height: 160rpx;
  border-radius: $uni-radius-xs;
}
.listing-info {
  flex: 1;
  min-width: 0;
}
.listing-title {
  font-size: 30rpx;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.listing-price {
  margin-top: 16rpx;
  color: $uni-color-primary;
  font-size: 40rpx;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
</style>

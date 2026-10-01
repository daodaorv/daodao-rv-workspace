<template>
  <view class="mall-page">
    <view class="hero"><text class="hero-title">房车商城</text><text class="hero-subtitle">新车、二手车与寄售车源</text></view>
    <view class="entry-grid">
      <view v-for="entry in entries" :key="entry.title" class="entry" @tap="entry.action"><text class="entry-title">{{ entry.title }}</text><text class="entry-desc">{{ entry.desc }}</text></view>
    </view>
    <view class="section-title">精选车源</view>
    <view v-if="loading" class="state">正在加载车源…</view>
    <view v-else-if="error" class="state error" @tap="load">{{ error }}，点击重试</view>
    <view v-else-if="items.length === 0" class="state">暂时没有已上架车源</view>
    <view v-else class="listing-list">
      <view v-for="item in items" :key="item.id" class="listing" @tap="openListing(item.id)">
        <image v-if="firstImage(item.media)" class="listing-image" :src="firstImage(item.media)" mode="aspectFill" />
        <view class="listing-info"><text class="listing-title">{{ item.title }}</text><text class="listing-type">{{ typeLabel(item.listingType) }}</text><text v-if="item.quote" class="listing-price">¥{{ (item.quote.amountCents / 100).toFixed(2) }}</text></view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { getMallListings, type MallListing } from '@/api/mall'

const items = ref<MallListing[]>([])
const loading = ref(false)
const error = ref('')
const entries = [
  { title: '新车', desc: '现车与车型预售', action: () => load('new_stock') },
  { title: '二手车', desc: '车况透明可预约', action: () => load('used') },
  { title: '卖车寄售', desc: '提交资料获取评估', action: () => uni.navigateTo({ url: '/pages/mall-sub/sell' }) },
  { title: '预约看车', desc: '提交咨询后安排', action: () => uni.showToast({ title: '请先选择车源', icon: 'none' }) },
  { title: '配件与维修', desc: '即将开放', action: () => uni.showToast({ title: '该功能即将开放', icon: 'none' }) }
]

async function load(listingType?: string) {
  loading.value = true; error.value = ''
  try { items.value = (await getMallListings({ listingType, page: 1, pageSize: 20 })).items } catch (e) { error.value = e instanceof Error ? e.message : '车源加载失败' } finally { loading.value = false }
}
function openListing(id: string) { uni.navigateTo({ url: `/pages/mall-sub/detail?id=${encodeURIComponent(id)}` }) }
function typeLabel(type: MallListing['listingType']) { return type === 'new_stock' ? '新车现车' : type === 'new_preorder' ? '新车预售' : '二手车' }
function firstImage(media: unknown) { return Array.isArray(media) && typeof media[0] === 'string' ? media[0] : '' }
onMounted(() => { void load() })
</script>

<style scoped>
.mall-page{min-height:100vh;padding:28rpx;background:#f7f8fa}.hero{padding:40rpx 32rpx;border-radius:24rpx;background:linear-gradient(135deg,#ff9f29,#ffbe63);color:#fff}.hero-title{display:block;font-size:44rpx;font-weight:700}.hero-subtitle{display:block;margin-top:12rpx;font-size:26rpx}.entry-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:18rpx;margin:24rpx 0}.entry{padding:26rpx;background:#fff;border-radius:18rpx}.entry-title,.entry-desc,.listing-title,.listing-type,.listing-price{display:block}.entry-title{font-size:30rpx;font-weight:600}.entry-desc{margin-top:8rpx;color:#86909c;font-size:24rpx}.section-title{font-size:32rpx;font-weight:600;margin:26rpx 0 16rpx}.state{text-align:center;padding:70rpx 20rpx;color:#86909c}.error{color:#d03050}.listing{display:flex;gap:20rpx;padding:20rpx;background:#fff;border-radius:18rpx;margin-bottom:16rpx}.listing-image{width:220rpx;height:160rpx;border-radius:12rpx;background:#f2f3f5}.listing-info{flex:1}.listing-title{font-size:30rpx;font-weight:600}.listing-type{margin-top:12rpx;color:#86909c;font-size:24rpx}.listing-price{margin-top:28rpx;color:#f56c6c;font-size:30rpx;font-weight:600}
</style>

<template>
  <view class="mall-list">
    <view class="filters"><button v-for="option in options" :key="option.value" size="mini" :class="{ selected: selected === option.value }" @tap="select(option.value)">{{ option.label }}</button></view>
    <view v-if="error" class="state" @tap="load(false)">{{ error }}，点击重试</view>
    <view v-for="item in items" :key="item.id" class="card" @tap="open(item.id)">
      <image v-if="cover(item.media)" :src="cover(item.media)" mode="aspectFill" lazy-load />
      <view class="listing-info"><text class="title">{{ item.title }}</text><text class="price" :class="{ quoted: item.quote }">{{ item.quote ? '¥'+(item.quote.amountCents/100).toFixed(2) : '咨询报价' }}</text></view>
    </view>
    <view v-if="!loading&&!error&&!items.length" class="state">暂无已上架车源</view>
    <button v-if="items.length<total" class="more" :loading="loading" :disabled="loading" @tap="load(true)">加载更多</button>
    <view v-if="loading" class="state">正在加载车源…</view>
  </view>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { onLoad, onReachBottom } from '@dcloudio/uni-app'
import { getMallListings, type MallListing } from '@/api/mall'
const options=[{value:'new_stock',label:'新车现车'},{value:'new_preorder',label:'车型预售'},{value:'used',label:'二手车'}]
const selected=ref('new_stock'),items=ref<MallListing[]>([]),total=ref(0),loading=ref(false),error=ref('')
let page=0
async function load(more=false){if(loading.value)return;loading.value=true;error.value='';const next=more?page+1:1;try{const result=await getMallListings({listingType:selected.value,page:next,pageSize:20});items.value=more?[...items.value,...result.items]:result.items;total.value=result.total;page=next}catch(e){error.value=e instanceof Error?e.message:'车源加载失败'}finally{loading.value=false}}
function select(value:string){if(loading.value)return;selected.value=value;items.value=[];total.value=0;page=0;void load()}
function cover(media:unknown){if(!Array.isArray(media))return '';const first=media[0];return typeof first==='string'?first:first&&typeof first.url==='string'?first.url:''}
function open(id:string){uni.navigateTo({url:'/pages/mall-sub/detail?id='+encodeURIComponent(id)})}
onLoad(query=>{selected.value=options.some(option=>option.value===query?.type)?String(query?.type):'new_stock';void load()})
onReachBottom(()=>{if(items.value.length<total.value)void load(true)})
</script>

<style lang="scss" scoped>
.mall-list {
  min-height: 100vh;
  box-sizing: border-box;
  padding: 24rpx;
  background: $uni-bg-color;
  color: $uni-text-color;
}
.filters {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-bottom: 24rpx;
}
.filters button {
  margin: 0;
  border: 1px solid $uni-border-color;
  border-radius: $uni-radius-btn;
  background: $uni-bg-color-card;
  color: $uni-color-secondary;
}
.filters .selected {
  border-color: $uni-color-secondary;
  background: $dd-teal-50;
  font-weight: 600;
}
.card {
  background: $uni-bg-color-card;
  border: 1px solid $uni-border-color;
  border-radius: $uni-radius-sm;
  padding: 24rpx;
  display: flex;
  gap: 20rpx;
  margin-bottom: 16rpx;
}
.card image {
  flex: none;
  width: 220rpx;
  height: 160rpx;
  border-radius: $uni-radius-xs;
}
.listing-info {
  flex: 1;
  min-width: 0;
}
.title,
.price {
  display: block;
  overflow-wrap: anywhere;
}
.title {
  font-weight: 600;
  font-size: 30rpx;
}
.price {
  margin-top: 16rpx;
  color: $uni-color-secondary;
}
.quoted {
  color: $uni-color-primary;
  font-size: 40rpx;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.state {
  text-align: center;
  padding: 40rpx;
  color: $uni-text-color-secondary;
}
.more {
  margin: 0;
  min-height: 88rpx;
  border: 1px solid $uni-color-secondary;
  border-radius: $uni-radius-btn;
  background: $uni-bg-color-card;
  color: $uni-color-secondary;
  font-size: $uni-font-size-md;
}
button::after {
  border: 0;
}
</style>

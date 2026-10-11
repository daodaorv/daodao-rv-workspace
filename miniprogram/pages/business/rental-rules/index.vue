<template>
  <view class="rules-page">
    <view class="rules-header"><text class="back" @tap="goBack">‹</text><text class="title">租车须知</text><view class="header-spacer" /></view>
    <view class="tabs"><view v-for="tab in tabs" :key="tab.key" class="tab" :class="{active: activeTab===tab.key}" @tap="activeTab=tab.key">{{ tab.label }}</view></view>
    <scroll-view scroll-y class="body">
      <view v-if="loading" class="empty">正在加载...</view>
      <view v-else-if="visibleSections.length === 0" class="empty">暂无内容</view>
      <view v-else v-for="section in visibleSections" :key="section.id" class="section">
        <text class="section-title">{{ section.title }}</text>
        <text v-if="section.summary" class="summary">{{ section.summary }}</text>
        <image v-for="(image,index) in section.images || []" :key="`${section.id}-${index}`" class="section-image" :src="image" mode="widthFix" />
        <view v-for="(item,index) in section.items || []" :key="`${section.id}-${index}`" class="item"><text class="item-title">{{ item.title }}</text><text class="item-desc">{{ item.description }}</text></view>
        <rich-text v-if="section.richContent" class="paragraph" :nodes="renderRichContent(section.richContent)" />
      </view>
    </scroll-view>
  </view>
</template>

<script setup lang="ts">
import { renderRichContent } from '@/utils/rich-content'
import { computed, onMounted, ref } from 'vue'
import { getRentalRules, type RentalRuleSection } from '@/api/rules'
import { onLoad } from '@dcloudio/uni-app'
const tabs = [{key:'guide',label:'房车指南'},{key:'process',label:'流程手续'},{key:'booking',label:'预订须知'}] as const
type TabKey = typeof tabs[number]['key']
const activeTab = ref<TabKey>('guide')
const sections = ref<RentalRuleSection[]>([])
const loading = ref(false)
const visibleSections = computed(() => sections.value.filter(section => {
  const id = `${section.id} ${section.title}`.toLowerCase()
  const isProcess = /(process|流程|手续|取车|还车|材料)/i.test(id)
  const isBooking = /(booking|预订|押金|取消|须知|责任|违章)/i.test(id)
  return activeTab.value === 'guide' ? (!isProcess && !isBooking) || /(guide|指南|驾驶|设施|厨房|卫生|房车)/i.test(id) : activeTab.value === 'process' ? isProcess : isBooking
}))
async function load() { loading.value = true; try { sections.value = (await getRentalRules({productType:'vehicle'})).sections } finally { loading.value = false } }
function goBack() { uni.navigateBack({delta:1}) }
onLoad((query) => { if (query?.tab && tabs.some(tab => tab.key === query.tab)) activeTab.value = query.tab as TabKey })
onMounted(load)
</script>

<style scoped>
.rules-page{min-height:100vh;background:#f7f8fa}.rules-header{height:96rpx;padding:env(safe-area-inset-top) 28rpx 0;display:flex;align-items:center;justify-content:space-between;background:#fff}.back{font-size:56rpx;color:#222;width:80rpx}.title{font-size:38rpx;font-weight:700}.header-spacer{width:80rpx}.tabs{display:flex;background:#fff;border-bottom:1px solid #eee}.tab{flex:1;text-align:center;padding:26rpx 0;color:#777;font-size:30rpx}.tab.active{color:#222;font-weight:700;border-bottom:6rpx solid #ff9f29}.body{height:calc(100vh - 190rpx);padding:30rpx}.section{background:#fff;border-radius:20rpx;padding:28rpx;margin-bottom:24rpx}.section-title{display:block;font-size:34rpx;font-weight:700;margin-bottom:14rpx}.summary,.paragraph,.item-desc{display:block;color:#666;font-size:28rpx;line-height:1.8}.section-image{width:100%;border-radius:12rpx;margin:16rpx 0}.item{padding:18rpx 0;border-top:1px solid #f0f0f0}.item-title{display:block;font-size:30rpx;font-weight:600;margin-bottom:6rpx}.paragraph{margin-top:16rpx}.empty{text-align:center;color:#999;padding:120rpx 0}
</style>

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

<style scoped lang="scss">
.rules-page {
  display: flex;
  flex-direction: column;
  height: 100vh;
  color: $dd-ink;
  background: $dd-bg;
}

.rules-header {
  flex-shrink: 0;
  height: 96rpx;
  padding: env(safe-area-inset-top) 28rpx 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: $dd-bg;
}

.back {
  display: flex;
  align-items: center;
  min-height: 88rpx;
  width: 88rpx;
  font-size: 56rpx;
  color: $dd-teal-700;
}

.header-spacer {
  width: 88rpx;
}

.title,
.section-title {
  font-size: $dd-mini-title;
  font-weight: 700;
}

.tabs {
  display: flex;
  flex-shrink: 0;
  background: $dd-surface;
  border-bottom: 1px solid $dd-line;
}

.tab {
  flex: 1;
  padding: 24rpx 0;
  border-bottom: 6rpx solid transparent;
  color: $dd-text-secondary;
  text-align: center;
  font-size: $dd-mini-body;
}

.tab.active {
  border-bottom-color: $dd-orange-600;
  color: $dd-ink;
  font-weight: 700;
}

.body {
  flex: 1;
  height: 0;
  width: 100%;
}

.section {
  margin: $uni-spacing-md;
  padding: $uni-spacing-md;
  background: $dd-surface;
  border: 1px solid $dd-line;
  border-radius: $dd-radius-lg;
}

.section-title,
.summary,
.paragraph,
.item-desc,
.item-title {
  display: block;
}

.section-title {
  margin-bottom: $uni-spacing-sm;
}

.summary,
.paragraph,
.item-desc {
  color: $dd-text-secondary;
  font-size: $dd-mini-body;
  line-height: $dd-leading-body;
}

.section-image {
  width: 100%;
  margin: $uni-spacing-sm 0;
  border-radius: $dd-radius;
}

.item {
  padding: $uni-spacing-sm 0;
  border-top: 1px solid $dd-line-soft;
}

.item-title {
  margin-bottom: $uni-spacing-xs;
  font-size: $dd-mini-body;
  font-weight: 600;
}

.paragraph {
  margin-top: $uni-spacing-sm;
}

.empty {
  padding: 120rpx 0;
  color: $dd-text-secondary;
  text-align: center;
}
</style>

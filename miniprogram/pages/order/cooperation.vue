<template>
  <view class="cooperation-page">
    <text class="title">合作车辆交接确认</text>
    <CooperationPhoneGuide v-if="needsPhone" description="合作车辆交接确认仅面向已绑定真实手机号的授权账号。请先绑定手机号后再查看交接任务。" />
    <template v-else>
    <text v-if="error" class="line">{{ error }}</text>
    <button class="action" :disabled="busy || !enabled" @tap="load()">刷新我的交接</button>
    <text v-if="!busy && !items.length" class="line">暂无授权给您的合作车辆服务</text>
    <view v-for="service in items" :key="service.id" class="card">
      <text class="line">{{ service.serviceNo }} · {{ service.licensePlate }}</text>
      <text class="line">{{ service.vehicleName }} · {{ statuses.get(service.status) ?? '服务状态待核查' }}</text>
      <view v-for="task in service.tasks" :key="task.id">
        <text class="line">{{ actionLabels.get(task.action) ?? '交接类型待核查' }} · {{ task.acceptanceStatus ? (statuses.get(task.acceptanceStatus) ?? '验收状态待核查') : '工作人员正在准备验收单' }}</text>
        <button
          v-if="canOpenTask(task)"
          class="action"
          :class="{ 'action-primary': task.id === primaryTask?.id }"
          @tap="open(task.id)"
        >查看车况并确认交接</button>
      </view>
    </view>
    <button class="action" v-if="items.length<total" :disabled="busy || !enabled" @tap="more">加载更多</button>
    </template>
  </view>
</template>
<script setup>
import CooperationPhoneGuide from '@/components/CooperationPhoneGuide.vue'
import { useUserStore } from '@/stores/user'
import { cooperationPhoneRequired, hasMainlandMobile } from '@/utils/business-phone'
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { get } from '../../utils/request'
const enabled = import.meta.env.VITE_COOPERATION_MANAGEMENT_ENABLED === 'true' && import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED === 'true'
const user = useUserStore()
const needsPhone = ref(false)
const items=ref([]),total=ref(0),page=ref(1),busy=ref(false),error=ref('')
const statuses=new Map(Object.entries({confirmed:'待现场执行',in_progress:'履约中',completed:'验收完成',draft:'验收草稿',awaiting_signatures:'待双方确认',disputed:'异议待处理'}))
const actionLabels=new Map(Object.entries({cooperation_intake:'入场接收',cooperation_exit:'离场交付',cooperation_pickup:'取车交付',cooperation_return:'还车接收'}))
function canOpenTask(task) {
  return ['awaiting_signatures', 'completed', 'disputed'].includes(task.acceptanceStatus)
}
const primaryTask = computed(() => items.value.flatMap(service => service.tasks).find(canOpenTask))

async function load(append=false){
  if (!enabled) {
    error.value = '合作交接确认尚未启用'
    return
  }
  if(!uni.getStorageSync('token')){uni.navigateTo({url:'/pages/auth/login?redirect='+encodeURIComponent('/pages/order/cooperation')});return}
  if(busy.value || needsPhone.value)return
  const nextPage=append?page.value+1:1
  busy.value=true;error.value=''
  try{
    const {data}=await get('/v1/cooperation/parking-services',{page:nextPage})
    items.value=append?[...items.value,...data.items]:data.items
    total.value=data.total;page.value=nextPage
  } catch (e) {
    if (e.message === cooperationPhoneRequired) {
      needsPhone.value = true
      items.value = []
      total.value = 0
    } else {
      error.value = e.message || '读取失败'
    }
  } finally {
    busy.value = false
  }
}
function more(){void load(true)}
const open=id=>uni.navigateTo({url:'/pages/order/acceptance?taskId='+encodeURIComponent(id)})
onShow(() => {
  user.syncUserInfoFromStorage()
  needsPhone.value = enabled && Boolean(uni.getStorageSync('token')) && !hasMainlandMobile(user.userInfo?.phone)
  if (!needsPhone.value) void load()
})
</script>
<style scoped>
.cooperation-page {
  min-height: 100vh;
  box-sizing: border-box;
  padding: 24rpx;
  background: var(--dd-bg);
  color: var(--dd-ink);
}
.title {
  display: block;
  margin: 24rpx 0;
  font-size: var(--dd-mini-title);
  font-weight: 600;
}
.line {
  display: block;
  margin: 16rpx 0;
}
.card {
  margin: 24rpx 0;
  padding: 24rpx;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius-lg);
  background: var(--dd-surface);
}
.action {
  min-height: 88rpx;
  padding: 12rpx 20rpx;
  border: 1px solid var(--dd-nav);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
  color: var(--dd-nav);
  font-size: var(--dd-mini-button);
  line-height: var(--dd-leading-body);
}
.action::after { border: 0; }
.action-primary {
  border-color: var(--dd-action-primary);
  background: var(--dd-action-primary);
  color: var(--dd-action-primary-text);
}
.action-primary:not([disabled]):hover,
.action-primary:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}
.action-primary:active {
  border-color: var(--dd-orange-700);
  background: var(--dd-orange-700);
}
.action[disabled] {
  border-color: var(--dd-line);
  background: var(--dd-line-soft);
  color: var(--dd-text-secondary);
}
</style>

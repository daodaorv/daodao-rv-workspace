<template>
  <view class="page">
    <view v-if="loading" class="card">正在加载…</view>
    <view v-else-if="error" class="card error">{{ error }}</view>
    <view v-else-if="item">
      <view class="card">
        <image v-if="cover" class="cover" :src="cover" mode="aspectFill" />
        <text class="title">{{ item.title }}</text>
        <text class="meta">{{ typeLabel(item.listingType) }}</text>
        <text v-if="item.quote" class="price">¥{{ (item.quote.amountCents / 100).toFixed(2) }}</text>
        <text class="body">{{ summary(item.publicSnapshot) }}</text>
        <view class="actions">
          <button :class="{ primary: !slotsVisible || !slots.length }" @tap="lead">咨询这台车</button>
          <button :loading="slotLoading" @tap="showSlots">选择看车时间</button>
        </view>
      </view>
      <view v-if="slotsVisible" class="card">
        <text class="slot-heading">看车时间（北京时间）</text>
        <picker v-if="slots.length" :range="slotLabels" :value="selectedSlot" @change="selectSlot">
          <view class="slot-value">{{ slotLabels[selectedSlot] }}</view>
        </picker>
        <text v-else class="body">暂无可预约时段，请稍后重试或咨询门店。</text>
        <button v-if="slots.length" class="primary" :loading="booking" :disabled="booking" @tap="appointment">确认预约</button>
      </view>
    </view>
  </view>
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { onShareAppMessage } from '@dcloudio/uni-app'
import { getMallListing, getMallViewingSlots, submitMallLead, submitViewingAppointment, type MallListing, type MallViewingSlot } from '@/api/mall'
import { requireLogin } from '@/utils/auth'
const pages = getCurrentPages()
const item=ref<MallListing>(); const loading=ref(true); const error=ref(''); const id=String((pages[pages.length - 1] as { options?: { id?: string } } | undefined)?.options?.id ?? '')
const slots=ref<MallViewingSlot[]>([]), selectedSlot=ref(0), slotLoading=ref(false), slotsVisible=ref(false), booking=ref(false)
const cover = computed(() => {
  const media = item.value?.media
  if (!Array.isArray(media)) return ''
  const first = media[0]
  return typeof first === 'string' ? first : first && typeof first.url === 'string' ? first.url : ''
})
const bookingKeys = new Map<string,string>()
function bookingKey(slotId:string){let key=bookingKeys.get(slotId);if(!key){key=`mall-${Date.now()}-${Math.random().toString(36).slice(2)}`;bookingKeys.set(slotId,key)}return key}
const localTime=(value:string)=>new Date(Date.parse(value)+8*3600000).toISOString().slice(0,16).replace('T',' ')
const slotLabels=computed(()=>slots.value.map(slot=>`${localTime(slot.startsAt)} 至 ${localTime(slot.endsAt).slice(11)} · 剩余${slot.remaining}位`))
function selectSlot(event:{detail:{value:string|number}}){selectedSlot.value=Number(event.detail.value)}
async function showSlots(){slotLoading.value=true;try{const result=await getMallViewingSlots(id);slots.value=result.items.filter(slot=>slot.remaining>0);selectedSlot.value=0;slotsVisible.value=true}catch(e){uni.showToast({title:e instanceof Error?e.message:'时段加载失败',icon:'none'})}finally{slotLoading.value=false}}
async function load(){try{item.value=await getMallListing(id)}catch(e){error.value=e instanceof Error?e.message:'详情加载失败'}finally{loading.value=false}}
async function lead(){if(!requireLogin(`/pages/mall-sub/detail?id=${encodeURIComponent(id)}`))return;try{await submitMallLead({listingId:id});uni.showToast({title:'咨询已提交',icon:'success'})}catch(e){uni.showToast({title:e instanceof Error?e.message:'提交失败',icon:'none'})}}
async function appointment(){const slot=slots.value[selectedSlot.value];if(!slot||booking.value)return;if(!requireLogin(`/pages/mall-sub/detail?id=${encodeURIComponent(id)}`))return;booking.value=true;try{await submitViewingAppointment({listingId:id,slotId:slot.id,idempotencyKey:bookingKey(slot.id),contact:{source:'miniprogram'}});bookingKeys.delete(slot.id);uni.showToast({title:'看车预约已提交',icon:'success'});await showSlots()}catch(e){uni.showToast({title:e instanceof Error?e.message:'预约失败，请重试',icon:'none'})}finally{booking.value=false}}
function typeLabel(type: MallListing['listingType']){return type==='new_stock'?'新车现车':type==='new_preorder'?'新车预售':'二手车'} function summary(v:Record<string,unknown>){return typeof v.description==='string'?v.description:'欢迎咨询车辆配置、车况和看车安排'} onMounted(()=>void load())
onShareAppMessage(()=>({ title: item.value?.title || '房车商城车源', path: `/pages/mall-sub/detail?id=${encodeURIComponent(id)}` }))
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  box-sizing: border-box;
  padding: 24rpx;
  background: $uni-bg-color;
  color: $uni-text-color;
}
.card {
  background: $uni-bg-color-card;
  border: 1px solid $uni-border-color;
  border-radius: $uni-radius-sm;
  padding: 24rpx;
  margin-bottom: 24rpx;
}
.cover {
  display: block;
  width: 100%;
  height: 360rpx;
  border-radius: $uni-radius-xs;
  margin-bottom: 24rpx;
}
.title,
.meta,
.price,
.body,
.slot-heading {
  display: block;
}
.title {
  font-size: 40rpx;
  font-weight: 700;
}
.meta {
  margin-top: 12rpx;
  color: $uni-color-secondary;
  font-size: $uni-font-size-sm;
}
.price {
  margin-top: 16rpx;
  color: $uni-color-primary;
  font-size: 40rpx;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.body {
  margin: 24rpx 0;
  line-height: $uni-line-height-base;
  color: $uni-text-color-secondary;
}
.actions {
  display: grid;
  gap: 16rpx;
}
.slot-heading {
  font-size: $uni-font-size-base;
  font-weight: 600;
}
.slot-value {
  margin: 16rpx 0 24rpx;
  padding: 20rpx;
  border: 1px solid $uni-border-color;
  border-radius: $uni-radius-btn;
  color: $uni-color-secondary;
}
button {
  margin: 0;
  min-height: 88rpx;
  border: 1px solid $uni-color-secondary;
  border-radius: $uni-radius-btn;
  background: $uni-bg-color-card;
  color: $uni-color-secondary;
  font-size: $uni-font-size-md;
}
.primary {
  background: $uni-color-primary;
  border-color: $uni-color-primary;
  color: $uni-text-color-inverse;
}
button::after {
  border: 0;
}
.error {
  color: $uni-color-error;
}
</style>

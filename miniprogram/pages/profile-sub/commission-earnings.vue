<template>
  <view class="page">
    <view class="summary"><view><text class="amount">¥{{ (summary.payableCents / 100).toFixed(2) }}</text><text>待结算</text></view><view><text class="amount">¥{{ (summary.amountCents / 100).toFixed(2) }}</text><text>累计分润</text></view></view>
    <view class="filters"><picker mode="selector" :range="businessLabels" @change="changeBusiness"><view class="filter">业务线：{{ businessLabels[businessIndex] }}</view></picker><picker mode="date" @change="changeFrom"><view class="filter">开始：{{ from || '不限' }}</view></picker><picker mode="date" @change="changeTo"><view class="filter">结束：{{ to || '不限' }}</view></picker><text v-if="hasFilter" class="clear" @click="clearFilters">清除</text></view>
    <view v-for="item in items" :key="item.id" class="row"><view><text class="order">{{ item.orderNo || item.orderId }}</text><text class="meta">{{ roleLabel(item.partyRole) }} · {{ item.businessType || '订单分润' }}</text></view><view class="right"><text class="money">¥{{ (item.payableCents / 100).toFixed(2) }}</text><text class="meta">{{ statusLabel(item.status) }}</text></view></view>
    <view class="section-title">最近入账</view><view v-for="item in settlements" :key="item.id" class="row"><view><text class="order">分润入钱包</text><text class="meta">{{ formatDate(item.createdAt) }}</text></view><view class="right"><text class="money">+¥{{ (item.amountCents / 100).toFixed(2) }}</text></view></view>
    <view class="section-title">提现记录</view><view v-for="item in withdrawals" :key="item.id" class="row"><view><text class="order">{{ item.withdrawalNo }}</text><text class="meta">{{ formatDate(item.createdAt) }}</text></view><view class="right"><text class="money">¥{{ (item.amountCents / 100).toFixed(2) }}</text><text class="meta">{{ withdrawalStatus(item.status) }}</text></view></view>
    <view v-if="!loading && !items.length" class="empty">暂无分润明细</view><u-loadmore v-if="items.length" :status="loading?'loading':(finished?'nomore':'loadmore')" @click="loadMore" />
  </view>
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { shareApi } from '../../api/share'
const items=ref<Array<Record<string,any>>>([]), settlements=ref<Array<Record<string,any>>>([]), withdrawals=ref<Array<Record<string,any>>>([]), page=ref(1), loading=ref(false), finished=ref(false), summary=ref({amountCents:0,adjustmentCents:0,payableCents:0})
const businessOptions=[{label:'全部',value:''},{label:'车辆租赁',value:'vehicle_rental'},{label:'营地',value:'campsite'},{label:'旅游',value:'tour'},{label:'合作服务',value:'service'}]
const businessLabels=businessOptions.map(item=>item.label), businessIndex=ref(0), from=ref(''), to=ref(''), hasFilter=computed(()=>businessIndex.value!==0||Boolean(from.value)||Boolean(to.value))
const roleLabel=(value:string)=>({partner:'合作商',supplier:'供应商',vehicle_source:'车辆来源方',distributor:'分销商',store:'合作门店',user:'用户'}[value]||value)
const statusLabel=(value:string)=>({pending_review:'待审核',approved:'已审核',settled:'已结算',adjusted:'已调整'}[value]||value)
const withdrawalStatus=(value:string)=>({pending:'待审核',approved:'已批准',paid:'已打款',rejected:'已驳回'}[value]||value)
const formatDate=(value:string)=>value?new Date(value).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):''
function query(){return {page:page.value,pageSize:20,...(businessOptions[businessIndex.value]?.value?{businessType:businessOptions[businessIndex.value].value}:{}),...(from.value?{from:`${from.value}T00:00:00.000Z`}:{}),...(to.value?{to:`${to.value}T23:59:59.999Z`}:{})}}
async function loadMore(){if(loading.value||finished.value)return;loading.value=true;try{const result=await shareApi.getMyCommissionEarnings(query());summary.value=result.data.summary;settlements.value=page.value===1?result.data.settlements??[]:settlements.value;withdrawals.value=page.value===1?result.data.withdrawals??[]:withdrawals.value;items.value.push(...result.data.items);finished.value=items.value.length>=result.data.total||result.data.items.length===0;page.value++}finally{loading.value=false}}
function reload(){items.value=[];settlements.value=[];withdrawals.value=[];summary.value={amountCents:0,adjustmentCents:0,payableCents:0};page.value=1;finished.value=false;loadMore()}
function changeBusiness(event:{detail:{value:number}}){businessIndex.value=Number(event.detail.value);reload()}
function changeFrom(event:{detail:{value:string}}){from.value=event.detail.value;reload()}
function changeTo(event:{detail:{value:string}}){to.value=event.detail.value;reload()}
function clearFilters(){businessIndex.value=0;from.value='';to.value='';reload()}
onMounted(loadMore)
</script>
<style scoped>
.page {
  min-height: 100vh;
  background: var(--dd-bg);
  padding: 24rpx;
}

.summary {
  display: flex;
  justify-content: space-around;
  background: var(--dd-surface);
  border-radius: 16rpx;
  padding: 36rpx 20rpx;
  margin-bottom: 20rpx;
  text-align: center;
}

.summary view {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
  color: var(--dd-text-muted);
  font-size: 24rpx;
}

.filters {
  display: flex;
  align-items: center;
  gap: 12rpx;
  flex-wrap: wrap;
  background: var(--dd-surface);
  padding: 18rpx 20rpx;
  margin-bottom: 12rpx;
}

.filter {
  color: var(--dd-text-secondary);
  font-size: 24rpx;
  padding: 8rpx 12rpx;
  background: var(--dd-teal-50);
  border-radius: 8rpx;
}

.clear {
  color: var(--dd-link);
  font-size: 24rpx;
}

.section-title {
  font-size: 26rpx;
  color: var(--dd-text-secondary);
  padding: 20rpx 4rpx 10rpx;
}

.amount {
  font-size: 40rpx;
  color: var(--dd-ink);
  font-weight: 700;
}

.row {
  display: flex;
  justify-content: space-between;
  background: var(--dd-surface);
  padding: 28rpx 24rpx;
  border-bottom: 1rpx solid var(--dd-line-soft);
}

.row view {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.order {
  font-size: 28rpx;
  color: var(--dd-ink);
}

.meta {
  font-size: 22rpx;
  color: var(--dd-text-muted);
}

.right {
  text-align: right;
}

.money {
  font-size: 30rpx;
  color: var(--dd-orange-700);
  font-weight: 600;
}

.empty {
  text-align: center;
  color: var(--dd-text-muted);
  padding: 80rpx 0;
}
</style>

<template>
  <view class="contracts">
    <text class="hint">合同签署与付款、车辆交接分别确认。签署返回后请刷新状态。</text>
    <button @tap="load">刷新合同</button>
    <text v-if="message">{{ message }}</text>
    <view v-for="item in records" :key="item.id" class="contract-card">
      <text>{{ item.title }} · 第{{ item.version }}版</text>
      <text>{{ labels[item.status] || '待核实' }} · {{ item.archiveStatus === 'archived' ? '已归档' : item.archiveStatus === 'failed' ? '归档失败，请联系工作人员核实' : '待归档' }}</text>
      <button v-if="['pending', 'signed'].includes(item.status)" @tap="sign(item.id)">阅读并本人签署</button>
    </view>
    <text v-if="!records.length && !message">暂无电子合同</text>
  </view>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { request } from '@/utils/request'
const records = ref<Array<{id:string; title:string;version:number;status:string;archiveStatus:string}>>([])
const message=ref('')
const labels:Record<string,string>={draft:'合同准备中',sending:'发起中',uncertain:'发起待核实',pending:'待签署',signed:'已签待保全',preserved:'已保全',refused:'已拒签',voided:'已作废',superseded:'换车前合同'}
async function load(){try{const result=await request({url:'/v1/electronic-contracts',method:'GET'});records.value=result.data as typeof records.value;message.value=''}catch{message.value='请先登录后重试'}}
function sign(id:string){uni.navigateTo({url:'/pages/contracts/sign?id='+encodeURIComponent(id)})}
onShow(load)
</script>
<style scoped>.contracts{padding:32rpx}.hint{display:block;color:#666;margin-bottom:24rpx}.contract-card{padding:24rpx;margin-top:24rpx;background:#fff;border:1px solid #eee;border-radius:12rpx}.contract-card text{display:block;margin-bottom:16rpx}</style>

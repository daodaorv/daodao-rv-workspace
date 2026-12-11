<template>
  <view>
    <button size="mini" :disabled="busy" @tap="refresh">{{ opened ? '刷新停车记录和报价' : '停车记录' }}</button>
    <view v-if="error">{{ error }}</view>
    <view v-if="opened" class="card">
      <view v-if="!rows.length">暂无停车记录</view>
      <view v-for="row in rows" :key="row.id">
        <view>{{ row.billable ? '收费停车' : '免费停车' }} · {{ row.exitedAt ? '已出场' : '停车中' }}</view>
        <view>实际入场（北京时间）：{{ beijingTime(row.enteredAt) }}</view>
        <view v-if="row.exitedAt">实际出场（北京时间）：{{ beijingTime(row.exitedAt) }} · {{ row.exitReason === 'pickup' ? '实际发车' : row.exitReason === 'departure' ? '自行离场' : '原因未记录' }}</view>
        <view v-if="row.storeCents != null">{{row.exitedAt ? '门店金额' : '当前预估'}}：¥{{(row.storeCents/100).toFixed(2)}}</view>
        <template v-if="!row.exitedAt">
          <picker :disabled="busy" :range="reasons" range-key="label" @change="reason=Number($event.detail.value)"><view>出场原因：{{ reasons[reason].label }}</view></picker>
          <button :disabled="busy" @tap="exit(row)">确认实际出场</button>
        </template>
      </view>
      <view v-if="!hasOpen && canEnter">
        <label>收取停车费 <switch :checked="billable" :disabled="busy" @change="billable=$event.detail.value" /></label>
        <picker v-if="billable" :range="projects" range-key="name" :disabled="busy" @change="selected=Number($event.detail.value)"><view>停车项目：{{projects[selected]?.name || '请选择日价项目'}}</view></picker>
        <button :disabled="busy || (billable && !projects[selected])" @tap="enter">确认实际入场</button>
      </view>
    </view>
  </view>
</template>
<script setup>
import {ref,computed} from 'vue'
import {request} from '../../utils/api.js'
import {newOperationRequestId} from '../../utils/operation-request-id.mjs'
const props=defineProps({orderId:{type:String,required:true}})
const base='/ops/v1/handoff-services', orderBase=computed(()=>base+'/orders/'+encodeURIComponent(props.orderId))
const rows=ref([]),projects=ref([]),opened=ref(false),busy=ref(false),error=ref(''),billable=ref(false),selected=ref(-1),reason=ref(0)
const reasons=[{label:'自行离场',code:'departure'},{label:'实际发车',code:'pickup'}]
const hasOpen=computed(()=>rows.value.some(row=>!row.exitedAt))
function beijingTime(instant){
  const ms=Date.parse(instant)
  return Number.isFinite(ms)?new Date(ms+8*3600000).toISOString().slice(0,19).replace('T',' '):'未记录'
}
const canEnter=ref(false)
let pending=null
async function load(){
  canEnter.value=false;opened.value=false
  const records=await request(orderBase.value+'/parking')
  rows.value=records;projects.value=[];selected.value=-1;opened.value=true
  if(pending && (pending.exiting ? records.some(row=>row.id===pending.exiting && row.exitedAt) : records.some(row=>!row.exitedAt)))pending=null
  if(!hasOpen.value){const options=await request(orderBase.value+'/parking-projects');projects.value=options.projects;canEnter.value=true}
}
async function act(fn){if(busy.value)return;busy.value=true;error.value='';try{await fn()}catch(e){error.value=e.message || '停车操作失败，请重试'}finally{busy.value=false}}
function refresh(){return act(load)}
async function write(path,data,exiting){
  const signature=JSON.stringify([path,data]);if(pending && pending.signature!==signature)throw new Error('上次操作结果未确认，请先重试原操作或刷新核对记录')
  pending??={signature,key:newOperationRequestId(),exiting}
  try{await request(path,{method:'POST',data:{...data,requestKey:pending.key}})}catch(e){if(e.statusCode>=400 && e.statusCode<500)pending=null;throw e}
  pending=null;opened.value=false;billable.value=false;await load()
}
function enter(){return act(()=>{const p=projects.value[selected.value];if(billable.value && !p)throw new Error('请选择日价项目');return write(orderBase.value+'/parking-entry',billable.value?{billable:true,project:{code:p.code,version:p.version}}:{billable:false})})}
function exit(row){return act(()=>write(base+'/parking/'+encodeURIComponent(row.id)+'/exit',{reason:reasons[reason.value].code},row.id))}
</script>

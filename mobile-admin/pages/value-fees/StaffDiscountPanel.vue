<template><view>
  <button size="mini" :disabled="busy" @tap="refresh">{{open?'刷新减免记录':'项目减免'}}</button>
  <view v-if="error">{{error}}</view>
  <view v-if="open" class="card">
    <view v-if="!rows.length">暂无减免申请</view>
    <view v-for="row in rows" :key="row.id">
      <view>{{ labels[row.status] || '状态待确认' }} · {{row.discountBps===0?'全免':(row.discountBps/1000)+'折'}} · {{row.reason}}</view>
      <view v-if="row.decisionReason">处理说明：{{row.decisionReason}}</view>
      <template v-if="row.status==='pending' && row.applicantId===accountId">
        <input v-model.trim="withdrawReason" maxlength="500" placeholder="撤回原因" />
        <button :disabled="busy || !withdrawReason" @tap="withdraw(row)">撤回申请</button>
      </template>
    </view>
    <view v-if="!pending && lineStatus!=='cancelled'">
      <input v-model.trim="discount" type="digit" placeholder="申请折扣（0为全免，10为原价）" />
      <input v-model.trim="reason" maxlength="500" placeholder="申请原因" />
      <button :disabled="busy || !reason" @tap="apply">提交减免申请</button>
    </view>
  </view>
</view></template>
<script setup>
import {computed,ref} from 'vue'
import {request} from '../../utils/api.js'
import {newOperationRequestId} from '../../utils/operation-request-id.mjs'
const props=defineProps({lineId:String,lineStatus:String,accountId:String})
const base='/ops/v1/handoff-services', path=()=>base+'/lines/'+encodeURIComponent(props.lineId)+'/discount-requests'
const open=ref(false),busy=ref(false),error=ref(''),rows=ref([]),discount=ref(''),reason=ref(''),withdrawReason=ref('')
const labels={pending:'待审批',approved:'已批准',rejected:'已驳回',withdrawn:'已撤回'}
const pending=computed(()=>rows.value.some(row=>row.status==='pending'))
let previous='',key=''
async function load(){open.value=false;rows.value=await request(path());open.value=true}
async function act(action){if(busy.value)return;busy.value=true;error.value='';try{await action()}catch(e){error.value=e.message||'减免操作失败'}finally{busy.value=false}}
function refresh(){return act(load)}
function apply(){return act(async()=>{
  if(!/^\d{1,2}(\.\d{1,3})?$/.test(discount.value)||Number(discount.value)>10||!reason.value)throw new Error('请填写0至10折的折扣和申请原因')
  const data={discountBps:Math.round(Number(discount.value)*1000),reason:reason.value};const signature=JSON.stringify([props.lineId,data]);if(previous!==signature){previous=signature;key=newOperationRequestId()}
  await request(path(),{method:'POST',data:{...data,requestKey:key}});previous='';discount.value='';reason.value='';await load()
})}
function withdraw(row){return act(async()=>{if(!withdrawReason.value)return;await request(base+'/discount-requests/'+encodeURIComponent(row.id)+'/decision',{method:'POST',data:{action:'withdraw',reason:withdrawReason.value}});withdrawReason.value='';await load()})}
</script>

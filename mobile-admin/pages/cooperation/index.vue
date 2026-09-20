<template>
  <view class="cooperation-page">
    <text class="heading">合作车辆现场服务</text><text v-if="error" class="message">{{ error }}</text>
    <button :disabled="busy" @tap="load">刷新服务单</button>
    <text v-if="!items.length && !busy">暂无指派给我的合作服务</text>
    <view v-for="item in items" :key="item.id" class="card">
      <text class="line">{{ item.serviceNo }} · {{ item.licensePlate }}</text><text class="line">{{ item.vehicleName }} · {{ statuses[item.status] }}</text>
      <template v-if="item.serviceMode==='parking'"><text class="line">入场：{{ time(item.parking?.enteredAt) }}</text><text class="line">离场：{{ time(item.parking?.exitedAt) }}</text></template>
      <button v-if="item.serviceMode==='parking' && item.status==='confirmed'" :disabled="busy" @tap="move(item,'entry')">车辆实际入场，开始接收验收</button>
      <button v-if="item.serviceMode==='handover_pair' && item.status==='confirmed'" :disabled="busy" @tap="handover(item,'pickup')">现场取车，开始交付验收</button>
      <button v-if="canReturn(item)" :disabled="busy" @tap="handover(item,'return')">现场还车，开始接收验收</button>
      <button v-if="item.parking && !item.parking.exitedAt" :disabled="busy" @tap="move(item,'exit')">车辆实际离场，开始交付验收</button>
      <view v-for="task in item.tasks" :key="task.id" class="task"><text class="line">{{ actionLabels[task.action] }} · {{ statuses[task.acceptanceStatus || task.status] || '待验收' }}</text><VehicleAcceptanceDraft :task-id="task.id" /></view>
    </view>
    <button v-if="items.length<total" :disabled="busy" @tap="more">加载更多</button>
    <text class="line">实际进出场时间由现场确认时记录。双方签署或纸签复核完成后才完成交接；打印不是必经步骤。时间有误请联系管理员核查；本页不办理补录、费用减免或收款。</text>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { get,post } from '../../utils/request'
import { getAccessToken } from '../../utils/session'
import VehicleAcceptanceDraft from '../../components/VehicleAcceptanceDraft.vue'
const items=ref([]),total=ref(0),page=ref(1),busy=ref(false),error=ref('')
const statuses={confirmed:'待现场执行',in_progress:'履约中',completed:'验收完成',draft:'验收草稿',awaiting_signatures:'待双方确认',disputed:'异议待处理'}
const actionLabels={cooperation_intake:'入场接收',cooperation_exit:'离场交付',cooperation_pickup:'取车交付',cooperation_return:'还车接收'}
const canReturn=item=>item.serviceMode==='handover_pair'&&item.status==='in_progress'&&item.tasks.some(t=>t.action==='cooperation_pickup'&&t.status==='completed')&&!item.tasks.some(t=>t.action==='cooperation_return')
const base='/ops/v1/cooperation/parking-services'
const time=value=>value?new Date(new Date(value).getTime()+8*3600000).toISOString().slice(0,19).replace('T',' ')+'（北京时间）':'尚未发生'
const uuid=()=>'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const value=Math.floor(Math.random()*16);return(c==='x'?value:(value&3)|8).toString(16)})
async function load(append=false){if(!getAccessToken()){uni.reLaunch({url:'/pages/login/index'});return}if(busy.value)return;busy.value=true;error.value='';if(!append)page.value=1;try{const data=await get(base,{page:page.value});items.value=append?[...items.value,...data.items]:data.items;total.value=data.total}catch(e){if(append)page.value--;error.value=e.message||'服务单读取失败'}finally{busy.value=false}}
function more(){if(busy.value)return;page.value++;void load(true)}
async function move(item,action){
  if(busy.value)return
  const approved=await new Promise(resolve=>uni.showModal({title:'确认实际'+(action==='entry'?'入场':'离场'),content:'仅在车辆此刻实际移动时提交。系统记录当前时间，不能使用预约时间替代。验收有异议时仍须如实记录实际离场。',success:r=>resolve(r.confirm),fail:()=>resolve(false)}))
  if(!approved)return
  busy.value=true;error.value='';const key='cooperation-movement:'+item.id+':'+action;let requestId=uni.getStorageSync(key);if(!requestId){requestId=uuid();uni.setStorageSync(key,requestId)}
  try{const saved=await post(base+'/'+encodeURIComponent(item.id)+'/movements',{action,requestId,expectedVersion:item.version,confirmedPhysicalMovement:true});items.value=items.value.map(row=>row.id===saved.id?saved:row);uni.removeStorageSync(key)}catch(e){error.value=e.message||'提交失败，请刷新核对后重试'}finally{busy.value=false}
}
async function handover(item,action){
  if(busy.value)return
  const approved=await new Promise(resolve=>uni.showModal({title:action==='pickup'?'开始取车交付':'开始还车接收',content:'请核对车辆与被授权签署人到场。双方确认验收后才完成交接，本操作不自动收款。',success:r=>resolve(r.confirm),fail:()=>resolve(false)}))
  if(!approved)return
  busy.value=true;error.value='';const key='cooperation-handover:'+item.id+':'+action;let requestId=uni.getStorageSync(key);if(!requestId){requestId=uuid();uni.setStorageSync(key,requestId)}
  try{const saved=await post(base+'/'+encodeURIComponent(item.id)+'/handover-actions',{action,requestId,expectedVersion:item.version,confirmedOnSite:true});items.value=items.value.map(row=>row.id===saved.id?saved:row);uni.removeStorageSync(key)}catch(e){error.value=e.message||'提交失败，请刷新核对后重试'}finally{busy.value=false}
}
onShow(()=>{if(import.meta.env.VITE_COOPERATION_MANAGEMENT_ENABLED!=='true'||import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED!=='true'){error.value='合作服务执行尚未启用';return}void load()})
</script>
<style scoped>.cooperation-page{padding:24rpx;background:#f6f7fb;color:#17324d}.heading{font-size:38rpx;font-weight:600;display:block;margin:20rpx 0}.card{background:#fff;border-radius:18rpx;padding:24rpx;margin:24rpx 0}.line{display:block;margin:16rpx 0}.task{border-top:1px solid #e5e7eb;padding-top:16rpx;margin-top:20rpx}.message{color:#b91c1c;display:block;margin:20rpx 0}</style>

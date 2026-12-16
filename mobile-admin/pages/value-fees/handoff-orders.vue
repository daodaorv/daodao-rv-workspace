<template>
  <view class="screen direction-b-screen">
    <view v-if="!enabled" class="support">取还车服务暂未启用</view>
    <StaffExternalOrderForm v-if="enabled && identity?.permissions.includes('handoff.orders.create')" @created="search" />
    <template v-if="enabled && identity?.permissions.includes('handoff.orders.view')">
    <form class="card" @submit="searchAll">
      <input v-model.trim="plate" placeholder="车牌" confirm-type="search" @confirm="search" />
      <picker :range="statuses" range-key="label" :value="index" @change="index=Number($event.detail.value)">
        <view>执行状态：{{ statuses[index].label }}</view>
      </picker>
      <button form-type="submit" class="action">查询服务单</button>
    </form>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-if="loading" class="support">正在读取服务单</view>
    <view v-else-if="!items.length && !error" class="support">暂无符合条件的服务单</view>
    <view v-for="order in items" :key="order.id" class="card">
      <view>{{ order.vehiclePlate || '车牌待确认' }} · {{ order.source==='external'?'外部委托':'平台订单' }}</view>
      <view>{{ order.externalOrderNo || order.platformOrderId }}</view>
      <StaffScheduleForm v-if="order.canCancel" :order="order" @changed="search" />
      <template v-if="order.canCancel">
        <button :disabled="busy" @tap="cancelId=order.id;cancelReason=''" v-if="cancelId!==order.id">撤销委托</button>
        <view v-else>
          <view>撤销将释放本单占用的车辆档期。请核对车牌 {{order.vehiclePlate}} 和订单号 {{order.externalOrderNo}}。</view>
          <textarea v-model="cancelReason" maxlength="300" placeholder="填写撤销原因" />
          <button :disabled="busy || !cancelReason.trim()" @tap="cancelOrder(order)">确认撤销</button>
          <button :disabled="busy" @tap="cancelId='';cancelReason=''">保留委托</button>
        </view>
      </template>
      <StaffParkingPanel v-if="identity?.hasStore && identity.permissions.includes('handoff.orders.execute')" :order-id="order.id" />
      <button v-if="identity?.hasStore && identity.permissions.includes('handoff.orders.execute')" :disabled="busy" @tap="openExtras(order)">登记实际发生的服务</button>
      <view v-if="extraOrder===order.id">
        <view v-if="!extras.length">暂无启用的按实际发生计费项目</view>
        <button v-for="project in extras" :key="project.code" :disabled="busy" @tap="addExtra(order,project)">{{ project.name }} · 门店标准价 ¥{{ (project.storeCents/100).toFixed(2) }}</button>
      </view>
      <view v-for="line in order.lines" :key="line.id" class="card">
        <view>{{ line.revision.name }} · {{ labels[line.status] || '状态待确认' }}</view>
        <StaffDiscountPanel v-if="order.source==='external' && identity?.hasStore && identity.permissions.includes('handoff.discount.apply')" :line-id="line.id" :line-status="line.status" :account-id="identity.accountId" />
        <view>{{ line.store.name }} · {{ line.revision.acceptance }}</view>
        <view v-if="line.dueAt">计划办理时间：{{ new Date(line.dueAt).toLocaleString() }}</view>
        <view v-if="line.revision.storeCents != null">门店标准价：¥{{ (line.revision.storeCents/100).toFixed(2) }}</view>
        <view v-if="line.postedStoreCents != null">本店应结：¥{{ (line.postedStoreCents/100).toFixed(2) }}</view>
        <template v-if="identity?.hasStore && identity.permissions.includes('handoff.orders.execute') && line.revision.trigger!=='parking_entry' && !(order.source==='platform' && ['pickup','return'].includes(line.revision.trigger))">
          <button v-if="line.status==='pending'" :disabled="busy" @tap="start(line)">开始办理</button>
          <template v-if="line.status==='in_progress'">
            <view v-if="needsReceipt(line)">第一张请上传双方已签收的交接单照片，后续可补充车况照片。</view>
            <textarea v-model="notes[line.id]" placeholder="填写办理结果" maxlength="2000" />
            <button :disabled="busy || (photos[line.id]?.length || 0) >= 20" @tap="addPhoto(line)">上传现场凭证（{{ photos[line.id]?.length || 0 }}/20）</button>
            <button v-if="photos[line.id]?.length" :disabled="busy" @tap="photos[line.id].pop()">移除最后一张待提交凭证</button>
            <button :disabled="busy || !notes[line.id]?.trim() || !photos[line.id]?.length" @tap="finish(line)">确认完成</button>
          </template>
        </template>
      </view>
    </view>
    <button v-if="more" class="action" :disabled="loading" @tap="load(page+1)">加载更多</button>
    </template>
  </view>
</template>
<script setup>
import {ref} from 'vue'
import StaffExternalOrderForm from './StaffExternalOrderForm.vue'
import StaffScheduleForm from './StaffScheduleForm.vue'
import StaffParkingPanel from './StaffParkingPanel.vue'
import StaffDiscountPanel from './StaffDiscountPanel.vue'
import {onLoad,onShow} from '@dcloudio/uni-app'
import {request,requireSession,uploadPhoto} from '../../utils/api.js'
import {useStaffIdentity} from '../../utils/staff-identity.js'
const enabled=import.meta.env.VITE_HANDOFF_SERVICES_ENABLED==='true'
const {identity,loadIdentity}=useStaffIdentity({loadOnShow:false})
const notes=ref({}),photos=ref({}),busy=ref(false)
const extraOrder=ref(''),extras=ref([])
const extraRequests=new Map()
const cancelId=ref(''),cancelReason=ref('')
function cancelOrder(order){return act(async()=>{
  if(!order.canCancel || cancelId.value!==order.id || !cancelReason.value.trim())return
  await request('/ops/v1/handoff-services/orders/'+encodeURIComponent(order.id)+'/cancel',{method:'POST',data:{reason:cancelReason.value.trim()}})
  cancelId.value='';cancelReason.value='';search();uni.showToast({title:'委托已撤销'})
})}
function extraPath(order){return '/ops/v1/handoff-services/orders/'+encodeURIComponent(order.id)+'/extra-projects'}
function openExtras(order){return act(async()=>{
  extras.value=await request(extraPath(order));extraOrder.value=order.id
})}
function addExtra(order,project){return act(async()=>{
  const key=JSON.stringify([order.id,project.code,project.version])
  if(!extraRequests.has(key))extraRequests.set(key,'extra-'+Date.now()+'-'+Math.random().toString(36).slice(2))
  await request(extraPath(order),{method:'POST',data:{code:project.code,version:project.version,requestKey:extraRequests.get(key)}})
  extraRequests.delete(key);extraOrder.value='';search()
})}
const linePath=line=>'/ops/v1/handoff-services/lines/'+encodeURIComponent(line.id)
async function act(fn) {
  if(busy.value)return
  busy.value=true
  try {await fn()} catch(e){uni.showToast({title:e.message || '办理失败，请重试',icon:'none'})}
  finally {busy.value=false}
}
function start(line){return act(async()=>{
  const result=await request(linePath(line)+'/start',{method:'POST',data:{version:line.version}})
  line.status='in_progress';line.version=result.version
  const order=items.value.find(o=>o.lines.some(l=>l.id===line.id));if(order)order.canCancel=false
})}
function addPhoto(line){return act(async()=>{
  if((photos.value[line.id]?.length || 0)>=20)throw new Error('每项服务最多提交 20 张凭证')
  const selected=await new Promise((resolve,reject)=>uni.chooseImage({count:1,success:resolve,fail:reject}))
  const asset=await uploadPhoto(linePath(line)+'/evidence/upload',selected.tempFilePaths[0])
  photos.value[line.id]=[...(photos.value[line.id] || []),asset.id]
})}
function needsReceipt(line){return ['pickup','return'].includes(line.revision.trigger)}
function finish(line){return act(async()=>{
  await request(linePath(line)+'/complete',{method:'POST',data:{version:line.version,note:notes.value[line.id],assetIds:photos.value[line.id],...(needsReceipt(line)?{signedReceiptId:photos.value[line.id][0]}:{})}})
  delete notes.value[line.id];delete photos.value[line.id];search()
})}
const labels={scheduled:'已计划',pending:'待办理',in_progress:'办理中',completed:'已完成',cancelled:'已取消'}
const statuses=[{value:'',label:'全部'},...Object.entries(labels).map(([value,label])=>({value,label}))]
const items=ref([]),plate=ref(''),index=ref(0),error=ref(''),loading=ref(false),more=ref(false),page=ref(0)
let filters={},sequence=0,noticeOrderId=''
onLoad(options=>{noticeOrderId=options?.id || ''})
function searchAll() { noticeOrderId='';search() }
function search() {
  if (!identity.value?.permissions.includes('handoff.orders.view')) return
  filters={...(plate.value ? {vehiclePlate:plate.value}:{}),...(index.value ? {status:statuses[index.value].value}:{})}
  items.value=[]
  more.value=false
  void load(1)
}
async function load(target) {
  const id=++sequence
  loading.value=true
  error.value=''
  try {
    if (noticeOrderId) {
      const order=await request('/ops/v1/handoff-services/orders/'+encodeURIComponent(noticeOrderId))
      if (id===sequence) { items.value=[order];page.value=1;more.value=false }
      return
    }
    const result=await request('/ops/v1/handoff-services/orders',{data:{...filters,page:target}})
    if(id!==sequence)return
    items.value=target===1?result.items:[...items.value,...result.items]
    more.value=result.hasMore
    page.value=target
  } catch(e) {if(id===sequence)error.value=e.message || '读取服务单失败'}
  finally {if(id===sequence)loading.value=false}
}
onShow(async()=>{if(enabled && requireSession()){await loadIdentity();search()}})
</script>

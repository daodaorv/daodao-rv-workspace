<template>
  <view class="acceptance-page">
    <text v-if="message" class="acceptance-line">{{ message }}</text>
    <button class="acceptance-button" :disabled="busy" @tap="loadList">刷新验收单</button>
    <view v-for="record in records" :key="record.taskId" class="acceptance-section">
      <text class="acceptance-title">{{ record.action === 'pickup' ? '取车交付' : '还车接收' }} · {{ record.taskNo }}</text>
      <button class="acceptance-button" :class="{ primary: !detail && record.taskId === firstUnsignedTaskId }" :disabled="busy" @tap="open(record.taskId)">{{ record.signed ? '查看已签资料' : '查看并签字' }}</button>
    </view>
    <view v-if="detail" class="acceptance-section">
      <text class="acceptance-line acceptance-title">{{ actionLabels[detail.action] || '车辆交接' }} · {{ detail.taskNo }} · 版本{{ detail.version }}</text>
      <text class="acceptance-line">里程：{{ detail.content.mileage }}公里</text>
      <text class="acceptance-line">油量：{{ detail.content.fuelPercent ?? '未记录' }} · 电量：{{ detail.content.batteryPercent ?? '未记录' }} · 水量：{{ detail.content.waterPercent ?? '未记录' }}</text>
      <view v-for="check in detail.content.checks" :key="check.code"><text class="acceptance-line">{{ labels[check.code] }}：{{ results[check.result] }} · {{ check.remark }}</text></view>
      <view v-for="(photo,index) in detail.content.photos" :key="photo.assetId"><text class="acceptance-line">照片{{ index+1 }}：{{ positions[photo.position] }} {{ photo.remark }}</text><image v-if="images[photo.assetId]" :src="images[photo.assetId]" mode="widthFix" class="acceptance-photo" @tap="preview(photo.assetId)" /><text v-else>照片未加载，请刷新后再签署</text></view>
      <view v-for="damage in detail.content.damages" :key="damage.id"><text class="acceptance-line">损坏：{{ damage.position }} · {{ damage.description }} · {{ comparisons[damage.comparison] }}</text><button class="acceptance-button photo-button" size="mini" @tap="preview(damage.overviewAssetId)">全景照片</button><button class="acceptance-button photo-button" size="mini" @tap="preview(damage.detailAssetId)">特写照片</button></view>
      <text class="acceptance-line">结论：{{ conclusions[detail.content.conclusion] }} · {{ detail.content.remark }}</text>
      <AcceptanceSignaturePad v-if="detail.status === 'awaiting_signatures' && !detail.signed && allPhotosLoaded && !busy" :key="taskId+'-'+detail.version" :version="detail.version" :content-hash="detail.contentHash" :submit-signature="sign" @signed="afterSign" />
      <text v-if="detail.signed && detail.status !== 'completed'" class="acceptance-line">本人已确认，等待工作人员完成签字</text>
      <text v-if="detail.status === 'completed'" class="acceptance-line">双方已确认，订单节点已完成</text>
      <view v-if="detail.status === 'awaiting_signatures'">
        <textarea class="refusal-input" v-model="refusalReason" :disabled="busy" :maxlength="1000" placeholder="如有异议，请说明实际车况与记录不一致之处（至少5字）" />
        <button class="acceptance-button danger" :disabled="busy || refusalReason.trim().length < 5" @tap="refuse">有异议，暂不确认</button>
      </view>
      <text v-if="detail.status === 'disputed'" class="acceptance-line">异议已提交，本次验收暂停，等待工作人员核实。更正后需重新阅读确认。</text>
    </view>
  </view>
</template>
<script setup>
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { get,post } from '../../utils/request'
import { API_BASE_URL } from '../../config/api'
import AcceptanceSignaturePad from '../../components/business/AcceptanceSignaturePad.vue'
const orderId=ref(''),taskId=ref(''),records=ref([]),detail=ref(null),images=ref({}),allPhotosLoaded=ref(false),busy=ref(false),message=ref('')
const refusalReason=ref('')
const firstUnsignedTaskId = computed(() => records.value.find(record => !record.signed)?.taskId)
const actionLabels={pickup:'取车交付',return:'还车接收',cooperation_intake:'合作停车入场接收',cooperation_exit:'合作停车离场交付',cooperation_pickup:'合作车辆取车交付',cooperation_return:'合作车辆还车接收'}
const labels={exterior:'车身外观与玻璃',tyres:'轮胎与仪表',interior:'内饰及清洁',equipment:'房车电器与水路',inventory:'钥匙证件及随车物品'}
const results={unchecked:'未检查',normal:'正常',abnormal:'异常',not_applicable:'不适用'},positions={front:'车头',rear:'车尾',left:'左侧',right:'右侧',interior:'内饰',dashboard:'仪表',equipment:'设备',other:'其他'}
const comparisons={unverified:'待核实',existing:'已有损坏',new_or_worse:'新增或加重'},conclusions={pending:'待检查',normal:'正常交接',exception:'异常待处理',refused:'拒绝确认'}
const path=()=>'/v1/vehicle-acceptances/'+encodeURIComponent(taskId.value)
onLoad(options=>{orderId.value=options.orderId||'';taskId.value=options.taskId||'';if(!uni.getStorageSync('token')){const query=orderId.value?'orderId='+encodeURIComponent(orderId.value):'taskId='+encodeURIComponent(taskId.value);uni.navigateTo({url:'/pages/auth/login?redirect='+encodeURIComponent('/pages/order/acceptance?'+query)});return}loadList()})
async function loadList(){if(!orderId.value){if(taskId.value)await open(taskId.value);return}busy.value=true;message.value='';try{const response=await get('/v1/orders/'+encodeURIComponent(orderId.value)+'/vehicle-acceptances');records.value=response.data;if(!records.value.length)message.value='当前订单暂无待确认的验收单'}catch(e){message.value=e.message||'加载失败'}finally{busy.value=false}}
async function open(id){busy.value=true;detail.value=null;images.value={};allPhotosLoaded.value=false;message.value='';taskId.value=id;try{const response=await get(path());detail.value=response.data;const content=detail.value.content;const ids=[...new Set([...content.photos.map(p=>p.assetId),...content.damages.flatMap(d=>[d.overviewAssetId,d.detailAssetId]).filter(Boolean)])];for(const assetId of ids){const downloaded=await new Promise((resolve,reject)=>uni.downloadFile({url:API_BASE_URL+path()+'/photos/'+encodeURIComponent(assetId),header:{Authorization:'Bearer '+uni.getStorageSync('token')},success:resolve,fail:reject}));if(downloaded.statusCode!==200)throw new Error('照片加载失败，请重试');images.value[assetId]=downloaded.tempFilePath}allPhotosLoaded.value=true}catch(e){message.value=e.message||'读取验收资料失败'}finally{busy.value=false}}
function preview(id){if(images.value[id])uni.previewImage({urls:[images.value[id]]})}
const sign=body=>post(path()+'/sign',body)
async function refuse(){
  const confirmed=await new Promise(resolve=>uni.showModal({title:'提交验收异议',content:'提交后本次交接暂停确认，由工作人员核实处理。',success:result=>resolve(result.confirm),fail:()=>resolve(false)}))
  if(!confirmed)return
  busy.value=true;message.value=''
  try{await post(path()+'/refuse',{expectedVersion:detail.value.version,contentHash:detail.value.contentHash,reason:refusalReason.value});refusalReason.value='';await open(taskId.value)}catch(e){message.value=e.message||'提交失败，请重试'}finally{busy.value=false}
}
async function afterSign(){message.value='本人签字已保存';await open(taskId.value);await loadList()}
</script>
<style scoped lang="scss">
.acceptance-page {
  box-sizing: border-box;
  min-height: 100vh;
  padding: $uni-spacing-md;
  background: $dd-bg;
  color: $dd-ink;
  font-size: $dd-mini-body;
  line-height: $dd-leading-body;
}

.acceptance-section {
  margin-top: $uni-spacing-md;
  padding: $uni-spacing-md;
  background: $dd-surface;
  border: 1px solid $dd-line;
  border-radius: $dd-radius-lg;
}

.acceptance-title {
  display: block;
  font-weight: 600;
  font-size: $dd-mini-title;
}

.acceptance-line {
  display: block;
  margin: $uni-spacing-sm 0;
  overflow-wrap: anywhere;
}

.acceptance-photo {
  display: block;
  width: 100%;
  border-radius: $dd-radius;
}

.acceptance-button {
  min-height: 88rpx;
  margin: $uni-spacing-sm 0 0;
  border: 1px solid $dd-teal-700;
  border-radius: $dd-radius;
  background: $dd-surface;
  color: $dd-teal-700;
  font-size: $dd-mini-button;
}

.acceptance-button.primary {
  border-color: $dd-orange-600;
  background: $dd-orange-600;
  color: $dd-surface;
}

.acceptance-button.danger {
  border-color: $dd-danger;
  color: $dd-danger;
}

.acceptance-button::after {
  border: 0;
}

.acceptance-button.photo-button {
  display: inline-flex;
  align-items: center;
  min-height: 64rpx;
  margin: 0 $uni-spacing-xs $uni-spacing-xs 0;
  font-size: $dd-mini-support;
}

.refusal-input {
  box-sizing: border-box;
  width: 100%;
  min-height: 128rpx;
  padding: $uni-spacing-sm;
  border: 1px solid $dd-line;
  border-radius: $dd-radius;
  background: $dd-surface;
  font-size: $dd-mini-body;
}
</style>

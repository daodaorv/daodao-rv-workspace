<template>
  <view class="acceptance-page">
    <text v-if="message" class="acceptance-line">{{ message }}</text>
    <button v-if="enabled" class="acceptance-button" :disabled="busy" @tap="loadList">刷新验收单</button>
    <view v-for="record in records" :key="record.taskId" class="acceptance-section">
      <text class="acceptance-title">{{ actionLabels[record.action] || '车辆交接' }} · {{ record.taskNo }}</text>
      <button class="acceptance-button" :class="{ primary: !detail && record.taskId === firstUnsignedTaskId }" :disabled="busy" @tap="open(record.taskId)">{{ record.signed ? '查看已签资料' : '查看并签字' }}</button>
    </view>
    <view v-if="detail" class="acceptance-section">
      <text class="acceptance-line acceptance-title">{{ actionLabels[detail.context?.intakeScene || detail.action] || '车辆交接' }} · {{ detail.taskNo }} · 版本{{ detail.version }}</text>
      <text class="acceptance-line">里程：{{ detail.content.mileage }}公里</text>
      <text class="acceptance-line">油量：{{ detail.content.fuelPercent ?? '未记录' }} · 电量：{{ detail.content.batteryPercent ?? '未记录' }} · 水量：{{ detail.content.waterPercent ?? '未记录' }}</text>
      <view v-if="detail.content.templateVersion === 'vehicle-acceptance-v2'">
        <text class="acceptance-line">实际车辆：{{ detail.context?.licensePlate || '未登记车牌' }} {{ detail.context?.vin || '' }}</text>
        <text v-for="item in detail.context?.intakeDetails" :key="item.label" class="acceptance-line">{{ item.label }}：{{ item.value }}</text>
        <text class="acceptance-line">交接时间：{{ localTime(detail.content.handoverAt) }} 下次保养：{{detail.content.nextMaintenanceMileage ?? '未记录'}} 公里</text>
        <text class="acceptance-line">尿素状态：{{ureaNames[detail.content.urea] || '未记录'}}</text>
        <text class="acceptance-title">随车物品与钥匙</text>
        <text v-for="entry in detail.content.inventory" :key="entry.code" class="acceptance-line">{{ detail.definitions?.inventory?.find(v=>v.code===entry.code)?.label || '随车物品' }} {{ entry.quantity ?? '未清点' }} {{ entry.state }} {{entry.remark}}</text>
        <text v-for="(entry,i) in detail.content.extras" :key="i" class="acceptance-line">{{entry.name}} {{entry.quantity}} {{entry.state}}</text>
        <text v-if="detail.baseline" class="acceptance-line">对照交车验收单第 {{detail.baseline.version}} 版</text>
        <text class="acceptance-title">车辆功能核验</text>
      </view>      <view v-for="check in detail.content.checks" :key="check.code"><text class="acceptance-line">{{ detail.definitions?.checks?.find(item=>item.code===check.code)?.label || labels[check.code] || '检查项目' }}：{{ results[check.result] }} · {{ check.remark }}</text></view>
      <view v-for="(photo,index) in detail.content.photos" :key="photo.assetId"><text class="acceptance-line">照片{{ index+1 }}：{{ photo.label || positions[photo.position] }} {{ photo.remark }}</text><image v-if="images[photo.assetId]" :src="images[photo.assetId]" mode="widthFix" class="acceptance-photo" @tap="preview(photo.assetId)" /><text v-else>照片未加载，请刷新后再签署</text></view>
      <view v-for="damage in detail.content.damages" :key="damage.id"><text class="acceptance-line">损坏：{{ positions[damage.side] }} {{ damage.position }} {{ damageKinds[damage.type] }} · {{ damage.description }} · {{ comparisons[damage.comparison] }} {{ damage.disposition === 'repair' ? '· 转维修处理' : '' }}</text><button class="acceptance-button photo-button" size="mini" @tap="preview(damage.overviewAssetId)">全景照片</button><button class="acceptance-button photo-button" size="mini" @tap="preview(damage.detailAssetId)">特写照片</button></view>
      <text class="acceptance-line">结论：{{ conclusions[detail.content.conclusion] }} · {{ detail.content.remark }}</text>
      <view v-if="differences.length"><text class="acceptance-title">交还差异</text><text v-for="line in differences" :key="line" class="acceptance-line">{{line}}</text></view><view v-if="detail.fees?.length"><text class="acceptance-title">本版费用依据</text><text class="acceptance-line">冻结时待客户确认合计：¥{{ (pendingFeeTotal / 100).toFixed(2) }}</text><text v-for="f in detail.fees" :key="f.id" class="acceptance-line">{{f.reason}} ¥{{(f.amount/100).toFixed(2)}}</text></view><view v-if="detail.content.acknowledgements"><text v-for="ack in confirmedAcks" :key="ack" class="acceptance-line">已确认 · {{ack}}</text></view>
      <text v-if="detail.content.decision" class="acceptance-line">现场接收：{{ decisions[detail.content.decision] }}</text>
      <view v-if="detail.content.decision === 'conditional'">
        <text v-if="detail.content.custodyContact" class="acceptance-line">车辆保管人：{{ detail.content.custodyContact }}</text>
        <text v-if="detail.content.followupContact" class="acceptance-line">整改跟进人：{{ detail.content.followupContact }}</text>
      </view>
      <AcceptanceSignaturePad v-if="detail.status === 'awaiting_signatures' && !detail.signed && allPhotosLoaded && !busy" :key="taskId+'-'+detail.version" :version="detail.version" :content-hash="detail.contentHash" :submit-signature="sign" @signed="afterSign" />
      <text v-if="detail.status === 'awaiting_signatures'" class="acceptance-line">本人：{{ detail.signed ? '已签署' : '待签署' }} · 门店经办人：{{ detail.staffSigned ? '已签署' : '待签署' }}</text>
      <text v-if="detail.signed && detail.status === 'awaiting_signatures' && !detail.staffSigned" class="acceptance-line">本人已确认，等待工作人员完成签字</text>
      <text v-if="detail.status === 'completed'" class="acceptance-line">双方已确认本版验收单</text>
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
const enabled = import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED === 'true'
const orderId=ref(''),taskId=ref(''),records=ref([]),detail=ref(null),images=ref({}),allPhotosLoaded=ref(false),busy=ref(false),message=ref('')
const refusalReason=ref('')
const decisions={accepted:'接收',conditional:'附问题接收',reinspect:'整改复验',rejected:'拒收'},ureaNames={full:'已加满',refill:'需补充',not_applicable:'不适用'}
const ackLabels={inspection:'功能核验与随车清单',terms:'交接约定及差异',training:'车辆使用培训',trialDrive:'试驾',safety:'安全告知'}
const differences = computed(() => {
  const record = detail.value
  const baseline = record?.baseline?.content
  if (!baseline || !record.content) return []
  const lines = []
  for (const item of record.content.inventory || []) {
    const previous = baseline.inventory?.find(entry => entry.code === item.code)
    if (!previous) continue
    const label = record.definitions?.inventory?.find(entry => entry.code === item.code)?.label || '随车物品'
    if (previous.quantity !== item.quantity) lines.push(`${label}：交出 ${previous.quantity ?? '未清点'}，收回 ${item.quantity ?? '未清点'}`)
    if (previous.state && item.state && previous.state !== item.state) lines.push(`${label}：交车${previous.state}，还车${item.state}`)
  }
  for (const check of record.content.checks || []) {
    const previous = baseline.checks?.find(entry => entry.code === check.code)
    if (!previous || previous.result === check.result) continue
    const label = record.definitions?.checks?.find(entry => entry.code === check.code)?.label || '检查项'
    lines.push(`${label}：交车${results[previous.result]}，还车${results[check.result]}`)
  }
  return lines
})
const pendingFeeTotal = computed(() => (detail.value?.fees || [])
  .filter(fee => fee.status === 'pending_confirmation')
  .reduce((total, fee) => total + fee.amount, 0))
const confirmedAcks=computed(()=>Object.entries(ackLabels).filter(([key])=>detail.value?.content.acknowledgements?.[key]).map(([,name])=>name))
function localTime(value){if(!value)return '未记录';const d=new Date(value);return d.toLocaleDateString()+' '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')}
const firstUnsignedTaskId = computed(() => records.value.find(record => !record.signed)?.taskId)
const actionLabels={vehicle_intake:'实车接收',partner_supply:'合作方供车入场',cooperation_service:'合作服务入库',hosting_owner:'托管实车接收',showroom:'样车接收',consignment:'寄售入场',hosting_verify:'托管车入场',sample_intake:'样车入场',consignment_intake:'寄售入场',pickup:'取车交付',return:'还车接收',cooperation_intake:'合作停车入场接收',cooperation_exit:'合作停车离场交付',cooperation_pickup:'合作车辆取车交付',cooperation_return:'合作车辆还车接收'}
const labels={exterior:'车身外观与玻璃',tyres:'轮胎与仪表',interior:'内饰及清洁',equipment:'房车电器与水路',inventory:'钥匙证件及随车物品'}
const results={unchecked:'未检查',normal:'正常',abnormal:'异常',not_applicable:'不适用'},positions={front:'车头',rear:'车尾',left:'左侧',right:'右侧',interior:'内饰',dashboard:'仪表',equipment:'设备',other:'其他'}
const damageKinds={scratch:'划痕',crack:'裂痕',dent:'凹痕',paint:'油漆脱落'}
const comparisons={new:'新增损伤',worsened:'旧伤加重',unverified:'待核实',existing:'已有损坏',new_or_worse:'新增或加重'},conclusions={pending:'待检查',normal:'正常交接',exception:'异常待处理',refused:'拒绝确认'}
const path=()=>'/v1/vehicle-acceptances/'+encodeURIComponent(taskId.value)
const directTaskId = ref('')
onLoad(options => {
  if (!enabled) {
    message.value = '车辆交接验收暂未开放'
    return
  }
  orderId.value = options.orderId || ''
  directTaskId.value = options.taskId || ''
  if (!uni.getStorageSync('token')) {
    const query = []
    if (orderId.value) query.push('orderId=' + encodeURIComponent(orderId.value))
    if (directTaskId.value) query.push('taskId=' + encodeURIComponent(directTaskId.value))
    const target = '/pages/order/acceptance' + (query.length ? '?' + query.join('&') : '')
    uni.navigateTo({url: '/pages/auth/login?redirect=' + encodeURIComponent(target)})
    return
  }
  loadList()
})
async function loadList() {
  if (!enabled) return
  const selected = taskId.value || directTaskId.value
  busy.value = true
  message.value = ''
  try {
    if (orderId.value) {
      const response = await get('/v1/orders/' + encodeURIComponent(orderId.value) + '/vehicle-acceptances')
      records.value = response.data
    } else if (!directTaskId.value) {
      const response = await get('/v1/vehicle-intakes')
      records.value = response.data.items.map(i => ({taskId: i.taskId, taskNo: i.task.taskNo, action: i.scene, signed: i.signed}))
    }
    if (selected && (selected === directTaskId.value || records.value.some(item => item.taskId === selected))) {
      await open(selected)
    } else {
      taskId.value = ''
      detail.value = null
      if (!records.value.length) message.value = orderId.value ? '当前订单暂无待确认的验收单' : '暂无需要您确认的入场单'
    }
  } catch (error) {
    detail.value = null
    records.value = []
    message.value = error.message || '读取验收资料失败，请重试'
  } finally {
    busy.value = false
  }
}
async function open(id){busy.value=true;detail.value=null;images.value={};allPhotosLoaded.value=false;message.value='';taskId.value=id;try{const response=await get(path());detail.value=response.data;const content=detail.value.content;const ids=[...new Set([...content.photos.map(p=>p.assetId),...content.damages.flatMap(d=>[d.overviewAssetId,d.detailAssetId]).filter(Boolean)])];for(const assetId of ids){const downloaded=await new Promise((resolve,reject)=>uni.downloadFile({url:API_BASE_URL+path()+'/photos/'+encodeURIComponent(assetId),header:{Authorization:'Bearer '+uni.getStorageSync('token')},success:resolve,fail:reject}));if(downloaded.statusCode!==200)throw new Error('照片加载失败，请重试');images.value[assetId]=downloaded.tempFilePath}allPhotosLoaded.value=true}catch(e){message.value=e.message||'读取验收资料失败'}finally{busy.value=false}}
function preview(id){if(images.value[id])uni.previewImage({urls:[images.value[id]]})}
const sign=body=>post(path()+'/sign',body)
async function refuse(){
  const confirmed=await new Promise(resolve=>uni.showModal({title:'提交验收异议',content:'提交后本次交接暂停确认，由工作人员核实处理。',success:result=>resolve(result.confirm),fail:()=>resolve(false)}))
  if(!confirmed)return
  busy.value=true;message.value=''
  try{await post(path()+'/refuse',{expectedVersion:detail.value.version,contentHash:detail.value.contentHash,reason:refusalReason.value});refusalReason.value='';await open(taskId.value)}catch(e){message.value=e.message||'提交失败，请重试'}finally{busy.value=false}
}
async function afterSign(){message.value='本人签字已保存';await loadList()}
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
  color: var(--dd-action-primary-text);
}
.acceptance-button.primary:not([disabled]):hover,
.acceptance-button.primary:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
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

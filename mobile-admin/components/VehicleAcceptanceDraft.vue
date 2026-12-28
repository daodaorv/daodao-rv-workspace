<template>
  <view class="acceptance-draft" :class="{ 'direction-b-handoff': directionBHandoff }">
    <button v-if="!autoOpen || !shown || !payload?.editable || stale" size="mini" :class="{ 'handoff-primary': !shown }" :disabled="busy" @click="load">{{ !shown ? '统一验收资料' : payload?.editable ? '重新加载验收草稿' : '刷新验收进度' }}</button>
    <text v-if="message" class="acceptance-note">{{ message }}</text>
    <view v-if="shown && content">
      <text class="acceptance-note">{{ payload.taskNo }} · 版本{{ version }} · 保存不代表完成订单</text>
      <view v-if="!v2" class="acceptance-steps">
        <button v-for="(label,index) in steps" :key="label" size="mini" :type="step === index && !directionBHandoff ? 'primary' : 'default'" :class="{ 'handoff-step-active': step === index }" :disabled="busy" @click="goStep(index)">{{ index + 1 }}. {{ label }}</button>
      </view>
      <AcceptanceV2Fields v-if="v2" :content="content" :payload="payload" :version="version" :disabled="!payload.editable || busy" :path="path()" @pending="pendingPhotos=$event" @save="save" @freeze="freeze"><template #fees><PickupChargePanel v-if="orderId && payload.editable && payload.action === 'pickup' && payload.orderStatus === 'ready'" :orderId="orderId" @charged="reloadFees"/><ReturnChargePanel v-if="orderId && payload.action === 'return'" :orderId="orderId" :taskId="taskId" :editable="payload.editable && !busy" :canReceive="['in_use','suspended','settled_pending_payment'].includes(payload.orderStatus) && !['completed','cancelled'].includes(payload.taskStatus)" :vehicleId="payload.context?.vehicleId" @charged="reloadFees"/><slot name="fees"/></template></AcceptanceV2Fields><text v-else class="acceptance-note">第 {{ step + 1 }} 步，共 {{ steps.length }} 步：{{ steps[step] }}</text>
      <view v-if="!v2 && step === 0">
      <view v-for="field in fields" :key="field.key" class="acceptance-field">
        <text>{{ field.label }}</text>
        <input type="digit" :disabled="!payload.editable || busy" :value="content[field.key] == null ? '' : String(content[field.key])" @input="setNumber(field.key, $event.detail.value)" />
      </view>
      <view v-for="check in content.checks" :key="check.code" class="acceptance-field">
        <text>{{ labels[check.code] }}</text>
        <picker :disabled="!payload.editable || busy" :range="resultLabels" :value="resultCodes.indexOf(check.result)" @change="check.result=resultCodes[Number($event.detail.value)]"><view class="acceptance-choice">{{ resultLabels[resultCodes.indexOf(check.result)] }}</view></picker>
        <input v-model="check.remark" :disabled="!payload.editable || busy" placeholder="检查说明或异常原因" :maxlength="1000" />
      </view>
      <textarea v-model="content.remark" :disabled="!payload.editable || busy" placeholder="交接说明" :maxlength="2000" />
      </view>
      <view v-if="!v2 && step === 1">
      <picker :range="photoLabels" :value="photoPosition" :disabled="busy || !payload.editable" @change="photoPosition=Number($event.detail.value)"><view class="acceptance-choice">照片部位：{{ photoLabels[photoPosition] }}</view></picker>
      <button class="handoff-primary handoff-photo" :disabled="busy || !payload.editable" @click="uploadPhoto">从相册补传照片</button>
      <view v-for="(photo,index) in content.photos" :key="photo.assetId" class="acceptance-field">
        <text>照片{{ index+1 }} · {{ photoLabels[photoCodes.indexOf(photo.position)] }}</text>
        <input v-model="photo.remark" :disabled="busy || !payload.editable" placeholder="照片说明" :maxlength="500" />
        <button size="mini" :disabled="busy" @click="previewPhoto(photo.assetId)">查看照片</button>
        <button size="mini" :disabled="busy || !payload.editable" @click="content.photos.splice(index,1)">移出当前草稿</button>
      </view>
      <button size="mini" :disabled="busy || !payload.editable" @click="addDamage">添加局部损坏</button>
      <view v-for="(damage,index) in content.damages" :key="damage.id" class="acceptance-field">
        <text>损坏{{ index+1 }}</text>
        <input v-model="damage.position" :disabled="busy || !payload.editable" placeholder="损坏部位" :maxlength="100" />
        <textarea v-model="damage.description" :disabled="busy || !payload.editable" placeholder="损坏程度与异议" :maxlength="1000" />
        <picker :disabled="busy || !payload.editable" :range="['待核实','已有损坏','新增或加重']" @change="damage.comparison=['unverified','existing','new_or_worse'][Number($event.detail.value)]"><view class="acceptance-choice">对照：{{ {unverified:'待核实',existing:'已有损坏',new_or_worse:'新增或加重'}[damage.comparison] }}</view></picker>
        <picker :disabled="busy || !payload.editable" :range="content.photos.map((p,n)=>'照片'+(n+1)+' '+p.remark)" @change="damage.overviewAssetId=content.photos[Number($event.detail.value)].assetId"><view class="acceptance-choice">全景：{{ photoNumber(damage.overviewAssetId) }}</view></picker>
        <picker :disabled="busy || !payload.editable" :range="content.photos.map((p,n)=>'照片'+(n+1)+' '+p.remark)" @change="damage.detailAssetId=content.photos[Number($event.detail.value)].assetId"><view class="acceptance-choice">特写：{{ photoNumber(damage.detailAssetId) }}</view></picker>
        <button size="mini" :disabled="busy || !payload.editable" @click="content.damages.splice(index,1)">移除损坏记录</button>
      </view>
      </view>
      <view v-show="v2 || step === 2">
      <text class="acceptance-note">已记录 {{ content.photos.length }} 张照片、{{ content.damages.length }} 处局部损坏，可返回前两步核对。</text>
      <picker v-if="!v2" :disabled="busy || !payload.editable" :range="['待检查','正常交接','有异常待处理','拒绝确认']" @change="content.conclusion=['pending','normal','exception','refused'][Number($event.detail.value)]"><view class="acceptance-choice">验收结论：{{ {pending:'待检查',normal:'正常交接',exception:'有异常待处理',refused:'拒绝确认'}[content.conclusion] }}</view></picker>
      <text v-for="issue in readiness" :key="issue" class="acceptance-note">{{ issue }}</text>

      <button v-if="!v2 && payload.editable && version" class="handoff-primary" :disabled="busy || pendingPhotos" @click="freeze">核对并冻结签署版本</button>
      <AcceptanceSignaturePad v-if="payload.record?.status === 'awaiting_signatures' && !payload.record.staffSigned" :version="version" :contentHash="payload.record.contentHash" :submitSignature="sign" :directionBHandoff="directionBHandoff" @signed="afterSign" />
      <text v-if="payload.record?.status === 'awaiting_signatures' && payload.record.staffSigned" class="acceptance-note">工作人员已签署，等待授权交接人确认</text>
      <text v-if="payload.record?.status === 'completed'" class="acceptance-note">双方已签署，本次交接验收已完成</text>
      <text v-if="['disputed','awaiting_signatures'].includes(payload.record?.status)" class="acceptance-note">此版本已冻结。如需修改验收资料或费用，请联系有权限的 PC 管理员建立更正版本。</text><text v-if="payload.record?.status === 'disputed'" class="acceptance-note">客户异议：{{ payload.disputeReason || '请联系客户核实' }}。订单节点未完成，请核实异议并联系 PC 管理员处理。</text>
      </view>
      <view v-if="!v2" class="acceptance-steps">
        <button v-if="step > 0" size="mini" :disabled="busy" @click="goStep(step - 1)">上一步</button>
        <button v-if="step < steps.length - 1" size="mini" :disabled="busy" @click="goStep(step + 1)">下一步</button>
        <button v-if="payload.editable" size="mini" :class="{ 'handoff-primary': step === 0 || (step === 2 && !version) }" :disabled="busy" @click="save">保存验收草稿</button>
      </view>
    </view>
  </view>
</template>
<script setup>
import { onBeforeUnmount, ref } from 'vue'
import { getSessionAccountId, request, uploadPhoto as uploadAcceptancePhoto, downloadPhoto } from '../utils/api.js'
const get = path => request(path)
const put = (path, data) => request(path, { method: 'PUT', data })
const post = (path, data) => request(path, { method: 'POST', data })
import PickupChargePanel from './PickupChargePanel.vue'
import ReturnChargePanel from './ReturnChargePanel.vue'
import AcceptanceV2Fields from './AcceptanceV2Fields.vue'
import AcceptanceSignaturePad from './AcceptanceSignaturePad.vue'
const emit = defineEmits(['refreshed'])
const props = defineProps({
  taskId: { type: String, required: true },
  directionBHandoff: Boolean, orderId:String, autoOpen:Boolean,
})
const shown=ref(false),busy=ref(false),message=ref(''),content=ref(null),payload=ref(null),version=ref(0),readiness=ref([])
const v2=ref(false);const pendingPhotos=ref(false);const stale=ref(false)
const steps = ['车辆检查', '照片与损坏', '结论与签署']
const step = ref(0)
function goStep(index) {
  if (busy.value || !Number.isInteger(index) || index < 0 || index >= steps.length) return
  step.value = index
}
const labels={exterior:'车身外观与玻璃',tyres:'轮胎与仪表',interior:'内饰及清洁',equipment:'房车电器与水路',inventory:'钥匙证件及随车物品'}
const resultLabels=['未检查','正常','异常','不适用'],resultCodes=['unchecked','normal','abnormal','not_applicable']
const fields=[{key:'mileage',label:'里程（公里）'},{key:'fuelPercent',label:'油量（%）'},{key:'batteryPercent',label:'电量（%）'},{key:'waterPercent',label:'水量（%）'}]
const photoPosition=ref(0),photoLabels=['车头','车尾','左侧','右侧','内饰','仪表','设备','局部特写或其他'],photoCodes=['front','rear','left','right','interior','dashboard','equipment','other']
const path=()=>`/ops/v1/tasks/${encodeURIComponent(props.taskId)}/acceptance`
const actor = getSessionAccountId(), task = props.taskId
const offlineKey = 'acceptance-draft:' + actor + ':' + task
if (props.autoOpen) Promise.resolve().then(load)
let active = true
onBeforeUnmount(() => { active = false })
function ensureCurrent() {
  if (!active || !actor || actor !== getSessionAccountId() || task !== props.taskId) throw new Error('交接记录或登录员工已变更，请重新打开')
}
const sign = body => { ensureCurrent(); return post(path()+'/sign', body) }
async function reloadFees() {
  try {
    ensureCurrent()
    const latest = await get(path())
    ensureCurrent()
    if (latest.editable === false || JSON.stringify([payload.value.context, payload.value.baseline]) !== JSON.stringify([latest.context, latest.baseline])) {
      stale.value = true
      message.value = '交接资料已变化，请重新加载并核对实车及交车基准'
      return
    }
    payload.value.fees = latest.fees
    payload.value.contextToken = latest.contextToken
  } catch (error) {
    message.value = error.message || '费用已提交，刷新金额失败，请重新读取'
  }
}
async function refresh() {
  ensureCurrent()
  const data = await get(path())
  ensureCurrent()
  stale.value = false
  payload.value = data
  content.value = (data.editable ? data.draftContent : null) ?? data.record?.content ?? data.template
  v2.value=content.value?.templateVersion==='vehicle-acceptance-v2'
  version.value = data.record?.version ?? 0
  const local = v2.value && data.editable ? uni.getStorageSync(offlineKey) : null
  if (local && data.editable && local.version === version.value && local.contextToken === data.contextToken && local.content?.templateVersion === content.value.templateVersion) {
    const choice = await new Promise(resolve => uni.showModal({title:'发现本机草稿',content:'上次保存未同步，是否恢复本机填写的内容？',confirmText:'恢复草稿',cancelText:'用服务器版',success:resolve,fail:()=>resolve({})}))
    ensureCurrent()
    if (choice.confirm) content.value = local.content
    else if (choice.cancel) uni.removeStorageSync(offlineKey)
  } else if (local && (!data.editable || local.version !== version.value || local.contextToken !== data.contextToken)) {
    message.value = '服务器版本已更新，已加载当前版本'
  }
  readiness.value = data.readiness
  if (data.record && ['awaiting_signatures','completed','disputed'].includes(data.record.status)) step.value = 2
  shown.value = true
  emit('refreshed', data)
}
async function afterSign() {
  try {
    await refresh()
  } catch (error) {
    message.value = error.message || '刷新验收进度失败'
  }
}
async function freeze(){if(busy.value)return;busy.value=true;message.value='';try{ensureCurrent();const saved=await put(path(),{expectedVersion:version.value,expectedContextToken:payload.value?.contextToken,content:content.value});ensureCurrent();version.value=saved.version;await post(path()+'/freeze',{expectedVersion:version.value});await refresh()}catch(e){stale.value=e.statusCode===409;message.value=stale.value ? (e.message+'。请重新加载并核对当前版本') : (e.message||'冻结失败，请核对资料')}finally{busy.value=false}}
function photoNumber(id){const index=content.value.photos.findIndex(photo=>photo.assetId===id);return index<0?'请选择照片':'照片'+(index+1)}
function addDamage(){content.value.damages.push({id:'damage-'+Date.now()+'-'+Math.random().toString(36).slice(2),position:'',description:'',comparison:'unverified',overviewAssetId:null,detailAssetId:null})}
async function uploadPhoto(){
  if(busy.value)return
  busy.value=true;message.value=''
  try{
    ensureCurrent()
    const selected=await new Promise((resolve,reject)=>uni.chooseImage({count:1,sizeType:['compressed'],sourceType:['album'],success:resolve,fail:reject}))
    ensureCurrent()
    const position=photoCodes[photoPosition.value]
    const photo = await uploadAcceptancePhoto(path() + '/photos?source=album&label='+encodeURIComponent(photoLabels[photoPosition.value])+'&requestKey='+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2), selected.tempFilePaths[0])
    ensureCurrent()
    content.value.photos.push({assetId:photo.id,position,remark:''});message.value='照片已上传，请保存草稿'
  }catch(e){message.value=(e.errMsg||'').includes('cancel')?'已取消拍照':e.message||'照片上传失败，请重试'}finally{busy.value=false}
}
async function previewPhoto(id){
  busy.value=true
  try {
    ensureCurrent()
    const filePath = await downloadPhoto(path() + '/photos/' + encodeURIComponent(id))
    ensureCurrent()
    uni.previewImage({ urls: [filePath] })
  } catch (error) {
    message.value = error.message || '照片加载失败'
  } finally {
    busy.value = false
  }
}
function setNumber(key,value){content.value[key]=value.trim()===''?null:Number(value)}
async function load(){
  if(shown.value && payload.value?.editable){
    const result=await new Promise(resolve=>uni.showModal({title:'重新加载',content:'重新加载会覆盖尚未保存的修改。',success:resolve,fail:()=>resolve({confirm:false})}))
    if(!result.confirm)return
  }
  busy.value=true;message.value=''
  try{await refresh()}
  catch(e){message.value=e.message||'加载失败'}finally{busy.value=false}
}
async function save() {
  if (busy.value) return
  busy.value = true
  message.value = ''
  try {
    ensureCurrent()
    const data = await put(path(), {expectedVersion: version.value, expectedContextToken: payload.value?.contextToken, content: content.value})
    ensureCurrent()
    version.value = data.version
    readiness.value = data.readiness
    uni.removeStorageSync(offlineKey)
    message.value = '草稿已保存，订单状态未变更'
  } catch (e) {
    stale.value = e.statusCode === 409
    message.value = stale.value ? (e.message + '。请重新加载并核对当前版本') : (e.message || '保存失败')
    if (!e.statusCode && active && actor && actor === getSessionAccountId() && task === props.taskId && v2.value) {
      try {
        uni.setStorageSync(offlineKey, {version: version.value, contextToken: payload.value?.contextToken, content: JSON.parse(JSON.stringify(content.value))})
        message.value += '。表单已暂存在本机，请恢复网络后重新保存'
      } catch { message.value += '。本机暂存失败，请保留页面重试' }
    }
  } finally { busy.value = false }
}
</script>
<style scoped>
.acceptance-draft { margin: 16rpx 0; }
.acceptance-steps { display:flex; flex-wrap:wrap; gap:8rpx; margin:16rpx 0; }
.acceptance-steps button { margin:0; }
.acceptance-field { margin: 18rpx 0; }
.acceptance-note { display: block; margin: 12rpx 0; color: #596579; font-size: 26rpx; }
.acceptance-choice { padding: 16rpx; background: #f2f5f8; color: #24344b; }
.direction-b-handoff {
  padding: 24rpx;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius-lg);
  background: var(--dd-surface);
  box-shadow: var(--dd-shadow-card);
  color: var(--dd-ink);
  font-size: var(--dd-mobile-body);
}
.direction-b-handoff .acceptance-note { color: var(--dd-text-secondary); }
.direction-b-handoff .acceptance-field { margin: 24rpx 0; }
.direction-b-handoff .acceptance-field > text { display: block; margin-bottom: 8rpx; }
.direction-b-handoff .acceptance-choice,
.direction-b-handoff input,
.direction-b-handoff textarea {
  box-sizing: border-box;
  min-height: 96rpx;
  width: 100%;
  padding: 16rpx;
  margin-bottom: 8rpx;
  background: var(--dd-bg);
  color: var(--dd-ink);
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  font-size: var(--dd-mobile-body);
}
.direction-b-handoff .acceptance-choice { display: flex; align-items: center; }
.direction-b-handoff input:focus,
.direction-b-handoff textarea:focus { border-color: var(--dd-action-primary); }
.direction-b-handoff button {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 88rpx;
  padding: 12rpx 16rpx;
  background: var(--dd-surface);
  color: var(--dd-nav);
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  font-size: var(--dd-mobile-body);
  line-height: var(--dd-leading-title);
  white-space: normal;
}
.direction-b-handoff button::after { border: 0; }
.direction-b-handoff .handoff-step-active {
  background: var(--dd-teal-100);
  border-color: var(--dd-teal-600);
}
.direction-b-handoff .handoff-primary {
  background: var(--dd-action-primary);
  border-color: var(--dd-action-primary);
  color: var(--dd-action-primary-text);
  font-size: var(--dd-mobile-button);
}
.direction-b-handoff .handoff-primary:not([disabled]):hover,
.direction-b-handoff .handoff-primary:not([disabled]):active,
.direction-b-handoff .handoff-primary.button-hover:not([disabled]) {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
  border-color: var(--dd-orange-700);
}
.direction-b-handoff .handoff-photo { min-height: 96px; width: 100%; }
.direction-b-handoff button[disabled] {
  color: var(--dd-text-secondary);
  background: var(--dd-line-soft);
  border-color: var(--dd-line);
}
</style>

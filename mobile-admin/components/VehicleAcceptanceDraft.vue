<template>
  <view class="acceptance-draft">
    <button size="mini" :disabled="busy" @click="load">{{ shown ? '重新加载验收草稿' : '统一验收资料' }}</button>
    <text v-if="message" class="acceptance-note">{{ message }}</text>
    <view v-if="shown && content">
      <text class="acceptance-note">{{ payload.taskNo }} · 版本{{ version }} · 保存不代表完成订单</text>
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
      <picker :range="photoLabels" :value="photoPosition" :disabled="busy || !payload.editable" @change="photoPosition=Number($event.detail.value)"><view class="acceptance-choice">照片部位：{{ photoLabels[photoPosition] }}</view></picker>
      <button :disabled="busy || !payload.editable" @click="uploadPhoto">拍照或选择照片</button>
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
      <picker :disabled="busy || !payload.editable" :range="['待检查','正常交接','有异常待处理','拒绝确认']" @change="content.conclusion=['pending','normal','exception','refused'][Number($event.detail.value)]"><view class="acceptance-choice">验收结论：{{ {pending:'待检查',normal:'正常交接',exception:'有异常待处理',refused:'拒绝确认'}[content.conclusion] }}</view></picker>
      <text v-for="issue in readiness" :key="issue" class="acceptance-note">{{ issue }}</text>
      <button v-if="payload.editable" :disabled="busy" @click="save">保存验收草稿</button>
      <button v-if="payload.editable && version" :disabled="busy" @click="freeze">核对并冻结签署版本</button>
      <AcceptanceSignaturePad v-if="payload.record?.status === 'awaiting_signatures' && !payload.record.staffSigned" :version="version" :content-hash="payload.record.contentHash" :submit-signature="sign" @signed="refresh" />
      <text v-if="payload.record?.status === 'awaiting_signatures' && payload.record.staffSigned" class="acceptance-note">工作人员已签署，等待客户本人确认</text>
      <text v-if="payload.record?.status === 'completed'" class="acceptance-note">双方已签署，订单节点已完成</text>
      <text v-if="payload.record?.status === 'disputed'" class="acceptance-note">客户异议：{{ payload.disputeReason || '请联系客户核实' }}。订单节点未完成，请联系有权限的PC管理人员核实并建立更正版本。</text>
      <AcceptancePaperPanel v-if="payload.record && payload.record.status !== 'draft'" :path="path()" :version="version" :content-hash="payload.record.contentHash" :status="payload.record.status" />
    </view>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { get, put, post, API_BASE_URL } from '../utils/request'
import AcceptanceSignaturePad from './AcceptanceSignaturePad.vue'
import AcceptancePaperPanel from './AcceptancePaperPanel.vue'
import { getAccessToken } from '../utils/session'
const props = defineProps({ taskId: { type: String, required: true } })
const shown=ref(false),busy=ref(false),message=ref(''),content=ref(null),payload=ref(null),version=ref(0),readiness=ref([])
const labels={exterior:'车身外观与玻璃',tyres:'轮胎与仪表',interior:'内饰及清洁',equipment:'房车电器与水路',inventory:'钥匙证件及随车物品'}
const resultLabels=['未检查','正常','异常','不适用'],resultCodes=['unchecked','normal','abnormal','not_applicable']
const fields=[{key:'mileage',label:'里程（公里）'},{key:'fuelPercent',label:'油量（%）'},{key:'batteryPercent',label:'电量（%）'},{key:'waterPercent',label:'水量（%）'}]
const photoPosition=ref(0),photoLabels=['车头','车尾','左侧','右侧','内饰','仪表','设备','局部特写或其他'],photoCodes=['front','rear','left','right','interior','dashboard','equipment','other']
const path=()=>`/ops/v1/tasks/${encodeURIComponent(props.taskId)}/acceptance`
const sign=body=>post(path()+'/sign',body)
async function refresh(){try{const data=await get(path());payload.value=data;content.value=data.record?.content??data.template;version.value=data.record?.version??0;readiness.value=data.readiness}catch(e){message.value=e.message||'刷新失败'}}
async function freeze(){busy.value=true;message.value='';try{const saved=await put(path(),{expectedVersion:version.value,content:content.value});version.value=saved.version;await post(path()+'/freeze',{expectedVersion:version.value});await refresh()}catch(e){message.value=e.message||'冻结失败，请核对资料'}finally{busy.value=false}}
function photoNumber(id){const index=content.value.photos.findIndex(photo=>photo.assetId===id);return index<0?'请选择照片':'照片'+(index+1)}
function addDamage(){content.value.damages.push({id:'damage-'+Date.now()+'-'+Math.random().toString(36).slice(2),position:'',description:'',comparison:'unverified',overviewAssetId:null,detailAssetId:null})}
async function uploadPhoto(){
  busy.value=true;message.value=''
  try{
    const selected=await new Promise((resolve,reject)=>uni.chooseImage({count:1,sizeType:['compressed'],sourceType:['camera','album'],success:resolve,fail:reject}))
    const position=photoCodes[photoPosition.value]
    const result=await new Promise((resolve,reject)=>uni.uploadFile({url:API_BASE_URL+path()+'/photos',filePath:selected.tempFilePaths[0],name:'file',header:{Authorization:'Bearer '+getAccessToken()},success:resolve,fail:reject}))
    const data=JSON.parse(result.data)
    if(result.statusCode>=400||data.code!==0)throw new Error(data.message||'照片上传失败')
    content.value.photos.push({assetId:data.data.id,position,remark:''});message.value='照片已上传，请保存草稿'
  }catch(e){message.value=(e.errMsg||'').includes('cancel')?'已取消拍照':e.message||'照片上传失败，请重试'}finally{busy.value=false}
}
async function previewPhoto(id){
  busy.value=true
  try{const result=await new Promise((resolve,reject)=>uni.downloadFile({url:API_BASE_URL+path()+'/photos/'+encodeURIComponent(id),header:{Authorization:'Bearer '+getAccessToken()},success:resolve,fail:reject}));if(result.statusCode!==200)throw new Error('照片加载失败');uni.previewImage({urls:[result.tempFilePath]})}catch(e){message.value=e.message||'照片加载失败'}finally{busy.value=false}
}
function setNumber(key,value){content.value[key]=value.trim()===''?null:Number(value)}
async function load(){
  if(shown.value && content.value){
    const result=await new Promise(resolve=>uni.showModal({title:'重新加载',content:'重新加载会覆盖尚未保存的修改。',success:resolve,fail:()=>resolve({confirm:false})}))
    if(!result.confirm)return
  }
  busy.value=true;message.value=''
  try{const data=await get(path());payload.value=data;content.value=data.record?.content??data.template;version.value=data.record?.version??0;readiness.value=data.readiness;shown.value=true}
  catch(e){message.value=e.message||'加载失败'}finally{busy.value=false}
}
async function save(){busy.value=true;message.value='';try{const data=await put(path(),{expectedVersion:version.value,content:content.value});version.value=data.version;readiness.value=data.readiness;message.value='草稿已保存，订单状态未变更'}catch(e){message.value=e.message||'保存失败，当前输入已保留'}finally{busy.value=false}}
</script>
<style scoped>
.acceptance-draft { margin: 16rpx 0; }
.acceptance-field { margin: 18rpx 0; }
.acceptance-note { display: block; margin: 12rpx 0; color: #596579; font-size: 26rpx; }
.acceptance-choice { padding: 16rpx; background: #f2f5f8; color: #24344b; }
</style>

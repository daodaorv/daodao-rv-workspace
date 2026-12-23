<template>
  <view class="screen direction-b-screen">
    <view v-if="message" class="card">{{ message }}</view>
    <view class="actions">
      <button class="action action-secondary" size="mini" :disabled="busy" @tap="refresh">刷新合同中心</button>
    </view>
    <view v-if="ready">
      <view class="card">
        <view class="section-title">标准模板与阅读协议</view>
        <picker :range="definitions" range-key="title" @change="definitionIndex = Number($event.detail.value)"><view class="field">{{ definitions[definitionIndex]?.title || '选择业务模板' }}</view></picker>
        <input class="field" v-model="newVersion" type="number" placeholder="新模板版本号" />
        <button class="action" :class="!showPublishForm && !usable.length ? 'action-primary' : 'action-secondary'" :disabled="busy" @tap="upload">选择 PDF 并上传草稿</button>
      </view>
      <view v-for="item in templates" :key="item.id + ':' + item.version" class="card">
        <view class="row-heading">
          <text class="section-title">{{ item.title }} · 第 {{ item.version }} 版</text>
          <text class="status-pill">{{ item.status === 'published' ? '已发布' : '草稿' }}</text>
        </view>
        <view class="actions">
          <button class="action action-secondary" size="mini" @tap="openPdf(templateBase + '/file?' + query(item))">查看模板文件</button>
          <button class="action action-secondary" v-if="item.status !== 'published'" size="mini" @tap="selectPublish(item)">发布此版</button>
        </view>
        <view v-if="reading(item) && item.status === 'published'">{{ item.requiresReconfirmation ? '重大更新，需本人重新确认' : '普通更新' }}</view>
        <view v-if="publishing === item && item.status !== 'published'">
          <label v-if="reading(item)" class="field">
            <switch :checked="requiresReconfirmation" :disabled="busy" color="#FF8A1F" @change="requiresReconfirmation = $event.detail.value" />重大更新，发布后需本人重新确认
          </label>
          <input class="field" v-if="!reading(item)" v-model.trim="provider" placeholder="君子签模板编号" />
          <input class="field" v-if="legal(item)" v-model.trim="review" placeholder="法务审定记录编号" />
          <button class="action action-primary" :disabled="busy" @tap="publish(item)">已核对文件与签署位置，确认发布</button>
        </view>
      </view>
      <view class="card">
        <view class="section-title">准备合同</view>
        <picker :range="usable" range-key="label" @change="selectedIndex = Number($event.detail.value)"><view class="field">{{ usable[selectedIndex]?.label || '暂无可签署模板' }}</view></picker>
        <input class="field" v-model.trim="businessId" placeholder="关联业务编号" />
        <input class="field" v-model="version" type="number" placeholder="内容版本" />
        <input class="field" v-model.trim="customer.accountId" placeholder="客户账号编号" />
        <input class="field" v-model.trim="customer.fullName" placeholder="客户姓名" />
        <input class="field" v-model.trim="customer.identityCard" password placeholder="客户身份证号" />
        <input class="field" v-model.trim="customer.mobile" placeholder="客户手机号" />
        <input class="field" v-model.trim="enterprise.fullName" placeholder="企业名称" />
        <input class="field" v-model.trim="enterprise.identityCard" placeholder="统一社会信用代码" />
        <input class="field" v-model.trim="enterprise.email" placeholder="企业认证邮箱" />
        <button class="action" :class="showPublishForm || !usable.length ? 'action-secondary' : 'action-primary'" :disabled="busy || !usable.length" @tap="create">保存冻结版本</button>
      </view>
      <view v-for="item in records" :key="item.id" class="card">
        <view class="row-heading">
          <text class="section-title">{{ item.title }} · 第 {{ item.version }} 版</text>
          <text class="status-pill">{{ status[item.status] || '待核实' }}</text>
        </view>
        <view class="support">业务编号：{{ item.businessId }}</view>
        <button class="action action-secondary" size="mini" @tap="preview(item)">查看冻结参数</button>
        <text v-if="detailId === item.id" class="contract-detail" selectable>{{ detail }}</text>
        <view class="actions">
          <button class="action action-secondary" v-if="item.status === 'draft'" size="mini" @tap="act(item,'send')">发起沙箱签约</button>
          <button class="action action-secondary" size="mini" @tap="act(item,'sync')">同步签署状态</button>
          <button class="action action-secondary" v-if="['pending','signed'].includes(item.status)" size="mini" @tap="sign(item)">复制本人签署链接</button>
          <button class="action action-secondary" v-if="item.archiveStatus === 'archived'" size="mini" @tap="openPdf(recordPath(item) + '/file')">查看归档合同</button>
        </view>
      </view>
      <view class="card">
        <view class="section-title">{{ readiness.provider }} · {{ readiness.environment === 'sandbox' ? '沙箱' : '待核验环境' }}</view>
        <view class="support">签约{{ readiness.signingEnabled ? '已开启' : '未开启' }}，回调{{ readiness.callbackConfigured ? '已配置' : '待配置' }}</view>
        <button class="action action-secondary" :disabled="busy" @tap="check">检查君子签连接</button>
      </view>
    </view>
  </view>
</template>
<script setup>
import { computed, ref } from 'vue'
import { onShow, onHide } from '@dcloudio/uni-app'
import { downloadPhoto, getSessionAccountId, request, requireSession, uploadPhoto } from '../../utils/api.js'
const templateBase = '/ops/v1/system/contract-templates', recordBase = '/ops/v1/electronic-contracts'
const ready = ref(false), busy = ref(false), message = ref(''), templates = ref([]), definitions = ref([]), records = ref([]), usable = ref([]), readiness = ref({})
const definitionIndex = ref(0), selectedIndex = ref(0), newVersion = ref('1'), version = ref('1'), businessId = ref(''), detailId = ref(''), detail = ref('')
const publishing = ref(null), provider = ref(''), review = ref(''), customer = ref({}), enterprise = ref({})
const requiresReconfirmation = ref(false)
const showPublishForm = computed(() => templates.value.includes(publishing.value))
const status = { draft:'待发起',sending:'发起中',uncertain:'发起待核实',pending:'待签署',signed:'已签待保全',preserved:'已保全',refused:'已拒签',voided:'已作废',superseded:'换车前合同' }
const reading = row => ['user_agreement','privacy_policy'].includes(row.businessType)
const legal = row => ['rental','rental_incident'].includes(row.businessType)
const query = row => 'id=' + encodeURIComponent(row.id) + '&version=' + encodeURIComponent(row.version)
const recordPath = item => recordBase + '/' + encodeURIComponent(item.id)
const confirm = content => new Promise(resolve => uni.showModal({ title:'请确认', content, success:r=>resolve(r.confirm), fail:()=>resolve(false) }))
function reset() { ready.value = false; detailId.value = ''; detail.value = ''; customer.value = {}; enterprise.value = {}; publishing.value = null; businessId.value = '' }
let actor = ''
async function run(work) {
  if (busy.value || !requireSession()) return
  busy.value = true; message.value = ''
  try { await work() } catch (e) { if (e.statusCode === 403) reset(); if (!String(e.errMsg || '').includes('cancel')) message.value = e.message || '操作未完成，请重试' }
  finally { busy.value = false }
}
async function load() {
  const id = getSessionAccountId()
  const [catalog,list,available,state] = await Promise.all([request(templateBase),request(recordBase),request(recordBase+'/templates'),request(templateBase+'/readiness')])
  if (id !== getSessionAccountId()) return
  templates.value = catalog.templates; definitions.value = catalog.definitions; records.value = list
  usable.value = available.map(row=>({...row,label:row.title+' · 第'+row.version+'版'})); readiness.value = state; ready.value = true
}
function refresh() { if (actor !== getSessionAccountId()) { reset(); actor = getSessionAccountId() } return run(load) }
function selectPublish(item) {
  if (busy.value || item.status === 'published') return
  publishing.value = item
  provider.value = ''
  review.value = ''
  requiresReconfirmation.value = false
}
function upload() { return run(async()=>{
  const definition = definitions.value[definitionIndex.value]
  if (!definition || !/^[1-9]\d*$/.test(newVersion.value)) throw new Error('请选择模板并填写正确的版本号')
  const picked = await new Promise((resolve,reject)=>wx.chooseMessageFile({count:1,type:'file',extension:['pdf'],success:resolve,fail:reject}))
  const file = picked.tempFiles[0]
  if (!file || file.size > 15*1024*1024) throw new Error('PDF 大小上限为 15 MB')
  await uploadPhoto(templateBase+'/upload?'+query({id:definition.id,version:newVersion.value}),file.path,'模板上传失败')
  await load()
}) }
function publish(row) { return run(async () => {
  if (row.status === 'published' || publishing.value !== row) return
  const prompt = reading(row)
    ? '此版本发布后可公开阅读，重大更新标记不可修改。确认已核对文件？'
    : '此版本发布后不可修改。确认已核对文件、模板编号和签署位置？'
  if (!await confirm(prompt)) return
  try {
    await request(templateBase + '/publish', { method: 'POST', data: {
      id: row.id, version: row.version, providerTemplateNo: provider.value, confirmed: true,
      ...(reading(row) ? { requiresReconfirmation: requiresReconfirmation.value } : {}),
      ...(legal(row) ? { legalReviewReference: review.value } : {}),
    } })
  } catch (error) {
    if (error.statusCode !== 409) throw error
    publishing.value = null
    await load()
    message.value = `${error.message}。请核对刷新后的模板版本与发布状态。`
    return
  }
  publishing.value = null
  await load()
}) }
function create() { return run(async()=>{
  const row = usable.value[selectedIndex.value]
  if (!row) throw new Error('请选择已发布的模板')
  const rental = row.businessType === 'rental', owner = ['hosting','consignment'].includes(row.businessType)
  await request(recordBase,{method:'POST',data:{businessType:row.businessType,businessId:businessId.value,templateId:row.id,templateVersion:row.version,version:Number(version.value),fields:{},
    signers:[{...customer.value,identityType:1,searchKey:rental?'承租方签署处':owner?'委托人签署处':'买方签署处'},{...enterprise.value,identityType:12,accountId:getSessionAccountId(),searchKey:rental?'出租方签署处':owner?'运营方签署处':'卖方签署处'}]}})
  customer.value = {}; enterprise.value = {}; await load()
}) }
function openPdf(path) { return run(async()=>{ const filePath = await downloadPhoto(path,'合同文件读取失败'); await new Promise((resolve,reject)=>uni.openDocument({filePath,fileType:'pdf',success:resolve,fail:reject})) }) }
function preview(item) { return run(async()=>{ const data = await request(recordPath(item)); detail.value = JSON.stringify(data.templateParameters || {说明:'历史合同无冻结参数'},null,2); detailId.value = item.id }) }
function act(item,action) { return run(async()=>{ if (action === 'send' && !await confirm('确认向君子签提交本版冻结合同及签署人资料？')) return; await request(recordPath(item)+'/'+action,{method:'POST'}); await load() }) }
function sign(item) { return run(async()=>{ const {url} = await request(recordPath(item)+'/signing-link',{method:'POST'}); await new Promise((resolve,reject)=>uni.setClipboardData({data:url,success:resolve,fail:reject})); message.value='本人签署链接已复制，请在浏览器打开' }) }
function check() { return run(async()=>{ const result = await request('/ops/v1/system/settings/contract/junziqian-check',{method:'POST'}); message.value = '连接'+(result.connectivity === 'passed'?'通过':'待核验')+'，企业认证'+(result.organization === 'approved'?'通过':'待核验') }) }
onShow(refresh)
onHide(()=>{detail.value=''; detailId.value=''})
</script>

<style scoped>
.field {
  box-sizing: border-box;
  min-height: 96rpx;
  width: 100%;
  margin: 16rpx 0;
  padding: 20rpx;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
  color: var(--dd-ink);
}

input.field:focus {
  border-color: var(--dd-orange-600);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin: 16rpx 0;
}

.direction-b-screen .action-secondary {
  border-color: var(--dd-nav);
}

.direction-b-screen .actions .action[size="mini"] {
  font-size: var(--dd-mobile-support);
}

.direction-b-screen .action[disabled] {
  border-color: var(--dd-line);
}

.row-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12rpx;
  overflow-wrap: anywhere;
}

.row-heading .section-title {
  margin-bottom: 0;
}

.contract-detail {
  display: block;
  margin-top: 16rpx;
  padding: 16rpx;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-teal-50);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.direction-b-screen .card > .action {
  margin-top: 16rpx;
}
</style>

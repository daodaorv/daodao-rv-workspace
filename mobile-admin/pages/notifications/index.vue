<template>
  <view class="screen direction-b-screen operation-screen">
    <picker :range="['通知模板','发送记录']" :value="tab" :disabled="busy" @change="switchTab"><view>{{ tab ? '发送记录' : '通知模板' }} ▾</view></picker>
    <view v-if="error" class="error">{{ error }}</view><view v-if="busy">正在处理</view>
    <view v-if="tab" class="card">
      <input v-model.trim="keyword" placeholder="搜索标题、正文或接收人" /><input v-model.trim="category" placeholder="通知类型编码" />
      <picker :range="statuses" range-key="name" :value="statusIndex" @change="statusIndex = Number($event.detail.value)"><view>状态：{{ statuses[statusIndex].name }}</view></picker>
    </view>
    <button class="action" :class="{ 'action-primary': tab && !mode }" size="mini" :disabled="busy" @tap="load(1)">{{ tab ? '查询记录' : '刷新模板' }}</button>
    <view v-if="allowed && !mode && !tab" class="operation-actions"><button class="action action-primary" size="mini" @tap="edit()">新增模板</button><button class="action" size="mini" @tap="compose('send')">自定义通知</button></view>
    <form v-if="mode" class="card" @submit="submit">
      <view class="section-title">{{ titles[mode] }}</view>
      <template v-if="mode === 'edit'"><label>模板编码<input v-model.trim="form.code" maxlength="80" /></label><label>模板名称<input v-model.trim="form.name" maxlength="80" /></label><label>排序<input v-model="form.sort" type="number" /></label><label>启用<switch :checked="form.active" @change="form.active = $event.detail.value" /></label></template>
      <template v-if="mode === 'edit' || (mode === 'send' && !target.id)"><label>类型编码<input v-model.trim="form.type" /></label><label>渠道编码<input v-model.trim="form.channel" /></label><label>标题<input v-model.trim="form.title" maxlength="120" /></label><label>正文<textarea v-model="form.content" maxlength="1000" /></label></template>
      <view v-if="target.name">模板：{{ target.name }}</view>
      <template v-if="mode === 'send' || mode === 'test'"><input v-model.trim="form.recipientAccountId" placeholder="接收人账号编号" /><input v-model.trim="form.storeId" placeholder="或填写接收门店编号" /></template>
      <textarea v-if="['send','test','preview'].includes(mode)" v-model="form.variables" placeholder="变量（JSON 对象，可留空）" />
      <input v-if="mode !== 'preview'" v-model.trim="form.reason" placeholder="办理原因" maxlength="200" />
      <view class="operation-actions">
        <button class="action" :class="{ 'action-primary': mode !== 'preview' }" size="mini" :disabled="busy" form-type="submit">{{ mode === 'preview' ? '查看预览' : '确认办理' }}</button><button class="action" size="mini" :disabled="busy" @tap="close">取消</button>
      </view>
      <view v-if="preview"><view>{{ preview.rendered.title }}</view><view>{{ preview.rendered.content }}</view><view v-for="v in preview.variables" :key="v.key">{{ v.key }}：{{ v.missing ? '待提供' : v.sampleValue }}</view></view>
    </form>
    <view v-if="allowed && !busy && !rows.length">暂无记录</view>
    <view v-for="row in rows" :key="row.id" class="card"><view class="section-title">{{ tab ? row.title : row.name }}</view><view class="support">{{ row.content }}</view>
      <template v-if="tab"><view><text class="status-pill">{{ statusText(row.status) }}</text> · 重试 {{ row.retryCount }} 次</view><view>{{ row.recipient?.nickname || row.store?.name || row.recipientAccountId || row.storeId }}</view><view v-if="row.failureReason">失败原因：{{ failureText(row.failureReason) }}</view><button class="action" v-if="row.status === 'failed' && !mode" size="mini" :disabled="busy" @tap="compose('retry',row)">重试通知</button></template>
      <template v-else><view><text class="status-pill">{{ row.active ? '已启用' : '已停用' }}</text> · {{ row.code }}</view><view v-if="!mode" class="operation-actions"><button class="action" size="mini" @tap="edit(row)">编辑</button><button class="action" size="mini" @tap="compose('status',row)">{{ row.active ? '停用' : '启用' }}</button><button class="action" size="mini" @tap="compose('preview',row)">预览变量</button><button class="action" size="mini" @tap="compose('test',row)">测试发送</button><button class="action" v-if="row.active" size="mini" @tap="compose('send',row)">发送通知</button></view></template>
    </view>
    <button class="action" v-if="tab && page < pages" size="mini" :disabled="busy" @tap="load(page + 1)">更多记录</button>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
const tab = ref(0), mode = ref(''), target = ref({}), form = ref({}), preview = ref(null), rows = ref([])
const keyword = ref(''), category = ref(''), statusIndex = ref(0), page = ref(0), pages = ref(0), busy = ref(false), allowed = ref(false), error = ref('')
const statuses = [{code:'',name:'全部'},{code:'pending',name:'待发送'},{code:'sent',name:'已发送'},{code:'failed',name:'失败'}]
const titles = {edit:'维护通知模板',send:'发送通知',test:'测试发送',preview:'模板变量预览',status:'变更启停状态',retry:'重试失败通知'}
const path = '/ops/v1/notifications/'
let version = 0, applied = {}, owner = ''
function statusText(code) { return statuses.find(item => item.code === code)?.name || '待核对' }
function failureText(reason) {
  const names = { 'notification template not found': '模板不存在', 'notification template is inactive': '模板已停用', 'recipient account not found': '接收人账号不存在', 'store not found': '接收门店不存在' }
  return names[reason] || (/[\u3400-\u9fff]/.test(reason) ? reason : '发送渠道返回失败，请核对接收对象和渠道状态')
}
function close() { mode.value = ''; preview.value = null; target.value = {}; form.value = {} }
function switchTab(event) { tab.value = Number(event.detail.value); load(1) }
function compose(action, row = {}) { close(); mode.value = action; target.value = row; form.value = { type:'general',channel:'in_app', title:'',content:'', reason:'',variables:'' }; error.value = '' }
function edit(row = {}) { compose('edit', row); form.value = {code:'',name:'',type:'general',channel:'in_app',title:'',content:'',sort:0,active:true,...row,reason:''} }
async function load(next) {
  const current = ++version; owner = getSessionAccountId()
  if (next === 1) { close(); allowed.value = false; page.value = 0; pages.value = 0; rows.value = []; applied = { keyword:keyword.value || undefined,type:category.value || undefined,status:statuses[statusIndex.value].code || undefined } }
  if (!requireSession()) return
  busy.value = true; error.value = ''
  try {
    const result = await request(path + (tab.value ? 'messages' : 'templates'),{data:tab.value ? {...applied,page:next,pageSize:20} : undefined})
    if (current !== version || owner !== getSessionAccountId()) return
    rows.value.push(...(tab.value ? result.messages : result.templates)); allowed.value = true; page.value = next; pages.value = result.pagination?.pages || 0
  } catch (cause) { if (current === version) { error.value = cause.message; if (cause.statusCode === 403) { rows.value=[]; allowed.value=false; close() } } }
  finally { if (current === version) busy.value = false }
}
function variables(value) {
  if (!value?.trim()) return {}
  try { const obj=JSON.parse(value); if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj } catch { /* show inline validation */ }
  throw new Error('变量须填写有效的 JSON 对象')
}
async function submit() {
  if (busy.value || !allowed.value || owner !== getSessionAccountId()) return
  const action=mode.value, row=target.value, draft=form.value, actor=owner, current=version
  let endpoint='templates', method='POST', data={reason:draft.reason}
  busy.value=true; error.value=''
  try {
    if (action !== 'preview' && !draft.reason) throw new Error('请填写办理原因')
    if (action === 'edit') {
      for (const key of ['name','code','type','channel','title','content','active','sort']) data[key] = draft[key]
      if (row.id) { method='PATCH'; endpoint += '/'+encodeURIComponent(row.id) }
    } else if (action === 'status') { method='PATCH'; endpoint += '/'+encodeURIComponent(row.id)+'/status'; data.active=!row.active }
    else if (action === 'preview') { endpoint += '/'+encodeURIComponent(row.id)+'/preview'; data={variables:variables(draft.variables)} }
    else if (action === 'retry') endpoint='messages/'+encodeURIComponent(row.id)+'/retry'
    else {
      if (!draft.recipientAccountId && !draft.storeId) throw new Error('请填写接收人或门店编号')
      endpoint=action === 'test' ? 'messages/test-send' : 'messages/send'
      data={...data,recipientAccountId:draft.recipientAccountId || undefined,storeId:draft.storeId || undefined,templateId:row.id}
      if (action === 'test') data.variables=variables(draft.variables)
      else Object.assign(data,{type:row.type || draft.type,channel:row.channel || draft.channel,metadata:variables(draft.variables),...(row.id ? {} : {title:draft.title,content:draft.content})})
    }
    if (['send','test','retry','status'].includes(action)) {
      const confirm=await new Promise((resolve,reject)=>uni.showModal({title:titles[action],content: '确认'+titles[action]+'？ '+(draft.recipientAccountId || draft.storeId || row.title || row.name || ''),success:resolve,fail:reject}))
      if (!confirm.confirm) return
    }
    if (actor !== getSessionAccountId() || current !== version) return
    const result=await request(path+endpoint,{method,data})
    if (actor !== getSessionAccountId() || current !== version) return
    if (action === 'preview') preview.value=result
    else { if (['send','test','retry'].includes(action)) tab.value=1; await load(1) }
  } catch (cause) { if (current === version) error.value=cause.message || '办理失败，请重新核对' }
  finally { if (current === version) busy.value=false }
}
onShow(()=>load(1))
</script>

<style scoped src="../../styles/operations-direction-b.css"></style>

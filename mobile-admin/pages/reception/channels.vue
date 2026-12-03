<template>
  <view class="screen direction-b-screen">
    <view class="card channel-toolbar">
      <button class="action" :disabled="busy" @tap="refresh">刷新渠道</button>
      <button v-if="canEdit" class="action action-primary" :disabled="busy" @tap="open()">新增渠道应用</button>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-if="busy" class="support">正在处理</view>
    <view v-for="row in rows" :key="row.id" class="card channel-card">
      <view class="channel-heading">
        <view class="section-title">{{ row.displayName }} · {{ labels[row.channel] }}</view>
        <text class="status-pill" :class="row.enabled ? 'status-success' : 'status-neutral'">{{ row.enabled ? '启用' : '停用' }}</text>
      </view>
      <view>{{ row.environment === 'production' ? '正式环境' : '测试环境' }} · {{ labels[row.mode] }}</view>
      <view>应用标识：{{ row.appId }}</view>
      <view class="support" v-for="item in observations" :key="item.key">{{ item.label }}：{{ row[item.key] ? formatTime(row[item.key]) : '暂无记录' }}</view>
      <view v-if="row.callbackUrl"><text selectable>回调地址：{{ row.callbackUrl }}</text></view>
      <view class="channel-actions">
        <button v-if="canEdit && !row.enabled" size="mini" class="action action-mini" :disabled="busy" @tap="open(row)">编辑配置</button>
        <button v-if="canEdit" size="mini" class="action action-mini" :disabled="busy" @tap="change(row, 'verify')">验证配置</button>
        <button v-if="canActivate" size="mini" class="action action-mini" :disabled="busy" @tap="change(row, row.enabled ? 'disable' : 'enable')">{{ row.enabled ? '停用' : '启用' }}</button>
        <button v-if="canEdit && row.lastOutboundAt" size="mini" class="action action-mini" :disabled="busy" @tap="change(row, 'confirm-delivery')">登记真机收件确认</button>
      </view>
    </view>
    <view v-if="loaded && !rows.length">暂无渠道应用</view>
    <form v-if="draft && canEdit" class="card channel-form" @submit="save">
      <picker :disabled="Boolean(current)" :range="channels" range-key="label" @change="setChannel"><view>渠道：{{ labels[draft.channel] }}</view></picker>
      <label>应用标识<input v-model.trim="draft.appId" :disabled="Boolean(current)" maxlength="100" /></label>
      <picker :disabled="Boolean(current)" :range="['测试环境','正式环境']" @change="draft.environment = Number($event.detail.value) ? 'production' : 'test'"><view>环境：{{ draft.environment === 'test' ? '测试环境' : '正式环境' }}</view></picker>
      <picker :range="modes" range-key="label" @change="draft.mode = modes[Number($event.detail.value)].key"><view>接待方式：{{ labels[draft.mode] }}</view></picker>
      <label v-for="field in fields" :key="field.key">{{ field.label }}<input v-model.trim="draft[field.key]" :maxlength="field.max" /></label>
      <view v-if="draft.channel === 'wechat' && draft.mode === 'native'">
        <label class="switch-row">沿用应用密钥<switch :checked="draft.reuseAppSecret" @change="draft.reuseAppSecret = $event.detail.value" /></label>
        <label>应用密钥<input v-model.trim="secret" password maxlength="256" :placeholder="current?.hasAppSecret ? '已配置，留空保留' : '输入应用密钥'" /></label>
        <label>回调令牌<input v-model.trim="token" password maxlength="32" :placeholder="current?.hasCallbackToken ? '已配置，留空保留' : '输入回调令牌'" /></label>
      </view>
      <view class="channel-toolbar">
        <button form-type="submit" class="action action-primary" :disabled="busy">保存配置</button>
        <button class="action" :disabled="busy" @tap="close">取消</button>
      </view>
    </form>
  </view>
</template>
<script setup>
import { computed, ref } from 'vue'
import { onShow, onHide } from '@dcloudio/uni-app'
import { request, requireSession, getSessionAccountId } from '../../utils/api.js'
import { useStaffIdentity } from '../../utils/staff-identity.js'
const path = '/ops/v1/reception-channels'
const { identity } = useStaffIdentity()
const canEdit = computed(() => identity.value?.isPlatform && identity.value.permissions.includes('content.reception_channels.edit'))
const canActivate = computed(() => identity.value?.isPlatform && identity.value.permissions.includes('content.reception_channels.activate'))
const labels = { wechat: '微信小程序', alipay: '支付宝小程序', douyin: '抖音小程序', native: '微信原生客服', inbox: '小程序内咨询', workbench: '平台工作台接待', phone: '电话接待' }
const options = keys => keys.map(key => ({ key, label: labels[key] }))
const channels = options(['wechat','alipay','douyin'])
const modes = computed(() => options(['inbox','workbench','phone', ...(draft.value?.channel === 'wechat' ? ['native'] : [])]))
const fields = [['displayName','显示名',100],['entryLabel','入口名称',40],['unavailableText','不可用提示',150],['serviceHours','服务时间',100],['hotline','客服电话',35],['platformProduct','平台客服产品',100],['platformAccount','接待账号',100]].map(([key,label,max]) => ({key,label,max}))
const observations = [['verifiedAt','配置验证'],['callbackVerifiedAt','平台回调'],['lastInboundAt','最近入站'],['lastOutboundAt','最近出站'],['deliveredAt','真机收件确认']].map(([key,label]) => ({key,label}))
const rows = ref([]), loaded = ref(false), busy = ref(false), error = ref('')
const current = ref(null), draft = ref(null), secret = ref(''), token = ref('')
let revision = 0
const formatTime = value => new Date(Date.parse(value) + 28800000).toISOString().slice(0,19).replace('T',' ')
function close() { current.value = null; draft.value = null; secret.value = ''; token.value = '' }
function open(row = null) {
  close(); current.value = row
  const base = { channel:'wechat', appId:'', environment:'test', displayName:'', mode:'inbox', hotline:'', serviceHours:'', entryLabel:'在线咨询', unavailableText:'客服暂未开放', platformProduct:'', platformAccount:'', reuseAppSecret:false }
  draft.value = Object.fromEntries(Object.entries(base).map(([key,value]) => [key, row?.[key] ?? value]))
}
function setChannel(event) { draft.value.channel = channels[Number(event.detail.value)].key; if (draft.value.channel !== 'wechat' && draft.value.mode === 'native') draft.value.mode = 'inbox' }
async function run(action) {
  if (!requireSession() || busy.value) return
  const owner = getSessionAccountId(), version = ++revision
  busy.value = true; error.value = ''
  try {
    if (action) await action()
    const result = await request(path)
    if (owner === getSessionAccountId() && version === revision) { rows.value = result.items; loaded.value = true }
  } catch (cause) { if (version === revision) { error.value = cause.message || '办理失败，请重试'; if (cause.statusCode === 403) { rows.value = []; close() } } }
  finally { if (version === revision) busy.value = false }
}
function refresh() { return run() }
function save() {
  const row = current.value, data = { ...draft.value, version: row?.version, appSecret: secret.value || undefined, callbackToken: token.value || undefined }
  return run(async () => { await request(row ? path + '/' + encodeURIComponent(row.id) : path, { method: row ? 'PATCH' : 'POST', data }); close() })
}
function change(row, action) {
  return run(async () => {
    const data = { version: row.version }
    if (action !== 'verify') {
      const receipt = action === 'confirm-delivery'
      const result = await new Promise((resolve,reject) => uni.showModal({ title: receipt ? '确认客户端已收到' : '更改应用接待状态', editable: receipt, placeholderText: '填写工作台回复的消息编号', content: receipt ? '' : `确认${action === 'enable' ? '启用' : '停用'}「${row.displayName}」？`, success: resolve, fail: reject }))
      if (!result.confirm) return
      if (receipt) { data.messageId = result.content?.trim(); if (!data.messageId) throw new Error('请填写消息编号') }
    }
    await request(`${path}/${encodeURIComponent(row.id)}/${action}`, { method:'POST', data })
  })
}
onShow(() => { rows.value = []; loaded.value = false; refresh() })
onHide(() => { revision++; busy.value = false; close() })
</script>

<style scoped>
.channel-card,
.channel-form {
  display: grid;
  gap: 12rpx;
  overflow-wrap: anywhere;
}

.channel-toolbar,
.channel-actions,
.channel-heading,
.switch-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12rpx;
}

.channel-toolbar .action { flex: 1 1 200rpx; }
.channel-heading,
.switch-row { justify-content: space-between; }
.channel-heading .section-title { margin-bottom: 0; }

.direction-b-screen .action-mini {
  min-height: 64rpx;
  font-size: var(--dd-mobile-support);
}

.channel-form label { display: block; }
.channel-form input { margin: 8rpx 0; }
.channel-form .switch-row { display: flex; margin-bottom: 12rpx; }

input,
picker > view {
  box-sizing: border-box;
  width: 100%;
  min-height: 96rpx;
  padding: 16rpx;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}

picker > view {
  display: flex;
  align-items: center;
  color: var(--dd-nav);
}
</style>

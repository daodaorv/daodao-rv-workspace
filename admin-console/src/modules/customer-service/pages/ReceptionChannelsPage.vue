<template>
  <section class="settings" v-loading="busy">
    <header><div><router-link to="/customer-service/reception">统一接待</router-link><h2>渠道设置</h2></div><el-button @click="refresh">刷新</el-button></header>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <section v-for="(name, channel) in channelNames" :key="channel" class="channel">
      <header><h3>{{ name }}</h3><el-button v-if="canEdit" @click="open(channel)">新增应用</el-button></header>
      <div class="channel-table">
        <el-table :data="accounts.filter(item => item.channel === channel)" empty-text="尚未配置应用">
          <el-table-column prop="displayName" label="应用" />
          <el-table-column label="环境"><template #default="{row}">{{ row.environment === 'production' ? '生产' : '测试' }}</template></el-table-column>
          <el-table-column label="接入方式"><template #default="{row}">{{ modeLabel(row.mode) }}</template></el-table-column>
          <el-table-column label="状态"><template #default="{row}"><el-tag :type="row.enabled ? 'success' : 'info'" effect="light">{{ row.enabled ? '已启用' : '已停用或待启用' }}</el-tag></template></el-table-column>
          <el-table-column label="操作"><template #default="{row}"><el-button link type="primary" @click="open(channel,row)">查看设置</el-button></template></el-table-column>
        </el-table>
      </div>
    </section>
    <el-drawer v-model="visible" destroy-on-close header-class="reception-channel-drawer-header" size="min(620px, 96vw)" title="渠道应用设置" @closed="clearSecrets">
      <el-form class="channel-form" label-position="top" :disabled="busy || !canEdit">
        <el-form-item label="渠道">{{ channelNames[draft.channel] }}</el-form-item>
        <el-form-item label="应用显示名"><el-input v-model="draft.displayName" maxlength="80" /></el-form-item>
        <el-form-item label="小程序应用标识（AppID）"><el-input v-model="draft.appId" :disabled="!!current" placeholder="填写平台开放后台的小程序应用标识" /></el-form-item>
        <el-form-item label="环境"><el-radio-group v-model="draft.environment" :disabled="!!current"><el-radio-button value="test">测试</el-radio-button><el-radio-button value="production">生产</el-radio-button></el-radio-group></el-form-item>
        <el-form-item label="接入方式"><el-select v-model="draft.mode"><el-option v-for="m in modes" :key="m" :label="modeNames[m]" :value="m" /></el-select></el-form-item>
        <el-alert v-if="draft.mode === 'inbox'" type="info" :closable="false" title="客户登录小程序后发起咨询，坐席在统一接待回复。客户可在「我的咨询」查看回复。" />
        <el-alert v-if="draft.mode === 'workbench'" type="info" :closable="false" title="此方式由平台自己的客服工作台接待。需要在本系统统一回复时，请选择小程序内咨询。" />
        <el-form-item label="客户入口名称"><el-input v-model="draft.entryLabel" /></el-form-item>
        <el-form-item label="客服电话"><el-input v-model="draft.hotline" placeholder="电话接待时必填" /></el-form-item>
        <el-form-item label="营业时间（含时区）"><el-input v-model="draft.serviceHours" placeholder="例如：北京时间 周一至周五 09:00–18:00" /></el-form-item>
        <el-form-item label="暂停服务提示"><el-input v-model="draft.unavailableText" /></el-form-item>
        <template v-if="draft.mode === 'native'">
          <el-alert type="info" :closable="false" title="在微信公众平台选择明文模式、JSON 格式，填写下方回调地址及相同的 Token。" />
          <el-checkbox v-model="draft.reuseAppSecret">引用同一应用已配置的服务端密钥</el-checkbox>
          <el-form-item v-if="!draft.reuseAppSecret" label="微信应用密钥（AppSecret）"><el-input v-model="appSecret" type="password" autocomplete="new-password" :placeholder="current?.hasAppSecret ? '已配置，留空保留原值' : '请输入应用密钥'" /></el-form-item>
          <el-form-item label="回调校验令牌（Token）"><el-input v-model="callbackToken" type="password" autocomplete="new-password" :placeholder="current?.hasCallbackToken ? '已配置，留空保留原值' : '填写与微信后台一致的令牌'" /></el-form-item>
          <el-form-item label="回调地址"><el-input readonly :model-value="current?.callbackUrl || ''" placeholder="保存后生成"><template #append><el-button :disabled="!current?.callbackUrl" @click="copyCallback">复制</el-button></template></el-input></el-form-item>
        </template>
        <template v-if="draft.mode === 'workbench'">
          <el-form-item :label="draft.channel === 'alipay' ? '支付宝聊天窗编码（scene）' : '已开通的客服产品'"><el-select v-if="draft.channel === 'douyin'" v-model="draft.platformProduct"><el-option value="douyin_im" label="抖音 IM 客服" /><el-option value="life_im" label="来客 IM" /><el-option value="merchant" label="小程序商家客服" /></el-select><el-input v-else v-model="draft.platformProduct" :placeholder="draft.channel === 'alipay' ? '复制智能客服聊天窗配置中的 scene' : '填写平台控制台已开通的产品名称'" /></el-form-item>
          <el-form-item :label="draft.channel === 'alipay' ? '支付宝企业编码（tntInstId）' : '绑定的客服账号或实例'"><el-input v-model="draft.platformAccount" :placeholder="draft.channel === 'alipay' ? '复制智能客服配置中的企业编码' : draft.platformProduct === 'douyin_im' ? '填写已绑定的公开客服主管抖音号' : '填写平台账号标识'" /></el-form-item>
        </template>
      </el-form>
      <section v-if="current" class="channel-observations"><h3>联调记录</h3><dl><template v-for="[label,time] in observations" :key="label"><dt>{{ label }}</dt><dd>{{ time ? new Date(time).toLocaleString('zh-CN') : '待验证' }}</dd></template></dl><el-button v-if="canEdit && current.lastOutboundAt" @click="confirmReceipt">记录真机收件结果</el-button></section>
      <el-alert v-if="error" :title="error" type="error" :closable="false" />
      <template #footer><div class="drawer-actions"><el-button v-if="canEdit" :loading="busy" type="primary" @click="save">保存配置</el-button><el-button v-if="current && canEdit" :disabled="busy" @click="transition('verify')">验证已保存配置</el-button><el-button v-if="current && canActivate" :disabled="busy" @click="transition(current.enabled ? 'disable' : 'enable')">{{ current.enabled ? '停用' : '启用' }}</el-button></div></template>
    </el-drawer>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAuthStore } from '@/stores/auth'
import { confirmDelivery, changeChannel, channelNames, listChannels, modeNames, saveChannel, type Channel, type ChannelAccount, type ChannelDraft } from '@/api/reception-channels'
const auth = useAuthStore()
const canEdit = computed(() => auth.hasPermission('content.reception_channels.edit'))
const canActivate = computed(() => auth.hasPermission('content.reception_channels.activate'))
function blank(channel: Channel): ChannelDraft {
  return { channel, appId: '', environment: 'test', displayName: '', mode: 'inbox', hotline: '', serviceHours: '', entryLabel: '在线咨询', unavailableText: '客服暂未开放', platformProduct: '', platformAccount: '', reuseAppSecret: false }
}
const accounts = ref<ChannelAccount[]>([])
const draft = ref(blank('wechat'))
const current = ref<ChannelAccount>()
const busy = ref(false), visible = ref(false), error = ref(''), appSecret = ref(''), callbackToken = ref('')
const modes = computed(() => (Object.keys(modeNames) as ChannelDraft['mode'][]).filter(m => m !== 'native' || draft.value.channel === 'wechat'))
const modeLabel = (m: ChannelDraft['mode']) => modeNames[m]
const observations = computed<[string,string | undefined][]>(() => [['配置验证',current.value?.verifiedAt],['平台回调',current.value?.callbackVerifiedAt],['最近入站',current.value?.lastInboundAt],['最近出站',current.value?.lastOutboundAt],['真机确认收到',current.value?.deliveredAt]])
function clearSecrets() { appSecret.value = ''; callbackToken.value = '' }
function open(channel: Channel, row?: ChannelAccount) {
  error.value = ''; clearSecrets(); current.value = row
  const defaults = blank(channel)
  draft.value = row ? Object.fromEntries(Object.entries(defaults).map(([key,fallback]) => [key,row[key as keyof ChannelDraft] ?? fallback])) as unknown as ChannelDraft : defaults
  visible.value = true
}
async function run(work: () => Promise<void>) {
  if (busy.value) return
  busy.value = true; error.value = ''
  try { await work() } catch (e) { error.value = e instanceof Error ? e.message : '渠道操作失败，请重试' } finally { busy.value = false }
}
async function reload() { accounts.value = (await listChannels()).items }
function refresh() { return run(reload) }
async function save() {
  return run(async () => {
    if (!draft.value.appId.trim() || !draft.value.displayName.trim()) throw new Error('请填写应用标识和显示名')
    const row = await saveChannel(current.value?.id, { ...draft.value, version: current.value?.version, appSecret: appSecret.value || undefined, callbackToken: callbackToken.value || undefined })
    clearSecrets(); current.value = row; await reload(); ElMessage.success('配置已保存')
  })
}
async function transition(action: 'verify' | 'enable' | 'disable') {
  const row = current.value
  if (!row) return
  if (action !== 'verify' && !await ElMessageBox.confirm('确认更改此应用的接待状态？','渠道设置').then(() => true, () => false)) return
  await run(async () => { await changeChannel(row,action); await reload(); current.value = accounts.value.find(a => a.id === row.id); ElMessage.success('渠道状态已更新') })
}
async function confirmReceipt() {
  const row = current.value
  if (!row) return
  const result = await ElMessageBox.prompt('请在客户端确认收到后，填写工作台对应回复的消息编号。','真机收件确认').catch(() => null)
  if (result && result.value.trim()) await run(async () => { current.value = await confirmDelivery(row,result.value.trim()); await reload() })
}
async function copyCallback() {
  try { await navigator.clipboard.writeText(current.value!.callbackUrl!); ElMessage.success('回调地址已复制') } catch { ElMessage.warning('请选中回调地址后复制') }
}
onMounted(refresh)
</script>
<style scoped>
.settings,
.channel {
  display: grid;
  gap: 16px;
  min-width: 0;
}

.settings {
  background: var(--dd-bg);
}

.channel,
.settings > header {
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}

.settings header,
.drawer-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
}

.settings header {
  justify-content: space-between;
}

.settings h2,
.settings h3 {
  margin: 4px 0;
  line-height: var(--dd-leading-title);
}

.settings h2 { font-size: var(--dd-pc-title); }
.settings h3 { font-size: var(--dd-pc-section); color: var(--dd-nav); }
.channel-table { overflow-x: auto; }
.channel-table .el-table { min-width: 600px; }
.channel-table :deep(th.el-table__cell) {
  background: var(--dd-bg);
  color: var(--dd-text-secondary);
  font-size: var(--dd-pc-support);
}

:global(.el-drawer__header.reception-channel-drawer-header) {
  margin-bottom: 0;
  padding: 16px 20px;
  background: var(--dd-nav);
  color: var(--dd-surface);
}

:global(.reception-channel-drawer-header .el-drawer__close-btn),
:global(.reception-channel-drawer-header .el-drawer__close-btn:hover) {
  color: var(--dd-surface);
}

.channel-form .el-alert {
  margin-bottom: 16px;
}

.channel-observations {
  margin-bottom: 16px;
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-bg);
}

.channel-observations h3 { color: var(--dd-nav); margin: 0; }
.channel-observations dl {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 8px;
}
.channel-observations dd { margin: 0; overflow-wrap: anywhere; }
.drawer-actions { justify-content: flex-end; }
.drawer-actions .el-button + .el-button { margin-left: 0; }
</style>

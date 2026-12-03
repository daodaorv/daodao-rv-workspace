<template>
  <view class="screen direction-b-screen operation-screen system-screen">
    <view v-if="notice">{{ notice }}</view>
    <button class="action" :disabled="busy" @tap="reload">刷新配置</button>
    <template v-if="active">
      <picker :range="options" range-key="label" :disabled="busy" @change="select(options[Number($event.detail.value)])"><view>配置类别：{{ active.label }}</view></picker>
      <MediaOssSettings v-if="active.category === 'oss'" direction-b />
      <template v-else>
        <view v-if="active.category === 'map'" class="map-keys">
          <view v-for="(key,index) in config.keys" :key="key.id || index" class="card">
            <input v-model.trim="key.name" placeholder="名称"/><input password :value="key.key === masked ? '' : key.key" placeholder="地图密钥（已配置时可保留）" @input="key.key = $event.detail.value || (key.id ? masked : '')"/>
            <label class="switch-field">启用<switch :checked="key.enabled" @change="key.enabled = $event.detail.value"/></label>
            <view v-if="health[key.id]">{{ health[key.id].maskedKey }} · {{ health[key.id].status === 'healthy' ? '健康' : '异常' }} · 连续失败 {{ health[key.id].consecutiveFailures }} 次 · {{ health[key.id].lastCheckedAt || '尚未检测' }}</view>
            <button class="action action-danger" size="mini" @tap="config.keys.splice(index,1)">移除</button>
          </view>
          <button class="action action-primary" @tap="config.keys.push({ name:'', key:'', enabled:true })">新增地图密钥</button>
        </view>
        <view class="card">
          <label v-for="key in fields" :key="key" class="config-field" :class="{ 'switch-field': typeof config[key] === 'boolean' }">
            {{ labels[key] }}
            <switch v-if="typeof config[key] === 'boolean'" :checked="config[key]" @change="config[key] = $event.detail.value"/>
            <picker v-else-if="choices[key]" :range="choices[key]" range-key="name" @change="config[key] = choices[key][Number($event.detail.value)].value"><view>{{ choices[key].find(option => option.value === config[key])?.name }}</view></picker>
            <input v-else-if="active.sensitiveFields.includes(key)" password :value="config[key] === masked ? '' : config[key]" :placeholder="active.config[key] ? '留空保留已配置的值' : '请输入密钥或账号'" @input="config[key] = $event.detail.value || active.config[key]"/>
            <input v-else-if="typeof active.config[key] === 'number'" type="number" :value="config[key]" @input="config[key] = Number($event.detail.value)"/>
            <textarea v-else-if="key === 'alipayPublicKey'" v-model.trim="config[key]"/>
            <input v-else v-model.trim="config[key]"/>
          </label>
          <template v-if="active.category === 'wechat'">
            <button class="action" v-for="key in pemFields" :key="key" @tap="choosePem(key)">{{ labels[key] }} · {{ files[key]?.name || config[key]?.fileName || '选择文件' }}</button>
            <button class="action" :disabled="busy" @tap="checkWechat">测试微信支付连接</button>
          </template>
          <input v-model.trim="reason" placeholder="变更原因" maxlength="200"/>
          <button class="action action-primary" :disabled="busy || !reason" @tap="save">保存配置</button>
        </view>
      </template>
      <view class="card"><text class="section-title">验收测试数据</text>
        <input v-model.trim="testReason" placeholder="验收操作原因" maxlength="200"/>
        <button class="action action-primary" :disabled="busy || !testReason" @tap="testData('seed')">添加带标记的测试数据</button>
        <button class="action action-danger" :disabled="busy || !testReason" @tap="testData('clear')">清除带标记的测试数据</button>
        <view v-for="item in domains" :key="item.key">{{ item.label }} · {{ item.total }} 条 · {{ item.ready ? '就绪' : '待补' }}</view>
      </view>
    </template>
  </view>
</template>
<script setup>
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
import { labels } from '../../utils/system-setting-labels.js'
import MediaOssSettings from '../../components/MediaOssSettings.vue'
const base = '/ops/v1/system/settings', masked = '[REDACTED]', pemFields = ['merchantCert','merchantKey','wechatPublicKey']
const choices = { channelMode:[{value:'manual_review',name:'人工审核'},{value:'direct',name:'直接支付'}],signType:[{value:'RSA2',name:'RSA2 签名'},{value:'RSA',name:'RSA 签名'}] }
const options = ref([]), active = ref(null), config = ref({}), files = ref({}), reason = ref(''), health = ref({}), notice = ref(''), busy = ref(false), testReason = ref(''), domains = ref([])
const fields = computed(() => Object.keys(config.value).filter(key => key !== 'keys' && !pemFields.includes(key)))
let account = ''
function select(item) { active.value = item; config.value = JSON.parse(JSON.stringify(item.config)); files.value = {}; reason.value = '' }
function confirm(title, content) { return new Promise(resolve => uni.showModal({ title, content, success:r=>resolve(r.confirm), fail:()=>resolve(false) })) }
async function run(work) { if (busy.value || !requireSession()) return; busy.value = true; notice.value = ''; try { await work() } catch (e) { notice.value = e.message || '系统配置操作失败' } finally { busy.value = false } }
async function load() {
  const actor = getSessionAccountId(); const [catalog, state] = await Promise.all([request(base), request(base + '/map/health')]); if (getSessionAccountId() !== actor) return
  options.value = catalog.settings; health.value = Object.fromEntries(state.keys.map(row => [row.id,row])); select(options.value.find(row=>row.category === active.value?.category) || options.value[0])
}
function reload() { return run(load) }
onShow(()=>{ if (account !== getSessionAccountId()) { account = getSessionAccountId(); options.value = []; active.value = null; config.value = {}; files.value = {}; domains.value = []; testReason.value = ''; reason.value = '' } reload() })
function choosePem(key) { return run(async()=>{ const actor = getSessionAccountId(); const selection = await new Promise((resolve,reject)=>uni.chooseMessageFile({ count:1,type:'file',extension:['pem'],success:resolve,fail:reject })); const file = selection.tempFiles[0]; if (!file || file.size > 65536) throw Error('PEM 文件最大为 64 KB'); const content = await new Promise((resolve,reject)=>uni.getFileSystemManager().readFile({ filePath:file.path,encoding:'utf8',success:r=>resolve(r.data),fail:reject })); if (actor === getSessionAccountId()) files.value[key] = { name:file.name, content } }) }
function save() { return run(async()=>{ const actor = getSessionAccountId(); if (!await confirm('保存系统配置',active.value.label + '将立即应用，确认保存？') || actor !== getSessionAccountId()) return
  if (active.value.category === 'wechat') { const values = Object.fromEntries(fields.value.map(key=>[key,String(config.value[key])])); await request(base+'/wechat/connection',{method:'POST',data:{ fields:{...values,reason:reason.value},files:files.value }}) }
  else await request(base+'/'+active.value.category,{method:'PUT',data:{config:config.value,reason:reason.value}})
  if (actor === getSessionAccountId()) { await load(); notice.value='配置已保存' }
}) }
function checkWechat() { return run(async()=>{ const result = await request(base+'/wechat/connection/check',{method:'POST'}); notice.value = result.message || (result.available ? '连接正常' : '连接待核验') }) }
function testData(action) { return run(async()=>{ const actor=getSessionAccountId(); if (!await confirm('确认验收数据操作',action === 'seed' ? '添加带测试标记的验收数据？' : '清除带测试标记的验收数据？') || actor !== getSessionAccountId()) return;const result=await request('/ops/v1/system/test-data/'+action,{method:'POST',data:{reason:testReason.value}}); if(actor === getSessionAccountId()){ domains.value=Object.values(result.summary.domains || {}); testReason.value=''; notice.value=action==='seed'?'已添加验收数据':'已清除带标记的数据' } }) }
</script>

<style scoped src="../../styles/operations-direction-b.css"></style>
<style scoped src="./system-direction-b.css"></style>

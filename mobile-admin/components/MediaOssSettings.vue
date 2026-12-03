<template>
  <view class="card" :class="{ 'media-panel': directionB }">
    <button class="media-button" size="mini" :disabled="busy" @tap="load">配置对象存储</button>
    <view v-if="config" class="media-panel__form">
      <label class="media-panel__switch">
        启用对象存储
        <switch :checked="config.enabled" @change="config.enabled = $event.detail.value" />
      </label>
      <label v-for="field in fields" :key="field.key">
        {{ field.label }}
        <input v-model.trim="config[field.key]" />
      </label>
      <label>
        访问密钥
        <input
          v-model="secret"
          password
          :placeholder="config.accessKeySecret ? '已配置，留空保留原密钥' : '请输入访问密钥'"
        />
      </label>
      <label>
        变更原因
        <input v-model.trim="reason" maxlength="200" />
      </label>
      <button class="media-button media-button--primary" size="mini" :disabled="busy" @tap="save">
        保存存储配置
      </button>
    </view>
    <view v-if="notice">{{ notice }}</view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { request } from '../utils/api.js'
defineProps({ directionB: Boolean })
const path = '/ops/v1/system/settings/oss', config = ref(null), updatedAt = ref(null), notice = ref(''), busy = ref(false), secret = ref(''), reason = ref('')
const fields = [{ key: 'endpoint', label: '服务端点' }, { key: 'region', label: '地域' }, { key: 'bucket', label: '存储空间' }, { key: 'accessKeyId', label: '访问密钥编号' }, { key: 'mediaBaseUrl', label: '媒体访问域名' }, { key: 'pathPrefix', label: '对象路径前缀' }]
function assign(saved) { config.value = saved.config; updatedAt.value = saved.updatedAt; secret.value = ''; reason.value = '' }
async function run(work) { if (busy.value) return; busy.value = true; notice.value = ''; try { await work() } catch (cause) { notice.value = cause.message || '配置操作失败' } finally { busy.value = false } }
function load() { return run(async () => assign(await request(path))) }
function save() { return run(async () => { if (!reason.value) throw Error('请填写变更原因'); const ok = await new Promise(resolve => uni.showModal({ title: '保存存储配置', content: '此配置会影响后续业务媒体上传和读取，确认保存？', success: r => resolve(r.confirm), fail: () => resolve(false) })); if (!ok) return; assign(await request(path, { method: 'PUT', data: { config: { ...config.value, accessKeySecret: secret.value || config.value.accessKeySecret }, reason: reason.value, updatedAt: updatedAt.value } })); notice.value = '存储配置已保存' }) }
</script>

<style scoped src="./media-library-panel.css"></style>

<template>
  <view class="customer-service-control">
  <!-- #ifdef MP-WEIXIN -->
  <button v-if="entry?.available && entry.mode === 'native'" class="service-entry" open-type="contact"><slot>{{ entry.entryLabel || '在线客服' }}</slot></button>
  <!-- #endif -->
  <!-- #ifdef MP-ALIPAY -->
  <contact-button v-if="entry?.available && entry.alipayContact" :tnt-inst-id="entry.alipayContact.tntInstId" :scene="entry.alipayContact.scene" />
  <!-- #endif -->
  <!-- #ifdef MP-TOUTIAO -->
  <button v-if="entry?.available && entry.publicImId" class="service-entry" open-type="im" :data-im-id="entry.publicImId"><slot>{{ entry.entryLabel || '在线客服' }}</slot></button>
  <!-- #endif -->
  <button v-if="!entry?.available || (entry.mode !== 'native' && !entry.publicImId && !entry.alipayContact)" class="service-entry" @tap="open"><slot>{{ entry?.entryLabel || '联系客服' }}</slot></button>
  </view>
</template>
<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { receptionEntry, type ReceptionEntry } from '@/api/reception'
import { requireLogin } from '@/utils/auth'
const props = defineProps<{vehicleId?: string; orderId?: string}>()
const entry = ref<ReceptionEntry>()
const error = ref('')
async function refresh() {
  try { entry.value = await receptionEntry(); error.value = '' }
  catch (e) { error.value = e instanceof Error ? e.message : '客服入口加载失败' }
}
onMounted(refresh)
async function open() {
  if (!entry.value) await refresh()
  const config = entry.value
  const toast = (title: string) => uni.showToast({title,icon:'none'})
  if (!config?.available) return toast(error.value || config?.unavailableText || '客服暂未开放')
  if (config.mode === 'native') return toast('请再次点击打开在线客服')
  if (config.mode === 'phone' && config.hotline) return uni.makePhoneCall({phoneNumber:config.hotline})
  if (config.mode === 'workbench') return toast('请从本平台官方客服入口咨询')
  if (config.mode !== 'inbox' || !config.channelAccountId) return toast(config.unavailableText || '客服暂未开放')
  let path = '/pages/business/help/consultations?channelAccountId=' + encodeURIComponent(config.channelAccountId)
  if (props.vehicleId) path += '&vehicleId=' + encodeURIComponent(props.vehicleId)
  if (props.orderId) path += '&orderId=' + encodeURIComponent(props.orderId)
  if (requireLogin(path)) uni.navigateTo({url:path})
}
</script>
<style scoped>
.service-entry{padding:0;margin:0;background:transparent;border:0;font:inherit;color:inherit;line-height:inherit;display:flex;align-items:center;justify-content:center;flex-direction:column}.service-entry::after{border:0}
</style>

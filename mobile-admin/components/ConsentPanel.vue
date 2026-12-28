<template>
  <view class="consent-panel" aria-label="协议与隐私">
    <view v-if="personal" class="heading">本人同意记录</view>
    <view v-if="state.busy" role="status">正在处理协议信息…</view>
    <view v-if="personal && state.recordingEnabled === false" class="note" role="status">协议同意记录功能当前未开启。</view>
    <view v-if="state.error" role="alert">{{ state.error }} <button class="read" :disabled="locked" @click="refresh">刷新协议信息</button></view>
    <view v-for="row in state.published" :key="row.businessType" class="document">
      <button v-if="row.pdfPath" class="read" @click="openPdf(row)">阅读{{ agreementTitles[row.businessType] }}第 {{ row.version }} 版</button>
      <text v-else>{{ agreementTitles[row.businessType] }}尚未发布</text>
      <view v-if="panel.selectable(row, personal)">
        <checkbox-group @change="toggle(row, $event.detail.value.length > 0)">
          <label><checkbox value="confirmed" :checked="state.checked[row.businessType] === row.version" :disabled="state.busy || locked" color="#FF8A1F" />我同意{{ agreementTitles[row.businessType] }}第 {{ row.version }} 版</label>
        </checkbox-group>
      </view>
    </view>
    <template v-if="personal">
      <view v-for="row in state.documents" :key="row.businessType" class="document">
        {{ agreementTitles[row.businessType] }}<template v-if="row.version !== null">第 {{ row.version }} 版</template> · {{ statusLabels[row.status] }}
      </view>
      <button v-if="Object.keys(state.checked).length" class="confirm" hover-class="button-hover" :disabled="state.busy" @click="panel.submit()">确认已勾选的协议</button>
      <view v-if="state.loaded && !state.records.length" class="note">暂无本人同意记录</view>
      <view v-for="record in state.records" :key="`${record.businessType}-${record.version}-${record.confirmedAt}`" class="document">
        {{ agreementTitles[record.businessType] }}第 {{ record.version }} 版 · 已确认 · {{ sourceLabels[record.source] || '其他入口' }} · {{ formatDate(record.confirmedAt) }}
      </view>
    </template>
    <view class="note">{{ privacyHelp }}</view>
  </view>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, watch } from 'vue'
import { API_BASE_URL } from '../utils/api.js'
import { agreementTitles, consentPanelState, createConsentPanel, privacyHelp, sourceLabels, statusLabels, type ConsentApi, type PublishedDocument } from '../../shared/ui/consent-panel.ts'

const props = withDefaults(defineProps<{ personal?: boolean; account: () => string; locked?: boolean; api?: ConsentApi }>(), { personal: false, locked: false })
const modules = import.meta.glob<ConsentApi>('../utils/consents.*', { eager: true })
const adapter = Object.values(modules)[0]
const state = reactive(consentPanelState())
async function loadApi() {
  if (props.api) return props.api
  if (!adapter) throw new Error('协议服务暂不可用')
  return adapter
}
const panel = createConsentPanel(state, loadApi, () => props.account())

const refresh = () => panel.refresh(props.personal)
const selections = () => ({ ...state.checked })
const clearSelections = () => { state.checked = {} }
function toggle(row: PublishedDocument, checked: boolean) {
  if (state.busy || props.locked || !panel.selectable(row, props.personal) || row.version === null) return
  if (checked) state.checked[row.businessType] = row.version
  else delete state.checked[row.businessType]
}
const formatDate = (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false })
watch(() => props.personal && props.account(), () => { void refresh() }, { flush: 'sync' })
onMounted(refresh)
onBeforeUnmount(panel.reset)
function prepareLoginConfirmation(selected: ReturnType<typeof selections>, intentIsCurrent: () => boolean) {
  const api = props.api ?? adapter
  if (state.recordingEnabled !== true || !api) return null
  const account = props.account
  const confirmation = createConsentPanel(consentPanelState(), async () => api, account)
  return (expectedAccount: string) => confirmation.submit(selected, expectedAccount, intentIsCurrent)
}
defineExpose({ refresh, reset: panel.reset, selections, clearSelections, prepareLoginConfirmation })
function openPdf(row: PublishedDocument) {
  if (!row.pdfPath) return
  const url = API_BASE_URL + row.pdfPath
  // #ifdef H5
  if (typeof window !== 'undefined') {
    window.open(url, '_blank', 'noopener,noreferrer')
    return
  }
  // #endif
  const fail = () => uni.showToast({ title: '暂时无法打开协议，请重试', icon: 'none' })
  uni.downloadFile({ url, success(result) {
    if (result.statusCode !== 200) { fail(); return }
    uni.openDocument({ filePath: result.tempFilePath, fileType: 'pdf', showMenu: true, fail })
  }, fail })
}
</script>

<style scoped>
.consent-panel { padding: 1em; border: 1px solid var(--dd-line, #EDE4D8); border-radius: var(--dd-radius, 8px); background: var(--dd-surface, #fff); color: var(--dd-ink, #2D2D2D); font-size: .95em; line-height: 1.5; }
.heading { font-size: 1.1em; margin: 0 0 .5em; }
.document { margin-block: .5em; }
.read, a { color: var(--dd-teal-700, #055E6B); }
.read { display: inline-block; background: transparent; border: 0; padding: .25em 0; font: inherit; text-decoration: underline; }
.confirm { color: var(--dd-action-primary-text); background: var(--dd-action-primary); border: 0; border-radius: 6px; padding: .45em .8em; font: inherit; }
.confirm:not([disabled]):hover,
.confirm:not([disabled]):active,
.confirm.button-hover:not([disabled]) {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}
.note { margin-top: .55em; color: var(--dd-text-secondary, #5C5C5C); }
</style>

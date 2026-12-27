<template>
  <section class="consent-panel" aria-label="协议与隐私">
    <h2 v-if="personal">本人同意记录</h2>
    <p v-if="personal && state.recordingEnabled === false" class="note" role="status">协议同意记录功能当前未开启。</p>
    <p v-if="state.busy" role="status">正在处理协议信息…</p>
    <p v-if="state.error" role="alert">{{ state.error }} <button type="button" class="read" :disabled="locked" @click="refresh">刷新协议信息</button></p>
    <div v-for="row in state.published" :key="row.businessType" class="document">
      <a v-if="row.pdfPath" :href="API_BASE_URL + row.pdfPath" target="_blank" rel="noopener noreferrer">阅读{{ agreementTitles[row.businessType] }}第 {{ row.version }} 版</a>
      <span v-else>{{ agreementTitles[row.businessType] }}尚未发布</span>
      <div v-if="panel.selectable(row, personal)">
        <label><input type="checkbox" :checked="state.checked[row.businessType] === row.version" :disabled="state.busy || locked" @change="toggle(row, ($event.target as HTMLInputElement).checked)" />我同意{{ agreementTitles[row.businessType] }}第 {{ row.version }} 版</label>
      </div>
    </div>
    <template v-if="personal">
      <p v-for="row in state.documents" :key="row.businessType" class="document">
        {{ agreementTitles[row.businessType] }}<template v-if="row.version !== null">第 {{ row.version }} 版</template> · {{ statusLabels[row.status] }}
      </p>
      <button v-if="Object.keys(state.checked).length" type="button" class="confirm" :disabled="state.busy" @click="panel.submit()">确认已勾选的协议</button>
      <p v-if="state.loaded && !state.records.length" class="note">暂无本人同意记录</p>
      <p v-for="record in state.records" :key="`${record.businessType}-${record.version}-${record.confirmedAt}`" class="document">
        {{ agreementTitles[record.businessType] }}第 {{ record.version }} 版 · 已确认 · {{ sourceLabels[record.source] || '其他入口' }} · {{ formatDate(record.confirmedAt) }}
      </p>
    </template>
    <p class="note">{{ privacyHelp }}</p>
  </section>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, watch } from 'vue'
import { API_BASE_URL } from '@/api/http'
import { agreementTitles, consentPanelState, createConsentPanel, privacyHelp, sourceLabels, statusLabels, type ConsentApi, type PublishedDocument } from '../../../../shared/ui/consent-panel'

const props = withDefaults(defineProps<{ personal?: boolean; account: () => string; locked?: boolean; api?: ConsentApi }>(), { personal: false, locked: false })
const modules = import.meta.glob<ConsentApi>('../../api/consents.*', { eager: true })
const adapter = Object.values(modules)[0]
const state = reactive(consentPanelState())
const panel = createConsentPanel(state, async () => {
  if (props.api) return props.api
  if (!adapter) throw new Error('协议服务暂不可用')
  return adapter
}, () => props.account())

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
async function confirmAfterLogin(selected: ReturnType<typeof selections>, expectedAccount: string, intentIsCurrent: () => boolean) {
  if (state.recordingEnabled !== true) return ''
  return panel.submit(selected, expectedAccount, intentIsCurrent)
}
defineExpose({ refresh, reset: panel.reset, selections, clearSelections, confirmAfterLogin })
</script>

<style scoped>
.consent-panel { padding: 1em; border: 1px solid var(--dd-line, #EDE4D8); border-radius: var(--dd-radius, 8px); background: var(--dd-surface, #fff); color: var(--dd-ink, #2D2D2D); font-size: .95em; line-height: 1.5; }
h2 { font-size: 1.1em; margin: 0 0 .5em; }
.document { margin-block: .5em; }
.read, a { color: var(--dd-teal-700, #055E6B); }
.read { display: inline-block; background: transparent; border: 0; padding: .25em 0; font: inherit; text-decoration: underline; }
.confirm { color: var(--dd-action-primary-text); background: var(--dd-action-primary); border: 0; border-radius: 6px; padding: .45em .8em; font: inherit; }
.note { margin-top: .55em; color: var(--dd-text-secondary, #5C5C5C); }
.confirm:not(:disabled):is(:hover, :active) { color: var(--dd-action-primary-interactive-text); background: var(--dd-orange-700); }
</style>

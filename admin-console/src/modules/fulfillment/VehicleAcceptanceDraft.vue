<template>
  <el-button :type="primary ? 'primary' : undefined" @click="open">{{ buttonLabel || '统一验收资料' }}</el-button>
  <el-dialog
    v-model="visible"
    class="acceptance-editor-dialog"
    :class="{ 'pickup-acceptance-dialog': $slots['pickup-summary'] }"
    append-to-body
    top="5vh"
    :title="$slots['pickup-summary'] ? '取车交付验收资料' : '订单节点验收资料'"
    :fullscreen="content?.templateVersion === 'vehicle-acceptance-v2'" :width="$slots['pickup-summary'] ? 'min(1040px, 94vw)' : 'min(760px, 94vw)'"
    :close-on-click-modal="false"
  >
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-button v-if="error && !loading && !saving" @click="reloadAfterError">重新加载验收资料</el-button>
    <p v-if="loading">正在加载订单节点资料…</p>
    <template v-if="payload && content">
      <aside v-if="$slots['pickup-summary']" class="pickup-acceptance-summary-card">
        <slot name="pickup-summary" />
      </aside>
      <p>{{ payload.taskNo }} · {{ actionLabels[payload.action] || '车辆交接' }} · 资料版本 {{ version }}</p>
      <el-alert title="保存草稿不完成订单；冻结资料后双方签字，系统自动推进对应订单节点。打印不是必经步骤。" type="info" :closable="false" />
      <el-alert v-if="payload.draftContent" type="info" :closable="false" title="已载入原草稿。请按新版清单核验，保存后可从两端继续办理。" />
      <details v-if="payload.legacyReview"><summary>查看原草稿第 {{ payload.legacyReview.version }} 版检查与损伤记录</summary>
        <p v-for="item in payload.legacyReview.checks" :key="item.code">{{ item.label }} · {{ results.find(result => result.value === item.result)?.label }} {{ item.remark }}</p>
        <p v-for="damage in payload.legacyReview.damages" :key="damage.id">{{ damage.position }} · {{ damage.description }}</p>
      </details>
      <AcceptanceV2Fields v-if="content.templateVersion === 'vehicle-acceptance-v2'" :content="content" :payload="payload" :version="version" :path="path()" :disabled="!payload.editable || saving" @pending="pendingPhotos = $event"><template #fees><slot name="fees" :editable="payload.editable && !saving" :refresh-fees="refreshFees" /></template></AcceptanceV2Fields><el-form v-else label-position="top" :disabled="!payload.editable || saving">
        <div class="acceptance-fields">
          <el-form-item label="实际里程（公里）"><el-input-number v-model="content.mileage" :min="0" :max="10000000" :precision="0" /></el-form-item>
          <el-form-item v-for="item in energyFields" :key="item.key" :label="item.label"><el-input-number v-model="content[item.key]" :min="0" :max="100" /></el-form-item>
        </div>
        <el-form-item v-for="check in content.checks" :key="check.code" :label="labels[check.code]">
          <el-select v-model="check.result"><el-option v-for="option in results" :key="option.value" :label="option.label" :value="option.value" /></el-select>
          <el-input v-model="check.remark" placeholder="异常、不适用原因或检查说明" maxlength="1000" />
        </el-form-item>
        <el-form-item label="验收结论"><el-select v-model="content.conclusion"><el-option label="待检查" value="pending" /><el-option label="正常交接" value="normal" /><el-option label="有异常待处理" value="exception" /><el-option label="拒绝确认" value="refused" /></el-select></el-form-item>
        <el-form-item label="说明"><el-input v-model="content.remark" type="textarea" maxlength="2000" /></el-form-item>
        <el-form-item label="车况照片（每张不超过5MB）">
          <el-select v-model="photoPosition"><el-option v-for="item in photoPositions" :key="item.value" :value="item.value" :label="item.label" /></el-select>
          <input type="file" accept="image/jpeg,image/png,image/webp" :disabled="!payload.editable || saving" @change="uploadPhoto" />
        </el-form-item>
        <div v-for="(photo, index) in content.photos" :key="photo.assetId" class="acceptance-photo">
          <span>{{ photoPositions.find(item => item.value === photo.position)?.label }} · 照片{{ index + 1 }}</span>
          <el-input v-model="photo.remark" placeholder="照片说明" maxlength="500" />
          <el-button :disabled="false" @click="previewPhoto(photo.assetId)">查看照片</el-button>
          <el-button :disabled="!payload.editable || saving" @click="content.photos.splice(index, 1)">移出当前草稿</el-button>
        </div>
        <el-form-item label="局部损坏">
          <el-button @click="addDamage">添加损坏记录</el-button>
        </el-form-item>
        <section v-for="(damage, index) in content.damages" :key="damage.id">
          <p>损坏{{ index + 1 }}</p>
          <el-input v-model="damage.position" placeholder="损坏部位" maxlength="100" />
          <el-input v-model="damage.description" placeholder="范围、程度与双方异议" maxlength="1000" />
          <el-select v-model="damage.comparison"><el-option label="待核实" value="unverified" /><el-option label="已有损坏" value="existing" /><el-option label="新增或加重" value="new_or_worse" /></el-select>
          <el-select v-model="damage.overviewAssetId" placeholder="选择全景定位照片"><el-option v-for="(photo, n) in content.photos" :key="photo.assetId" :value="photo.assetId" :label="`照片${n + 1}：${photo.remark || photo.position}`" /></el-select>
          <el-select v-model="damage.detailAssetId" placeholder="选择局部特写照片"><el-option v-for="(photo, n) in content.photos" :key="photo.assetId" :value="photo.assetId" :label="`照片${n + 1}：${photo.remark || photo.position}`" /></el-select>
          <el-button @click="content.damages.splice(index, 1)">移除损坏记录</el-button>
        </section>
      </el-form>
      <p v-if="notice" role="status">{{ notice }}</p>
      <ul v-if="readiness.length"><li v-for="item in readiness" :key="item">{{ item }}</li></ul>
      <el-button v-if="payload.editable" type="primary" :loading="saving" @click="save">保存验收草稿</el-button>
      <el-button v-if="payload.editable && version" :disabled="saving || pendingPhotos" @click="freeze">核对并冻结签署版本</el-button>
      <template v-if="payload.record?.status === 'awaiting_signatures' && !payload.record.staffSigned">
        <p>客户需在本人小程序订单中阅读并签署，员工不能代签。</p>
        <AcceptanceSignaturePad :path="path()+'/sign'" :version="version" :content-hash="payload.record.contentHash" @signed="open" />
      </template>
      <p v-if="payload.record?.status === 'awaiting_signatures' && payload.record.staffSigned">工作人员已签署，等待授权交接人确认。</p>
      <p v-if="payload.record?.status === 'completed'">双方已确认，本次交接验收已完成。</p>
      <el-alert v-if="payload.record?.status === 'disputed'" :title="'客户异议：'+(payload.disputeReason || '请联系客户核实')+'；订单节点未完成。'" type="warning" :closable="false" />
      <el-button v-if="auth.hasPermission('fulfillment.acceptance.reopen') && ['awaiting_signatures','disputed'].includes(payload.record?.status || '')" :disabled="saving" @click="reopen">更正资料并重新签署</el-button>
      <template v-if="payload.record && payload.record.status !== 'draft'">
        <el-button :loading="printing" @click="preparePrint('a4', $event)">A4完整验收单</el-button>
        <el-button :loading="printing" @click="preparePrint('thermal80', $event)">80mm热敏交接摘要</el-button>
      </template>
    </template>
  </el-dialog>
  <el-dialog v-model="previewVisible" title="验收照片" width="min(800px, 94vw)" @closed="clearPreview"><img v-if="previewUrl" :src="previewUrl" alt="车辆验收照片" style="max-width:100%" /></el-dialog>
  <el-dialog v-model="printVisible" title="打印预览（打印不会完成订单）" width="min(900px, 96vw)" @closed="closePrint">
    <p>请在打印机设置中选择对应纸宽。打印仅用于查阅，正式验收必须由员工与客户在线电子签署完成。</p>
    <el-button :disabled="!printReady" @click="printFrame?.contentWindow?.print()">选择打印机并打印</el-button>
    <iframe ref="printFrame" :srcdoc="printHtml" title="车辆交接打印预览" sandbox="allow-same-origin allow-modals" style="width:100%;height:65vh;border:0" @load="printReady = true" />
  </el-dialog>
</template>

<script setup lang="ts">
import { ref, onBeforeUnmount } from 'vue'
import { ElMessageBox } from 'element-plus'
import { useAuthStore } from '@/stores/auth'
import { request, requestText } from '../../api/http'
import AcceptanceSignaturePad from './AcceptanceSignaturePad.vue'

import AcceptanceV2Fields from './AcceptanceV2Fields.vue'
import type { AcceptanceContent as Content, AcceptancePayload as Payload } from './acceptance-types'
const props = defineProps<{taskId:string; buttonLabel?:string; primary?:boolean}>()
const auth = useAuthStore()
const pendingPhotos=ref(false)
const actionLabels:Record<string,string>={pickup:'取车交付',return:'还车接收',hosting_verify:'托管接收',cooperation_intake:'合作车辆入场接收',cooperation_exit:'合作车辆离场交付',cooperation_pickup:'合作车辆取车交付',cooperation_return:'合作车辆还车接收'}
const visible = ref(false), loading = ref(false), saving = ref(false)
const printing = ref(false), printVisible = ref(false), printReady = ref(false), printHtml = ref(''), printFrame = ref<HTMLIFrameElement | null>(null)
const photoPosition = ref('front'), previewVisible = ref(false), previewUrl = ref('')
const photoPositions = [{value:'front',label:'车头'},{value:'rear',label:'车尾'},{value:'left',label:'左侧'},{value:'right',label:'右侧'},{value:'interior',label:'内饰'},{value:'dashboard',label:'仪表'},{value:'equipment',label:'设备'},{value:'other',label:'局部特写或其他'}]
const error = ref(''), notice = ref(''), version = ref(0), readiness = ref<string[]>([])
const payload = ref<Payload | null>(null), content = ref<Content | null>(null)
const labels: Record<string, string> = { exterior: '车身外观与玻璃', tyres: '轮胎与仪表', interior: '内饰及清洁', equipment: '房车电器与水路', inventory: '钥匙证件及随车物品' }
const results = [{ value: 'unchecked', label: '未检查' }, { value: 'normal', label: '正常' }, { value: 'abnormal', label: '异常' }, { value: 'not_applicable', label: '不适用' }]
const energyFields = [{ key: 'fuelPercent', label: '油量（%）' }, { key: 'batteryPercent', label: '电量（%）' }, { key: 'waterPercent', label: '水量（%）' }] as const
const path = () => `/admin/v1/fulfillment/tasks/${encodeURIComponent(props.taskId)}/acceptance`
async function reopen() {
  try {
    const result = await ElMessageBox.prompt('更正会产生新版本，双方必须重新确认；原有版本和签字仍保留。请说明更正原因。', '更正本次交接', { inputValidator: value => Boolean(value && value.trim().length >= 5) || '请填写至少5字的原因', confirmButtonText: '建立更正版本', cancelButtonText: '取消' })
    saving.value = true; error.value = ''
    await request(path()+'/reopen', { method:'POST',body:JSON.stringify({expectedVersion:version.value,reason:result.value}) })
    await open()
  } catch(e) { if(e !== 'cancel' && e !== 'close') error.value = e instanceof Error ? e.message : '更正失败，请刷新后重试' }
  finally { saving.value = false }
}
let printTrigger: HTMLElement | null = null
function closePrint() {
  printHtml.value = ''
  printTrigger?.focus()
  printTrigger = null
}
async function preparePrint(format: 'a4' | 'thermal80', event: MouseEvent) {
  printTrigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
  printing.value = true; error.value = ''; printReady.value = false
  try {
    const result = await request<{html:string}>(`${path()}/print?format=${format}&version=${version.value}`)
    printHtml.value = result.html; printVisible.value = true
  } catch(e) { error.value = e instanceof Error ? e.message : '打印资料加载失败' }
  finally { printing.value = false }
}
async function freeze() {
  saving.value=true;error.value=''
  try {
    // 保存当前表单后冻结该版本，不能冻结尚未显示在界面的陈旧资料。
    const saved=await request<{version:number}>(path(),{method:'PUT',body:JSON.stringify({expectedVersion:version.value,expectedContextToken:payload.value?.contextToken,content:content.value})})
    version.value=saved.version
    await request(path()+'/freeze',{method:'POST',body:JSON.stringify({expectedVersion:version.value})})
    await open()
  } catch(e){error.value=e instanceof Error?e.message:'冻结失败，请核对资料'}finally{saving.value=false}
}
function clearPreview() { if (previewUrl.value) URL.revokeObjectURL(previewUrl.value); previewUrl.value = '' }
onBeforeUnmount(clearPreview)
async function previewPhoto(id: string) {
  try { const response = await requestText(`${path()}/photos/${encodeURIComponent(id)}`); clearPreview(); previewUrl.value = URL.createObjectURL(await response.blob()); previewVisible.value = true }
  catch(e) { error.value = e instanceof Error ? e.message : '照片加载失败' }
}
function addDamage() { content.value?.damages.push({ id: crypto.randomUUID(), position: '', description: '', comparison: 'unverified', overviewAssetId: null, detailAssetId: null }) }
async function uploadPhoto(event: Event) {
  const input = event.target as HTMLInputElement, file = input.files?.[0]
  if (!file || !content.value) return
  if (file.size > 5 * 1024 * 1024) { error.value = '照片不得超过5MB'; input.value = ''; return }
  saving.value = true; error.value = ''
  const position = photoPosition.value
  try { const form = new FormData(); form.append('file', file); const asset = await request<{id:string}>(`${path()}/photos?${new URLSearchParams({source:'pc',label:photoPositions.find(p=>p.value===position)?.label||'车况照片',requestKey:crypto.randomUUID()})}`, {method:'POST',body:form}); content.value.photos.push({assetId:asset.id,position,remark:''}); notice.value = '照片已上传，请保存草稿以关联本次版本' }
  catch(e) { error.value = e instanceof Error ? e.message : '上传失败，请重试' }
  finally { saving.value = false; input.value = '' }
}
async function refreshFees() {
  const current = payload.value
  if (!current?.editable) return
  try {
    const updated = await request<Payload>(path())
    if (payload.value !== current) return
    if (!updated.editable || JSON.stringify([current.context, current.baseline]) !== JSON.stringify([updated.context, updated.baseline])) {
      error.value = '交接资料已变化，请重新加载并核对实车及交车基准'
      return
    }
    current.fees = updated.fees
    current.contextToken = updated.contextToken
  } catch (e) {
    error.value = e instanceof Error ? e.message : '费用刷新失败，请重新核对'
  }
}
async function reloadAfterError() {
  if (payload.value?.editable) {
    try {
      await ElMessageBox.confirm('重新加载会替换当前未保存的填写内容。', '重新核对验收资料', { confirmButtonText: '重新加载', cancelButtonText: '保留填写' })
    } catch { return }
  }
  await open()
}
async function open() {
  visible.value = true; loading.value = true; error.value = ''; notice.value = ''; payload.value = null
  try {
    const result = await request<Payload>(path())
    payload.value = result; content.value = result.draftContent ?? result.record?.content ?? result.template; version.value = result.record?.version ?? 0; readiness.value = result.readiness
  } catch (e) { error.value = e instanceof Error ? e.message : '加载失败' }
  finally { loading.value = false }
}
async function save() {
  saving.value = true; error.value = ''; notice.value = ''
  try {
    const result = await request<{ version: number; readiness: string[] }>(path(), { method: 'PUT', body: JSON.stringify({ expectedVersion: version.value, expectedContextToken: payload.value?.contextToken, content: content.value }) })
    version.value = result.version; readiness.value = result.readiness
    if (payload.value?.draftContent) payload.value.draftContent = null
    notice.value = '草稿已保存，订单状态未变更'
  } catch (e) { error.value = e instanceof Error ? e.message : '保存失败，请保留当前内容重试' }
  finally { saving.value = false }
}
</script>

<style scoped>
.acceptance-fields { display: grid; grid-template-columns: repeat(auto-fit,minmax(180px,1fr)); gap: 12px; }
:global(.acceptance-editor-dialog .el-dialog__body) { max-height: 78vh; overflow-y: auto; }

:global(.pickup-acceptance-dialog .el-dialog__body) {
  display: grid;
  grid-template-columns: minmax(210px, 0.75fr) minmax(0, 1.7fr);
  align-items: start;
  gap: 12px 16px;
}

:global(.pickup-acceptance-dialog .el-dialog__body > *) {
  grid-column: 2;
  min-width: 0;
  margin: 0;
}

:global(.pickup-acceptance-dialog .el-dialog__body > .pickup-acceptance-summary-card) {
  grid-column: 1;
  grid-row: 1 / span 3;
}

.pickup-acceptance-summary-card,
:global(.pickup-acceptance-dialog .el-dialog__body > .el-form) {
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
  box-shadow: var(--dd-shadow-card);
}

.pickup-acceptance-summary-card :deep(h3) {
  margin: 0;
  color: var(--dd-nav);
  font-size: var(--dd-pc-section);
}

:global(.pickup-acceptance-dialog .el-form-item__content) {
  gap: 8px;
}

:global(.pickup-acceptance-dialog .el-dialog__body > .el-button) {
  justify-self: start;
}

@media (max-width: 760px) {
  :global(.pickup-acceptance-dialog .el-dialog__body) {
    grid-template-columns: minmax(0, 1fr);
  }

  :global(.pickup-acceptance-dialog .el-dialog__body > *),
  :global(.pickup-acceptance-dialog .el-dialog__body > .pickup-acceptance-summary-card) {
    grid-column: 1;
    grid-row: auto;
  }
}
</style>

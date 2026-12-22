<template>
  <view class="screen direction-b-screen operation-screen">
    <button class="action" size="mini" :disabled="busy" @tap="load(page)">刷新任务</button>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-if="loaded && !tasks.length && !error" class="card">暂无指派给我的托管核验任务</view>
    <view v-for="task in tasks" :key="task.id" class="card">
      <view class="section-title">{{ task.applicationNo }}</view>
      <view><text class="status-pill">{{ task.status.name }}</text></view>
      <view>{{ task.storeName }} · {{ task.contactName }}</view>
      <view>任务号：{{ task.taskNo }}</view>
      <view v-if="task.revenueSharePercent != null">{{ task.status.code === 'completed' ? '原记录分成' : '车主选择分成' }} {{ task.revenueSharePercent }}% · {{ maintenanceLabel(task.revenueSharePercent) }}</view>
      <view v-if="!hasNewPlan(task) && ['pending', 'accepted', 'in_progress'].includes(task.status.code)">托管方案待确认，请刷新或联系托管审核人员。</view>
      <view v-if="task.note">办理备注：{{ task.note }}</view>
      <view v-if="task.completionResult?.summary">{{ task.completionResult.summary }}</view>
      <button class="action" v-if="hasNewPlan(task) && task.status.code === 'pending'" size="mini" :disabled="busy" @tap="transition(task, 'accepted')">接单</button>
      <button class="action" :class="{ 'action-primary': !selected && tasks.find(item => item.status.code === 'accepted')?.id === task.id }" v-if="hasNewPlan(task) && task.status.code === 'accepted'" size="mini" :disabled="busy" @tap="transition(task, 'in_progress')">开始现场核验</button>
      <button class="action" v-if="hasNewPlan(task) && task.status.code === 'in_progress' && selected !== task.id" size="mini" :disabled="busy" @tap="open(task)">填写核验资料</button>
      <view v-if="hasNewPlan(task) && task.status.code === 'in_progress' && selected === task.id && draft">
        <picker :disabled="busy || !vehicles.length" :range="vehicles" range-key="label" @change="chooseVehicle">
          <view>核验车辆：{{ vehicle?.label || '请选择车辆' }}</view>
        </picker>
        <view v-if="!vehicles.length && !busy">暂无可选车辆，请核对车辆库的门店、托管形态和车主绑定</view>
        <button class="action" size="mini" :disabled="busy" @tap="open(task)">刷新候选车辆</button>
        <checkbox-group @change="draft.checked = $event.detail.value">
          <label v-for="item in task.checklist" :key="item.code" class="check">
            <checkbox :value="item.code" :checked="draft.checked.includes(item.code)" :disabled="busy" />{{ item.label }}
            <view>{{ item.copy }}</view>
          </label>
        </checkbox-group>
        <input v-model="draft.signer" :disabled="busy" maxlength="80" placeholder="车主或授权签字人姓名" />
        <input v-model="draft.contractNo" :disabled="busy" maxlength="80" placeholder="合同归档编号" />
        <input v-model="draft.location" :disabled="busy" maxlength="80" placeholder="车辆入库库位" />
        <textarea v-model="draft.note" :disabled="busy" maxlength="200" placeholder="核验备注（选填）" />
        <button class="action" size="mini" :disabled="busy" @tap="pick(task, 'photos')">添加现场照片（{{ draft.photos.length }} 张）</button>
        <button class="action" size="mini" :disabled="busy" @tap="pick(task, 'contract')">{{ draft.contract ? '重新上传合同归档照片' : '上传合同归档照片' }}</button>
        <view v-if="draft.signature">签字凭证已上传</view>
        <button class="action" v-if="draft.signature" size="mini" :disabled="busy" @tap="draft.signature = ''">重新签字</button>
        <HostingSignature v-else :key="task.id" :disabled="busy" @ready="saveSignature(task, $event)" />
        <button class="action action-primary" :disabled="busy" @tap="finish(task)">确认归档并完成入库</button>
      </view>
    </view>
    <view v-if="pages > 1">
      <button class="action" size="mini" :disabled="busy || page <= 1" @tap="load(page - 1)">上一页</button>
      <text>第 {{ page }} / {{ pages }} 页</text>
      <button class="action" size="mini" :disabled="busy || page >= pages" @tap="load(page + 1)">下一页</button>
    </view>
  </view>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import HostingSignature from '../../components/HostingSignature.vue'
import { request, requireSession, uploadPhoto } from '../../utils/api.js'

const base = '/ops/v1/tasks'
const tasks = ref([])
const page = ref(1)
const pages = ref(0)
const loaded = ref(false)
const busy = ref(false)
const error = ref('')
const selected = ref('')
const vehicles = ref([])
const drafts = reactive({})
const draft = computed(() => drafts[selected.value])
const vehicle = computed(() => vehicles.value.find(item => item.id === draft.value?.vehicleId))
const taskPath = task => base + '/' + encodeURIComponent(task.id)

async function run(action) {
  if (busy.value || !requireSession()) return
  busy.value = true
  error.value = ''
  try { await action() }
  catch (cause) { error.value = cause.message || '办理失败，请刷新任务后重试' }
  finally { busy.value = false }
}
function load(target) {
  return run(async () => {
    const data = await request(base, { data: { domain: 'hosting', taskType: 'hosting_verify', page: target, pageSize: 10 } })
    tasks.value = data.tasks
    page.value = data.pagination.current
    pages.value = data.pagination.pages
    selected.value = ''
    vehicles.value = []
    loaded.value = true
  })
}
function open(task) {
  return run(async () => {
    selected.value = task.id
    vehicles.value = []
    drafts[task.id] ??= { vehicleId: '', checked: [], signer: '', contractNo: '', location: '', note: '', photos: [], contract: '', signature: '' }
    const data = await request(taskPath(task) + '/hosting-vehicles')
    vehicles.value = data.vehicles.filter(item => item.licensePlate?.trim()).map(item => ({ ...item, label: [item.licensePlate, item.name].filter(Boolean).join(' · ') }))
    if (!vehicle.value) draft.value.vehicleId = ''
  })
}
function chooseVehicle(event) {
  draft.value.vehicleId = vehicles.value[Number(event.detail.value)]?.id || ''
}
async function update(task, data) {
  const updated = await request(taskPath(task) + '/status', { method: 'PUT', data })
  tasks.value = tasks.value.map(item => item.id === task.id ? updated : item)
}
function transition(task, status) {
  return run(() => update(task, { status }))
}
function pick(task, field) {
  return run(async () => {
    const result = await new Promise((resolve, reject) => uni.chooseImage({
      count: field === 'photos' ? 9 : 1, sizeType: ['compressed'], sourceType: ['camera', 'album'],
      success: resolve, fail: cause => /cancel/.test(cause.errMsg) ? resolve(null) : reject(new Error('选取图片失败，请重试')),
    }))
    for (const path of result?.tempFilePaths || []) {
      const asset = await uploadPhoto(taskPath(task) + '/evidence/upload', path)
      if (field === 'photos') drafts[task.id].photos.push(asset.id)
      else drafts[task.id].contract = asset.id
    }
  })
}
function saveSignature(task, path) {
  return run(async () => {
    const asset = await uploadPhoto(taskPath(task) + '/evidence/upload', path)
    drafts[task.id].signature = asset.id
  })
}
function hasNewPlan(task) {
  return [30, 40].includes(task.revenueSharePercent)
}

function maintenanceLabel(percent) {
  if (percent === 30 || percent === 60) return '叨叨房车承担维保'
  if (percent === 40 || percent === 70) return '车主承担维保'
  return '维保责任待核查'
}

function finish(task) {
  return run(async () => {
    if (!hasNewPlan(task)) throw new Error('托管方案加载失败，请重试')
    const form = drafts[task.id]
    const car = vehicle.value
    if (!car) throw new Error('请选择对应门店的核验车辆')
    if (task.checklist.some(item => item.required && !form.checked.includes(item.code))) throw new Error('请逐项完成现场核验')
    if (!form.signer.trim() || !form.signature) throw new Error('请填写签字人姓名并保存签名')
    if (!form.contractNo.trim() || !form.contract) throw new Error('请填写合同归档编号并上传归档照片')
    if (!form.location.trim()) throw new Error('请填写车辆入库库位')
    if (task.revenueSharePercent && !form.photos.length) throw new Error('请上传本次验车的现场照片')
    const confirmed = await new Promise((resolve, reject) => uni.showModal({
      title: '确认完成核验', content: '确认将 ' + car.licensePlate + ' 绑定至本申请车主，并归档合同和签名？',
      success: result => resolve(result.confirm), fail: () => reject(new Error('请重新确认入库')),
    }))
    if (!confirmed) return
    await update(task, {
      status: 'completed', note: form.note.trim() || undefined,
      assetIntake: { vehicleId: car.id, licensePlate: car.licensePlate, contractNo: form.contractNo.trim(),
        signatureAssetId: form.signature, contractFileAssetId: form.contract, photoAssetIds: form.photos,
        revenueSharePercent: task.revenueSharePercent },
      completionResult: { resultType: 'normal', summary: car.licensePlate + ' 已入库，合同归档号 ' + form.contractNo.trim(),
        metrics: { signerName: form.signer.trim(), inventoryLocation: form.location.trim() },
        checklist: task.checklist.map(item => ({ code: item.code, label: item.label, passed: form.checked.includes(item.code) })),
        assetIds: [...form.photos, form.signature, form.contract] },
    })
    delete drafts[task.id]
    selected.value = ''
    uni.showToast({ title: '核验已完成' })
  })
}
onLoad(() => load(1))
</script>

<style scoped>
.check { display: block; margin: 20rpx 0; }
</style>
<style scoped src="../../styles/operations-direction-b.css"></style>

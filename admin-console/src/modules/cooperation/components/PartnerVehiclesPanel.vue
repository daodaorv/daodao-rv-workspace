<template>
  <section class="partner-vehicles">
    <p v-if="!allowed">合作业务未启用或没有合作方管理权限。</p>
    <template v-else>
      <p>车辆来源与经营关系分别记录，同车可同时具备两种关系。来源仅在车辆库修改，各分区数量不可直接相加。</p>
      <nav aria-label="车辆关系分区"><button v-for="item in sections" :key="item.value" :data-section="item.value" :aria-pressed="section === item.value" @click="selectSection(item.value)">{{ item.label }}</button></nav>
      <div class="actions"><button :disabled="loading || busy" @click="load">刷新</button><button v-if="eligible" :disabled="busy" @click="open('create')">首次分配</button><a v-if="auth.hasPermission('vehicles.manage')" href="/vehicles">前往车辆库维护来源</a></div>
      <p v-if="error" role="alert">{{ error }} <button @click="load">重试</button></p>
      <p v-if="loading" role="status">正在加载…</p>
      <div v-else class="table-wrap">
        <table v-if="section === 'source'"><thead><tr><th>车辆</th><th>车牌</th><th>关系</th><th>门店</th><th>入库时间</th></tr></thead><tbody><tr v-for="vehicle in sources" :key="vehicle.id"><td>{{ vehicle.name }}</td><td>{{ vehicle.licensePlate || '无车牌' }}</td><td>来源车辆</td><td>{{ vehicle.storeName }}</td><td>{{ time(vehicle.intakeAt) }}</td></tr><tr v-if="!sources.length"><td colspan="5">暂无来源车辆</td></tr></tbody></table>
        <table v-else><thead><tr><th>车辆</th><th>车辆来源</th><th>关系</th><th>经营方</th><th>经营分成</th><th>起止时间</th><th>原因</th><th>操作</th></tr></thead><tbody><tr v-for="item in assignments" :key="item.id"><td>{{ item.vehicle.name }}（{{ item.vehicle.licensePlate || '无车牌' }}）</td><td>{{ sourceLabels[item.vehicle.sourceType] || '其他来源' }}</td><td>{{ section === 'active' ? '经营车辆' : '分配历史' }}<span v-if="item.vehicle.sourceOwnerId === partnerId && ['partner','agency'].includes(item.vehicle.sourceType)"> · 来源车辆</span></td><td>{{ item.partner.name }}</td><td>{{ item.basisPoints == null ? '按协议' : `${(item.basisPoints / 100).toFixed(2)}%` }}</td><td>{{ time(item.startedAt) }} — {{ time(item.endedAt) }}</td><td>{{ item.endReason || item.reason }}</td><td><template v-if="item.status === 'active'"><button :disabled="busy" @click="open('transfer', item)">转配</button><button :disabled="busy" @click="open('end', item)">收回</button></template></td></tr><tr v-if="!assignments.length"><td colspan="8">暂无经营分配记录</td></tr></tbody></table>
      </div>
      <div class="actions" aria-label="关系分页"><button :disabled="loading || pages[section] <= 1" @click="changePage(-1)">上一页</button><span>第 {{ pages[section] }} 页，共 {{ totals[section] }} 条</span><button :disabled="loading || pages[section] * pageSize >= totals[section]" @click="changePage(1)">下一页</button></div>
      <div v-if="dialog" class="assignment-dialog" role="dialog" aria-modal="true" :aria-label="dialogTitle">
        <h3>{{ dialogTitle }}</h3><p>{{ mode === 'create' ? `经营方：${currentPartner?.name || partnerId}` : `原经营方：${editing?.partner.name}` }}</p>
        <template v-if="mode === 'create'"><label>查找车辆<input v-model="vehicleKeyword" aria-label="车辆搜索" @keyup.enter="searchVehicles" /></label><button :disabled="optionsLoading" @click="searchVehicles">查询车辆</button><label>车辆<select v-model="form.vehicleId" aria-label="分配车辆"><option value="">请选择车辆</option><option v-for="item in vehicles" :key="item.id" :value="item.id">{{ item.name }}（{{ item.licensePlate || '无车牌' }}）</option></select></label><div class="actions"><button :disabled="optionsLoading || vehiclePage <= 1" @click="vehiclePage--; loadVehicles()">上一批车辆</button><span>共 {{ vehicleTotal }} 辆</span><button :disabled="optionsLoading || vehiclePage * pageSize >= vehicleTotal" @click="vehiclePage++; loadVehicles()">下一批车辆</button></div></template>
        <template v-if="mode === 'transfer'"><p>车辆：{{ editing?.vehicle.name }}</p><label>查找目标经营方<input v-model="partyKeyword" @keyup.enter="searchParties" /></label><button :disabled="optionsLoading" @click="searchParties">查询代理商</button><label>目标经营方<select v-model="form.partnerId" aria-label="目标经营方"><option value="">请选择目标代理商</option><option v-for="item in agencies" :key="item.id" :value="item.id">{{ item.name }}</option></select></label><div class="actions"><button :disabled="optionsLoading || partyPage <= 1" @click="partyPage--; loadParties()">上一批代理商</button><span>候选主体共 {{ partyTotal }} 条，仅展示有效代理经营身份</span><button :disabled="optionsLoading || partyPage * pageSize >= partyTotal" @click="partyPage++; loadParties()">下一批代理商</button></div></template>
        <label v-if="mode !== 'end'">经营分成（基点，可空）<input v-model="form.basisPoints" aria-label="经营分成基点" inputmode="numeric" /></label>
        <label>操作原因<textarea v-model="form.reason" aria-label="操作原因" maxlength="200" rows="3" /></label>
        <p v-if="formError" role="alert">{{ formError }}</p><div class="actions"><button :disabled="busy" @click="closeDialog">取消</button><button :disabled="busy || optionsLoading" @click="save">{{ busy ? '保存中…' : '保存' }}</button></div>
      </div>
    </template>
  </section>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { getPartnerProfile, listCooperationParties, type CooperationProfile } from '../../../api/cooperation'
import { fetchAdminVehicles } from '../../../api/vehicles'
import { createVehicleOperatingAssignment, endVehicleOperatingAssignment, listVehicleOperatingAssignments, transferVehicleOperatingAssignment, type OperatingAssignment } from '../../../api/vehicle-operating-assignments'
import { cooperationManagementEnabled } from '../../../config/business-features'
import { useAuthStore } from '../../../stores/auth'
const props = defineProps<{ partnerId: string }>()
const auth = useAuthStore()
const allowed = computed(() => cooperationManagementEnabled && auth.hasPermission('cooperation.partners.manage'))
type Section = 'source' | 'active' | 'ended'
const sections: Array<{ value: Section; label: string }> = [{ value: 'source', label: '来源车辆' }, { value: 'active', label: '经营车辆' }, { value: 'ended', label: '分配历史' }]
const section = ref<Section>('source'), pages = ref({ source: 1, active: 1, ended: 1 }), totals = ref({ source: 0, active: 0, ended: 0 })
const pageSize = 20, currentPartner = ref<CooperationProfile | null>(null), sources = ref<CooperationProfile['vehicles']>([]), assignments = ref<OperatingAssignment[]>([])
const loading = ref(false), error = ref(''), busy = ref(false), dialog = ref(false), formError = ref(''), mode = ref<'create' | 'transfer' | 'end'>('create'), editing = ref<OperatingAssignment | null>(null)
const eligible = computed(() => currentPartner.value?.status === 'active' && ['agency', 'operator'].every(role => currentPartner.value?.roles.some(item => item.role === role && item.status === 'active')))
const form = ref({ vehicleId: '', partnerId: '', basisPoints: '', reason: '' })
const dialogTitle = computed(() => ({ create: '首次分配经营车辆', transfer: '转配经营车辆', end: '收回经营车辆' })[mode.value])
const vehicles = ref<Array<{ id: string; name: string; licensePlate?: string | null }>>([]), agencies = ref<Array<{ id: string; name: string }>>([])
const vehicleKeyword = ref(''), partyKeyword = ref(''), vehiclePage = ref(1), partyPage = ref(1), vehicleTotal = ref(0), partyTotal = ref(0), optionsLoading = ref(false)
const sourceLabels: Record<string, string> = { self_operated: '平台自营', partner: '合作商', agency: '代理商', hosting: '托管车主' }
const time = (value: string | null) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
let requestVersion = 0, contextVersion = 0, optionVersion = 0
async function load() {
  const version = ++requestVersion, id = props.partnerId, target = section.value, page = pages.value[target]
  if (!allowed.value || !id) return
  loading.value = true; error.value = ''; sources.value = []; assignments.value = []
  try {
    if (target === 'source') {
      const data = await getPartnerProfile(id, { vehiclesPage: page, vehiclesPageSize: pageSize })
      if (version !== requestVersion) return
      currentPartner.value = data; sources.value = data.vehicles; totals.value.source = data.vehiclesTotal
    } else {
      const data = await listVehicleOperatingAssignments({ partnerId: id, status: target, page, pageSize })
      if (version !== requestVersion) return
      assignments.value = data.items; totals.value[target] = data.total
    }
  } catch (e) { if (version === requestVersion) error.value = e instanceof Error ? e.message : '车辆关系加载失败' }
  finally { if (version === requestVersion) loading.value = false }
}
function selectSection(value: Section) { section.value = value; void load() }
function changePage(delta: number) { pages.value[section.value] += delta; void load() }
function closeDialog() { dialog.value = false; ++optionVersion; optionsLoading.value = false }
async function loadVehicles() {
  const version = ++optionVersion; optionsLoading.value = true; formError.value = ''; vehicles.value = []
  try { const data = await fetchAdminVehicles({ keyword: vehicleKeyword.value.trim() || undefined, page: vehiclePage.value, pageSize }); if (version !== optionVersion) return; vehicles.value = data.vehicles; vehicleTotal.value = data.pagination.total }
  catch (e) { if (version === optionVersion) formError.value = e instanceof Error ? e.message : '车辆加载失败' }
  finally { if (version === optionVersion) optionsLoading.value = false }
}
async function loadParties() {
  const version = ++optionVersion; optionsLoading.value = true; formError.value = ''; agencies.value = []
  try { const data = await listCooperationParties(partyKeyword.value.trim(), partyPage.value, pageSize); if (version !== optionVersion) return; agencies.value = data.items.filter(item => item.id !== props.partnerId && item.roles.includes('agency') && item.roles.includes('operator')); partyTotal.value = data.total }
  catch (e) { if (version === optionVersion) formError.value = e instanceof Error ? e.message : '代理商加载失败' }
  finally { if (version === optionVersion) optionsLoading.value = false }
}
function searchVehicles() { vehiclePage.value = 1; void loadVehicles() }
function searchParties() { partyPage.value = 1; void loadParties() }
function open(value: typeof mode.value, item?: OperatingAssignment) {
  if (!allowed.value || busy.value || (value === 'create' && !eligible.value)) return
  mode.value = value; editing.value = item || null; form.value = { vehicleId: item?.vehicleId || '', partnerId: value === 'create' ? props.partnerId : '', basisPoints: item?.basisPoints == null ? '' : String(item.basisPoints), reason: '' }; formError.value = ''; dialog.value = true
  if (value === 'create') { vehicleKeyword.value = ''; searchVehicles() }
  if (value === 'transfer') { partyKeyword.value = ''; searchParties() }
}
async function save() {
  if (!allowed.value || busy.value || !dialog.value) return
  const value = { ...form.value }, reason = value.reason.trim(), bp = value.basisPoints.trim() === '' ? null : Number(value.basisPoints)
  formError.value = ''
  if (reason.length < 2 || reason.length > 200) { formError.value = '请填写2至200字操作原因'; return }
  if (mode.value !== 'end' && (!value.vehicleId || !value.partnerId)) { formError.value = '请选择车辆及目标经营方'; return }
  if (mode.value === 'transfer' && value.partnerId === props.partnerId) { formError.value = '目标经营方不能与原经营方相同'; return }
  if (mode.value !== 'end' && bp !== null && (!Number.isInteger(bp) || bp < 0 || bp > 10000)) { formError.value = '经营分成须为0至10000的整数基点'; return }
  const context = contextVersion, id = props.partnerId, operation = mode.value, assignmentId = editing.value?.id
  busy.value = true
  try {
    if (operation === 'end') await endVehicleOperatingAssignment(assignmentId!, reason)
    else if (operation === 'transfer') await transferVehicleOperatingAssignment(assignmentId!, { partnerId: value.partnerId, basisPoints: bp, reason })
    else await createVehicleOperatingAssignment({ vehicleId: value.vehicleId, partnerId: id, basisPoints: bp, reason })
    if (context !== contextVersion) return
    closeDialog(); await load()
  } catch (e) { if (context === contextVersion) formError.value = e instanceof Error ? e.message : '保存失败，输入已保留' }
  finally { if (context === contextVersion) busy.value = false }
}
watch(() => [props.partnerId, allowed.value] as const, () => {
  ++contextVersion; ++requestVersion; closeDialog(); busy.value = false; currentPartner.value = null; sources.value = []; assignments.value = []; loading.value = false; error.value = ''; section.value = 'source'; pages.value = { source: 1, active: 1, ended: 1 }; totals.value = { source: 0, active: 0, ended: 0 }; void load()
}, { immediate: true })
onBeforeUnmount(() => { ++contextVersion; ++requestVersion; ++optionVersion })
</script>
<style scoped>
.partner-vehicles{display:grid;gap:16px}nav,.actions{display:flex;gap:12px;align-items:center;flex-wrap:wrap}button,input,select,textarea{font:inherit;padding:8px;border:1px solid #cbd5e1;border-radius:6px}button{cursor:pointer;background:white;color:#235cb8}button:disabled{opacity:.5;cursor:not-allowed}button[aria-pressed=true]{background:#e8f1ff}p{margin:0;color:#526076}[role=alert]{color:#b42318}.table-wrap{overflow:auto}table{width:100%;text-align:left;border-collapse:collapse}th,td{padding:12px;border-bottom:1px solid #e2e8f0;white-space:nowrap}.assignment-dialog{position:fixed;inset:8vh auto auto 50%;transform:translateX(-50%);width:min(620px,88vw);max-height:78vh;overflow:auto;background:white;padding:24px;box-shadow:0 10px 50px #0003;z-index:2200;display:grid;gap:14px;border-radius:10px}.assignment-dialog label{display:grid;gap:6px}
</style>

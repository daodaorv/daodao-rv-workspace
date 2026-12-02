<template>
  <section class="workbench">
    <RentalSettlementNotice />
    <h1>服务单</h1>
    <p>取还与停车可开在同一张单上。代交接关联合作方外部订单，费用进入结算总表。</p>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <div class="toolbar">
      <el-input v-model="filters.keyword" clearable placeholder="服务单号、车牌或关联订单" @keyup.enter="search" />
      <el-select v-model="filters.service" clearable placeholder="全部类型" @change="search">
        <el-option label="取还" value="handover" /><el-option label="停车" value="parking" /><el-option label="代交接" value="external" />
      </el-select>
      <el-select v-model="filters.orderType" clearable placeholder="全部关联方式" @change="search">
        <el-option label="平台订单" value="platform" /><el-option label="外部订单号" value="external" />
      </el-select>
      <el-select v-model="filters.partnerId" clearable filterable placeholder="全部合作方" @change="search">
        <el-option v-for="partner in options?.partners" :key="partner.id" :value="partner.id" :label="partner.name" />
      </el-select>
      <el-select v-model="filters.status" clearable placeholder="全部状态" @change="search">
        <el-option v-for="(label, value) in states" :key="value" :value="value" :label="label" />
      </el-select>
      <el-button @click="search">查询</el-button>
      <el-button type="primary" @click="openNew">新建服务单</el-button>
    </div>
    <el-table :data="items" v-loading="loading">
      <el-table-column prop="serviceNo" label="服务单号" min-width="145" />
      <el-table-column label="类型"><template #default="{ row }">{{ row.orderType === 'external' ? '代交接' : serviceNames(row) }}</template></el-table-column>
      <el-table-column label="关联订单" min-width="130"><template #default="{ row }">{{ orderReference(row) }}</template></el-table-column>
      <el-table-column label="车辆" min-width="125"><template #default="{ row }">{{ row.licensePlate }} · {{ row.vehicleName }}</template></el-table-column>
      <el-table-column label="服务项目"><template #default="{ row }">{{ serviceNames(row) }}</template></el-table-column>
      <el-table-column label="预计起止" min-width="176"><template #default="{ row }">{{ displayDate(row.expectedStartAt) }}<br>{{ displayDate(row.expectedEndAt) }}</template></el-table-column>
      <el-table-column label="费用科目与金额" min-width="170"><template #default="{ row }">{{ displayFees(row) }}</template></el-table-column>
      <el-table-column label="状态"><template #default="{ row }">{{ serviceStatus(row) }}</template></el-table-column>
      <el-table-column label="操作" min-width="180"><template #default="{ row }">
        <router-link :to="'/cooperation-services/orders/' + row.id">打开详情</router-link>
        <router-link v-if="rentalCommissionEnabled" :to="{ path: '/finance/rental-settlements/reconciliation', query: { keyword: row.serviceNo } }">结算总表</router-link>
      </template></el-table-column>
    </el-table>
    <el-pagination v-model:current-page="page" :page-size="20" :total="total" layout="prev,pager,next,total" @current-change="load" />
    <el-dialog :model-value="!!detail" title="服务单详情" width="700px" @update:model-value="closeDetail">
      <dl v-if="detail">
        <dt>服务单号</dt><dd>{{ detail.serviceNo }}</dd>
        <dt>关联订单</dt><dd>{{ orderReference(detail) }}</dd>
        <dt>车辆</dt><dd>{{ detail.licensePlate }} · {{ detail.vehicleName }}</dd>
        <dt>门店</dt><dd>{{ options?.stores.find(store => store.id === detail?.storeId)?.name || '—' }}</dd>
        <dt>预计起止</dt><dd>{{ displayDate(detail.expectedStartAt) }} 至 {{ displayDate(detail.expectedEndAt) }}</dd>
        <dt>服务项目与费用快照</dt><dd>{{ serviceNames(detail) }} · {{ displayFees(detail) }}</dd>
        <dt>履约节点</dt><dd>{{ serviceStatus(detail) }}<p>待确认 → 交车 → 回收 → 入库 → 已完成</p></dd>
        <dt>联系人</dt><dd>{{ [detail.contactName, detail.contactPhone].filter(Boolean).join(' · ') || '—' }}</dd>
        <dt>备注</dt><dd>{{ detail.remark || '—' }}</dd>
      </dl>
      <el-alert v-if="confirmationError" :title="confirmationError" type="error" :closable="false" />
      <el-button v-if="detail?.status === 'pending' && detail.ruleSnapshot?.serviceBooking && !editing" @click="openEdit">编辑预计时间和联系资料</el-button>
      <el-form v-if="editing" :disabled="saving" label-position="top">
        <el-form-item label="预计开始"><el-date-picker v-model="editForm.expectedStartAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss+08:00" /></el-form-item>
        <el-form-item label="预计结束"><el-date-picker v-model="editForm.expectedEndAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss+08:00" /></el-form-item>
        <el-form-item label="联系人"><el-input v-model.trim="editForm.contactName" maxlength="60" /></el-form-item>
        <el-form-item label="联系电话"><el-input v-model.trim="editForm.contactPhone" maxlength="11" /></el-form-item>
        <el-form-item label="备注"><el-input v-model="editForm.remark" type="textarea" maxlength="1000" /></el-form-item>
        <el-button type="primary" :loading="saving" @click="saveEdit">保存服务单</el-button>
        <el-button @click="editing = false">取消</el-button>
      </el-form>
      <el-form v-if="detail?.status === 'pending' && !editing" :disabled="confirming" label-position="top">
        <el-form-item label="客户签署手机号"><el-input v-model.trim="confirmation.signerPhone" maxlength="11" /></el-form-item>
        <el-form-item label="现场员工手机号"><el-input v-model.trim="confirmation.assigneePhone" maxlength="11" /></el-form-item>
        <el-form-item label="授权凭据编号"><el-input v-model.trim="confirmation.authorizationRef" /></el-form-item>
        <el-checkbox v-model="confirmation.checkedAuthorization">已核验本单授权资料</el-checkbox>
        <el-button type="primary" :loading="confirming" @click="confirmBooking">确认服务单并指派</el-button>
      </el-form>
      <div v-if="detail && detail.status !== 'pending'">
        <el-button @click="loadRecords">查看现场记录</el-button>
        <el-button v-if="onsiteUrl" tag="a" :href="onsiteUrl" target="_blank" rel="noopener noreferrer">在移动管理端查看现场单</el-button>
        <el-table v-if="records.length" :data="records">
          <el-table-column prop="taskNo" label="任务单号" />
          <el-table-column label="任务"><template #default="{ row }">{{ row.action === 'pickup' ? '交车' : row.action === 'return' ? '回收' : row.action === 'intake' ? '入库' : '停车' }}</template></el-table-column>
          <el-table-column label="验收状态"><template #default="{ row }">{{ acceptanceStates[row.acceptanceStatus] ?? '待办理' }}</template></el-table-column>
        </el-table>
      </div>
      <router-link v-if="detail && rentalCommissionEnabled" :to="{ path: '/finance/rental-settlements/reconciliation', query: { keyword: detail.serviceNo } }">查看结算总表</router-link>
    </el-dialog>
    <el-dialog v-model="creating" title="新建服务单" width="680px" :close-on-click-modal="false">
      <el-alert v-if="formError" :title="formError" type="error" :closable="false" />
      <el-form label-position="top" :disabled="saving">
        <el-form-item label="关联方式">
          <el-radio-group v-model="form.orderType" @change="resetAssociation"><el-radio value="external">代交接</el-radio><el-radio value="platform">平台订单</el-radio></el-radio-group>
        </el-form-item>
        <template v-if="form.orderType === 'platform'">
          <el-form-item label="平台租赁订单号">
            <el-select v-model="form.orderId" filterable remote :remote-method="searchOrders" placeholder="查找平台订单" @change="selectOrder">
              <el-option v-for="order in orders" :key="order.id" :value="order.id" :label="order.orderNo + ' · ' + order.vehicleName" />
            </el-select>
          </el-form-item>
          <el-form-item v-if="chosenOrder" label="关联车辆">{{ chosenOrder.licensePlate }} · {{ chosenOrder.vehicleName }}</el-form-item>
        </template>
        <template v-else>
          <el-form-item label="外部订单号"><el-input v-model.trim="form.externalOrderNo" maxlength="120" /></el-form-item>
        </template>
        <el-form-item label="服务门店">
          <el-select v-model="form.storeId" filterable @change="changeStore">
            <el-option v-for="store in options?.stores" :key="store.id" :value="store.id" :label="store.name" />
          </el-select>
        </el-form-item>
        <template v-if="form.orderType === 'external'">
          <el-form-item label="车辆库">
            <el-select v-model="form.vehicleId" filterable remote clearable :disabled="!form.storeId" :loading="searchingVehicles" :remote-method="searchVehicles" placeholder="搜索本门店已入库的合作方车辆">
              <el-option v-for="vehicle in vehicles" :key="vehicle.id" :value="vehicle.id" :label="vehicle.licensePlate + ' · ' + vehicle.name" />
            </el-select>
          </el-form-item>
          <el-form-item label="联系人"><el-input v-model.trim="form.contactName" maxlength="60" /></el-form-item>
          <el-form-item label="联系电话"><el-input v-model.trim="form.contactPhone" maxlength="11" /></el-form-item>
        </template>
        <el-form-item label="服务项目">
          <el-checkbox-group v-model="form.services"><el-checkbox value="handover">取还</el-checkbox><el-checkbox value="parking">停车</el-checkbox></el-checkbox-group>
        </el-form-item>
        <el-form-item label="预计开始"><el-date-picker v-model="form.expectedStartAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss+08:00" /></el-form-item>
        <el-form-item label="预计结束"><el-date-picker v-model="form.expectedEndAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss+08:00" /></el-form-item>
        <el-form-item label="备注"><el-input v-model="form.remark" type="textarea" maxlength="1000" /></el-form-item>
      </el-form>
      <template #footer><el-button :disabled="saving" @click="creating = false">取消</el-button><el-button type="primary" :loading="saving" @click="save">保存服务单</el-button></template>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { confirmCooperationHandover, confirmCooperationParking, fetchCooperationServiceOptions, getCooperationParkingService, type CooperationAppointmentOrder, type CooperationParkingService, type CooperationServiceOptions } from '@/api/cooperation'
import { request } from '@/api/http'
import { encodeOptionalQuery } from '@/api/params'
import { rentalCommissionEnabled } from '@/config/business-features'
import RentalSettlementNotice from './RentalSettlementNotice.vue'
import { fetchAdminVehicles } from '@/api/vehicles'
import type { AdminVehicleRecord } from '@/api/types/vehicles'

type Service = 'handover' | 'parking'
type Booking = {
  id: string; serviceNo: string; version: number; orderType?: string; order?: { orderNo: string } | null; externalOrderNo?: string;
  vehicleName: string; licensePlate: string; storeId: string; services: string[]; status: string; expectedStartAt: string;
  expectedEndAt: string | null; remark?: string; contactName?: string; contactPhone?: string; ruleSnapshot?: { serviceBooking?: boolean; config?: { handoverPairCents?: number; parkingDayCents?: number } };
  parking?: { amountCents?: number | null } | null; handoverAmountCents?: number | null;
}
const acceptanceStates: Record<string, string> = { draft: '草稿', pending_signature: '待签署', signed: '已签署', completed: '已完成', confirmed: '已确认' }
const states: Record<string, string> = {
  submitted: '待确认', pending: '待确认', confirmed: '待交车', executing: '办理中', in_progress: '办理中',
  handed_over: '租期中', recovered: '待入库', awaiting_storage: '待入库', completed: '已完成', rejected: '已拒绝', withdrawn: '已撤回',
}
const route = useRoute()
const router = useRouter()
const base = '/admin/v1/cooperation/services'
const filters = ref({ keyword: '', orderType: '', service: '', status: '', partnerId: String(route.query.partnerId || '') })
const items = ref<Booking[]>([])
const options = ref<CooperationServiceOptions>()
const orders = ref<CooperationAppointmentOrder[]>([])
const vehicles = ref<AdminVehicleRecord[]>([])
const searchingVehicles = ref(false)
const detail = ref<Booking>()
const onsiteUrl = computed(() => {
  const baseUrl = import.meta.env.VITE_MOBILE_ADMIN_H5_URL?.trim()
  const booking = detail.value
  if (!baseUrl || !booking || !['confirmed', 'in_progress', 'awaiting_storage', 'completed'].includes(booking.status)) return ''
  try {
    const url = new URL(baseUrl)
    if (!['http:', 'https:'].includes(url.protocol)) return ''
    url.hash = '/pages/cooperation/onsite?serviceId=' + encodeURIComponent(booking.id)
    return url.href
  } catch {
    return ''
  }
})
const page = ref(1)
const total = ref(0)
const error = ref('')
const formError = ref('')
const loading = ref(false)
const saving = ref(false)
const creating = ref(false)
const editing = ref(false)
const editForm = ref({ expectedStartAt: '', expectedEndAt: '', contactName: '', contactPhone: '', remark: '' })
const records = ref<CooperationParkingService['tasks']>([])
const confirmationError = ref('')
const confirming = ref(false)
const blankConfirmation = () => ({ signerPhone: '', assigneePhone: '', authorizationRef: '', checkedAuthorization: false })
const confirmation = ref(blankConfirmation())
const emptyForm = () => ({
  orderId: '', orderType: 'external' as 'external' | 'platform', externalOrderNo: '',
  vehicleId: '', storeId: '', services: [] as Service[], expectedStartAt: '', expectedEndAt: '', remark: '',
  contactName: '', contactPhone: '',
})
const form = ref(emptyForm())
const chosenOrder = computed(() => orders.value.find(item => item.id === form.value.orderId))
let requestId = ''
let vehicleSearch = 0

const orderReference = (item: Booking) => item.order?.orderNo || item.externalOrderNo || '—'
const serviceStatus = (item: Booking) => states[item.status] || '待核对'
const serviceNames = (item: Booking) => [
  item.services.some(value => ['handover', 'pickup', 'return'].includes(value)) ? '取还' : '',
  item.services.includes('parking') ? '停车' : '',
].filter(Boolean).join('、') || '—'
const money = (amount: number | null | undefined) => typeof amount === 'number' ? (amount / 100).toFixed(2) + ' 元' : '待核定'
function displayFees(item: Booking) {
  const config = item.ruleSnapshot?.config
  return [
    serviceNames(item).includes('取还') ? '取还 ' + money(item.handoverAmountCents ?? config?.handoverPairCents) : '',
    serviceNames(item).includes('停车') ? '停车 ' + (item.parking?.amountCents != null ? money(item.parking.amountCents) : money(config?.parkingDayCents) + '／天') : '',
  ].filter(Boolean).join('；') || '—'
}
const displayDate = (value?: string | null) => value ? new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }) : '—'

async function load() {
  loading.value = true
  error.value = ''
  try {
    const result = await request<{ items: Booking[]; total: number }>(base + '?' + encodeOptionalQuery({ ...filters.value, page: String(page.value) }))
    items.value = result.items
    total.value = result.total
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '服务单加载失败'
  } finally { loading.value = false }
}
function search() { page.value = 1; void load() }

watch(() => route.params.id, async id => {
  detail.value = undefined
  editing.value = false
  records.value = []
  confirmation.value = blankConfirmation()
  confirmationError.value = ''
  if (typeof id !== 'string' || !id) return
  try {
    const result = await request<Booking>(base + '/' + encodeURIComponent(id))
    if (route.params.id === id) detail.value = result
  } catch (cause) { error.value = cause instanceof Error ? cause.message : '服务单详情加载失败' }
}, { immediate: true })

function timePickerValue(value?: string | null) {
  if (!value) return ''
  return new Date(Date.parse(value) + 8 * 60 * 60 * 1000).toISOString().slice(0, 19) + '+08:00'
}

function openEdit() {
  const booking = detail.value
  if (!booking) return
  editForm.value = {
    expectedStartAt: timePickerValue(booking.expectedStartAt),
    expectedEndAt: timePickerValue(booking.expectedEndAt),
    contactName: booking.contactName || '', contactPhone: booking.contactPhone || '', remark: booking.remark || '',
  }
  confirmationError.value = ''
  editing.value = true
}

async function saveEdit() {
  const booking = detail.value
  if (!booking || saving.value) return
  const input = editForm.value
  if (!input.expectedStartAt || !input.expectedEndAt || Date.parse(input.expectedEndAt) < Date.parse(input.expectedStartAt)) {
    confirmationError.value = '请选择正确的预计起止时间'
    return
  }
  if (input.contactPhone && !/^1[3-9]\d{9}$/.test(input.contactPhone)) {
    confirmationError.value = '请填写有效联系电话'
    return
  }
  saving.value = true
  confirmationError.value = ''
  try {
    const result = await request<Booking>(base + '/' + encodeURIComponent(booking.id), {
      method: 'PATCH', body: JSON.stringify({ ...input, expectedVersion: booking.version }),
    })
    if (booking.id === detail.value?.id) {
      detail.value = result
      editing.value = false
    }
    await load()
  } catch (cause) { confirmationError.value = cause instanceof Error ? cause.message : '服务单保存失败' }
  finally { saving.value = false }
}

async function loadRecords() {
  if (!detail.value) return
  const id = detail.value.id
  confirmationError.value = ''
  try {
    const result = await getCooperationParkingService(id)
    if (id === detail.value?.id) records.value = result.tasks
  } catch (cause) { confirmationError.value = cause instanceof Error ? cause.message : '现场记录加载失败' }
}

async function confirmBooking() {
  const booking = detail.value
  if (!booking || confirming.value) return
  const { signerPhone, assigneePhone, authorizationRef, checkedAuthorization } = confirmation.value
  if (!/^1[3-9]\d{9}$/.test(signerPhone) || !/^1[3-9]\d{9}$/.test(assigneePhone) || !authorizationRef || !checkedAuthorization) {
    confirmationError.value = '请填写有效手机号、授权凭据编号并完成核验'
    return
  }
  confirming.value = true
  confirmationError.value = ''
  try {
    const confirm = serviceNames(booking).includes('取还') ? confirmCooperationHandover : confirmCooperationParking
    await confirm(booking.id, { expectedVersion: booking.version, signerPhone, assigneePhone, authorizationRef, checkedAuthorization: true })
    const result = await request<Booking>(base + '/' + encodeURIComponent(booking.id))
    if (booking.id === detail.value?.id) detail.value = result
    await load()
  } catch (cause) { confirmationError.value = cause instanceof Error ? cause.message : '服务单确认失败' }
  finally { confirming.value = false }
}

function closeDetail(open: boolean) {
  if (!open) void router.replace({ path: '/cooperation-services/orders', query: route.query })
}
async function searchOrders(keyword: string) {
  try {
    const result = await fetchCooperationServiceOptions(keyword)
    orders.value = result.orders ?? []
    if (!options.value) options.value = result
  } catch (cause) { formError.value = cause instanceof Error ? cause.message : '订单选项加载失败' }
}
function resetAssociation() {
  form.value.orderId = ''
  form.value.externalOrderNo = ''
  form.value.contactName = ''
  form.value.contactPhone = ''
  form.value.storeId = ''
  resetVehicleSelection()
}
function resetVehicleSelection() {
  vehicleSearch++
  form.value.vehicleId = ''
  vehicles.value = []
  searchingVehicles.value = false
}
function changeStore() {
  if (form.value.orderType !== 'external') return
  resetVehicleSelection()
  void searchVehicles('')
}
async function searchVehicles(keyword: string) {
  const storeId = form.value.storeId
  if (!storeId || form.value.orderType !== 'external') return
  const currentSearch = ++vehicleSearch
  searchingVehicles.value = true
  try {
    const matches: AdminVehicleRecord[] = []
    for (let page = 1; ; page++) {
      const result = await fetchAdminVehicles({ storeId, keyword, page, pageSize: 50 })
      if (currentSearch !== vehicleSearch) return
      matches.push(...result.vehicles.filter(vehicle => vehicle.intakeAt && vehicle.licensePlate && vehicle.sourceOwnerId
        && ['partner', 'agency'].includes(vehicle.sourceType ?? '') && ['available', 'offline'].includes(vehicle.status ?? '')))
      if (!result.vehicles.length || page * 50 >= result.pagination.total || matches.length >= 50) break
    }
    const selected = vehicles.value.find(vehicle => vehicle.id === form.value.vehicleId)
    vehicles.value = selected && !matches.some(vehicle => vehicle.id === selected.id) ? [selected, ...matches] : matches
  } catch (cause) {
    if (currentSearch === vehicleSearch) formError.value = cause instanceof Error ? cause.message : '车辆选项加载失败'
  } finally {
    if (currentSearch === vehicleSearch) searchingVehicles.value = false
  }
}
function selectOrder() {
  if (!chosenOrder.value) return
  form.value.vehicleId = chosenOrder.value.vehicleId
  form.value.storeId = chosenOrder.value.storeId
}
function openNew() {
  form.value = emptyForm()
  resetVehicleSelection()
  formError.value = ''
  requestId = crypto.randomUUID()
  creating.value = true
}
async function save() {
  const input = form.value
  if (!(input.orderType === 'external' ? input.externalOrderNo : input.orderId) || !input.vehicleId || !input.storeId || !input.services.length || !input.expectedStartAt || !input.expectedEndAt || Date.parse(input.expectedEndAt) < Date.parse(input.expectedStartAt)) {
    formError.value = '请选择关联订单、车辆、门店和服务项目，填写正确的预计起止时间'
    return
  }
  if (input.contactPhone && !/^1[3-9]\d{9}$/.test(input.contactPhone)) {
    formError.value = '请填写有效联系电话'
    return
  }
  saving.value = true
  formError.value = ''
  try {
    const result = await request<Booking>(base, {
      method: 'POST',
      body: JSON.stringify({ ...input, requestId, orderId: input.orderId || undefined, externalOrderNo: input.externalOrderNo || undefined }),
    })
    creating.value = false
    await router.push('/cooperation-services/orders/' + result.id)
    await load()
  } catch (cause) { formError.value = cause instanceof Error ? cause.message : '服务单保存失败' }
  finally { saving.value = false }
}
onMounted(() => { void load(); void searchOrders('') })
</script>

<style scoped>
.workbench { padding: 24px; color: #2d2d2d; background: #fff8f0; }
.toolbar { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 16px; }
.toolbar .el-input { width: 240px; }
.toolbar .el-select { width: 150px; }
a { color: #055e6b; margin-right: 12px; }
dl { display: grid; grid-template-columns: max-content 1fr; gap: 10px; }
dd { margin: 0; }
.el-pagination { margin-top: 16px; }
</style>

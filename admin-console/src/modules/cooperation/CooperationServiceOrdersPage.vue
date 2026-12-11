<template>
  <section class="workbench">
    <RentalSettlementNotice />
    <h1>合作服务单（旧业务）</h1>
    <router-link v-if="showHandoff" to="/value-fees/handoff-services">进入取还车服务 · 服务项目与服务单</router-link>
    <p>查看合作商申请及门店办理进度。现场任务在移动管理端待办办理。</p>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <div class="toolbar">
      <el-input v-model="filters.keyword" clearable placeholder="服务单号、车牌或订单号" @keyup.enter="search" />
      <el-select v-model="filters.service" clearable placeholder="全部服务项目" @change="search">
        <el-option label="取还" value="handover" /><el-option label="停车" value="parking" />
      </el-select>
      <el-select v-model="filters.orderType" clearable placeholder="全部关联方式" @change="search">
        <el-option label="平台订单" value="platform" /><el-option label="合作商订单" value="external" />
      </el-select>
      <el-select v-model="filters.storeId" clearable filterable placeholder="全部执行门店" @change="search">
        <el-option v-for="store in options?.stores" :key="store.id" :value="store.id" :label="store.name" />
      </el-select>
      <el-select v-model="filters.partnerId" clearable filterable placeholder="全部合作商" @change="search">
        <el-option v-for="partner in options?.partners" :key="partner.id" :value="partner.id" :label="partner.name" />
      </el-select>
      <el-select v-model="filters.status" clearable placeholder="全部状态" @change="search">
        <el-option v-for="(label, value) in statusFilters" :key="value" :value="value" :label="label" />
      </el-select>
      <el-button @click="search">查询</el-button>
    </div>
    <el-table :data="items" v-loading="loading">
      <el-table-column prop="serviceNo" label="服务单号" min-width="145" />
      <el-table-column label="类型"><template #default="{ row }">{{ row.ruleSnapshot?.serviceBooking ? '合作商申请' : row.orderType === 'platform' ? '平台订单' : serviceNames(row) }}</template></el-table-column>
      <el-table-column label="关联订单" min-width="130"><template #default="{ row }">{{ orderReference(row) }}</template></el-table-column>
      <el-table-column label="合作商" min-width="125"><template #default="{ row }">{{ partnerName(row) }}</template></el-table-column>
      <el-table-column label="执行门店" min-width="125"><template #default="{ row }">{{ storeName(row) }}</template></el-table-column>
      <el-table-column label="车辆" min-width="125"><template #default="{ row }">{{ vehicleLabel(row) }}</template></el-table-column>
      <el-table-column label="车辆处置" min-width="120"><template #default="{ row }">{{ dispositionLabel(row) }}</template></el-table-column>
      <el-table-column label="服务项目"><template #default="{ row }">{{ serviceNames(row) }}</template></el-table-column>
      <el-table-column label="租赁起止" min-width="176"><template #default="{ row }">{{ displayDate(row.expectedStartAt) }}<br>{{ displayDate(row.expectedEndAt) }}</template></el-table-column>
      <el-table-column label="费用科目与金额" min-width="170"><template #default="{ row }">{{ displayFees(row) }}</template></el-table-column>
      <el-table-column label="状态"><template #default="{ row }">{{ serviceStatus(row) }}</template></el-table-column>
      <el-table-column label="操作" min-width="180"><template #default="{ row }">
        <VehicleIntakePanel v-if="row.status === 'pending_intake'" scene="cooperation_service" :source-id="row.id" :store-id="row.storeId" :license-plate="row.licensePlate" button-label="办理车辆入库"/><router-link :to="'/cooperation-services/orders/' + row.id">打开详情</router-link>
        <router-link v-if="rentalCommissionEnabled" :to="{ path: '/finance/rental-settlements/reconciliation', query: { keyword: row.serviceNo } }">结算总表</router-link>
      </template></el-table-column>
    </el-table>
    <el-pagination v-model:current-page="page" :page-size="20" :total="total" layout="prev,pager,next,total" @current-change="load" />
    <el-dialog :model-value="!!detail" title="服务单详情" width="700px" @update:model-value="closeDetail">
      <dl v-if="detail">
        <dt>服务单号</dt><dd>{{ detail.serviceNo }}</dd>
        <dt>关联订单</dt><dd>{{ orderReference(detail) }}</dd>
        <dt>执行车辆</dt><dd>{{ vehicleLabel(detail) }}</dd>
        <template v-if="detail.ruleSnapshot?.serviceBooking">
          <dt>车辆情况</dt><dd>{{ dispositionLabel(detail) }}</dd>
        </template>
        <dt>合作商</dt><dd>{{ partnerName(detail) }}</dd>
        <dt>执行门店</dt><dd>{{ storeName(detail) }}</dd>
        <dt>租赁起止</dt><dd>{{ displayDate(detail.expectedStartAt) }} 至 {{ displayDate(detail.expectedEndAt) }}</dd>
        <dt>服务项目与费用快照</dt><dd>{{ serviceNames(detail) }} · {{ displayFees(detail) }}</dd>
        <dt>办理状态</dt><dd>{{ serviceStatus(detail) }}</dd>
        <dt>租客姓名</dt><dd>{{ detail.contactName || '—' }}</dd>
        <dt>租客电话</dt><dd>{{ detail.contactPhone || '—' }}</dd>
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
        <el-table v-if="records.length" :data="records">
          <el-table-column prop="taskNo" label="任务单号" />
          <el-table-column label="任务"><template #default="{ row }">{{ row.action === 'pickup' ? '交车' : row.action === 'return' ? '回收' : row.action === 'intake' ? '入库' : '停车' }}</template></el-table-column>
          <el-table-column label="验收状态"><template #default="{ row }">{{ acceptanceStates[row.acceptanceStatus] ?? '待办理' }}</template></el-table-column>
        </el-table>
      </div>
      <router-link v-if="detail && rentalCommissionEnabled" :to="{ path: '/finance/rental-settlements/reconciliation', query: { keyword: detail.serviceNo } }">查看结算总表</router-link>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import VehicleIntakePanel from '@/modules/fulfillment/VehicleIntakePanel.vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { confirmCooperationHandover, confirmCooperationParking, fetchCooperationServiceOptions, getCooperationParkingService, type CooperationParkingService, type CooperationServiceOptions } from '@/api/cooperation'
import { request } from '@/api/http'
import { encodeOptionalQuery } from '@/api/params'
import { useAuthStore } from '@/stores/auth'
import { handoffServicesEnabled, rentalCommissionEnabled } from '@/config/business-features'
import RentalSettlementNotice from './RentalSettlementNotice.vue'
import { displayDate, displayFees, dispositionLabel, serviceNames, serviceStatus, statusFilters, vehicleLabel, type BookingDisplay } from './partner-service-display'

const auth = useAuthStore()
const showHandoff = computed(() => handoffServicesEnabled && ['handoff.orders.view','handoff.catalog.manage','handoff.finance.view','handoff.orders.create','handoff.discounts.manage'].some(code=>auth.hasPermission(code)))

type Booking = BookingDisplay & {
  id: string; serviceNo: string; version: number; orderType?: string; order?: { orderNo: string } | null; externalOrderNo?: string;
  storeId: string; storeName?: string; partnerId?: string; partnerSnapshot?: { name?: string }; remark?: string; ruleSnapshot?: BookingDisplay['ruleSnapshot'] & { serviceBooking?: boolean };
}
const acceptanceStates: Record<string, string> = { draft: '草稿', pending_signature: '待签署', signed: '已签署', completed: '已完成', confirmed: '已确认' }
const route = useRoute()
const router = useRouter()
const base = '/admin/v1/cooperation/services'
const filters = ref({ keyword: '', orderType: '', service: '', status: '', storeId: '', partnerId: String(route.query.partnerId || '') })
const items = ref<Booking[]>([])
const options = ref<CooperationServiceOptions>()
const detail = ref<Booking>()
const page = ref(1)
const total = ref(0)
const error = ref('')
const loading = ref(false)
const saving = ref(false)
const editing = ref(false)
const editForm = ref({ expectedStartAt: '', expectedEndAt: '', contactName: '', contactPhone: '', remark: '' })
const records = ref<CooperationParkingService['tasks']>([])
const confirmationError = ref('')
const confirming = ref(false)
const blankConfirmation = () => ({ signerPhone: '', assigneePhone: '', authorizationRef: '', checkedAuthorization: false })
const confirmation = ref(blankConfirmation())
const storeName = (item: Booking) => item.storeName ?? options.value?.stores.find(store => store.id === item.storeId)?.name ?? '—'
const partnerName = (item: Booking) => item.partnerSnapshot?.name ?? options.value?.partners.find(partner => partner.id === item.partnerId)?.name ?? '—'
const orderReference = (item: Booking) => item.order?.orderNo || item.externalOrderNo || '—'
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
    confirmationError.value = '请选择正确的租赁起止时间'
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
onMounted(async () => {
  void load()
  try {
    options.value = await fetchCooperationServiceOptions()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '门店和合作商选项加载失败'
  }
})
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

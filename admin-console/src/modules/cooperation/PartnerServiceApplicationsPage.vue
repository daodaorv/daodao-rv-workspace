<template>
  <main class="applications">
    <header v-if="!props.embeddedToken">
      <h1>合作商服务申请</h1>
      <el-button v-if="token" @click="signOut">退出合作商账号</el-button>
      <router-link v-else :to="{ name: 'login' }">员工登录</router-link>
    </header>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-alert v-if="success" :title="success" type="success" :closable="false" />
    <el-form v-if="!token && !props.embeddedToken" class="login-form" label-position="top" @submit.prevent="signIn">
      <el-form-item label="手机号">
        <el-input v-model.trim="login.phone" autocomplete="username" maxlength="11" />
      </el-form-item>
      <el-form-item label="密码">
        <el-input v-model="login.password" type="password" autocomplete="current-password" show-password />
      </el-form-item>
      <el-button native-type="submit" type="primary" :loading="busy">合作商登录</el-button>
    </el-form>
    <template v-else-if="token">
      <div class="toolbar">
        <el-input v-model.trim="filters.keyword" placeholder="申请单号、合作商订单号或车牌" clearable @keyup.enter="search" />
        <el-select v-model="filters.storeId" placeholder="全部执行门店" clearable @change="search">
          <el-option v-for="store in stores" :key="store.id" :label="store.name" :value="store.id" />
        </el-select>
        <el-select v-model="filters.service" placeholder="全部服务项目" clearable @change="search">
          <el-option label="取还" value="handover" />
          <el-option label="停车" value="parking" />
        </el-select>
        <el-select v-model="filters.status" placeholder="全部状态" clearable @change="search">
          <el-option v-for="(label, value) in statusFilters" :key="value" :label="label" :value="value" />
        </el-select>
        <el-button @click="search">查询</el-button>
        <el-button v-if="!handoffServicesEnabled" type="primary" @click="openNew">发起申请</el-button>
      </div>
      <el-table v-loading="busy" :data="items">
        <el-table-column prop="serviceNo" label="申请单号" min-width="160" />
        <el-table-column prop="externalOrderNo" label="合作商订单号" min-width="132" />
        <el-table-column label="执行门店" min-width="128"><template #default="{ row }">{{ storeName(row) }}</template></el-table-column>
        <el-table-column prop="licensePlate" label="执行车辆牌照" min-width="120" />
        <el-table-column label="车辆情况" min-width="150"><template #default="{ row }">{{ dispositionLabel(row) }}</template></el-table-column>
        <el-table-column label="租赁起止" min-width="160"><template #default="{ row }">{{ displayDate(row.expectedStartAt) }}<br>{{ displayDate(row.expectedEndAt) }}</template></el-table-column>
        <el-table-column label="服务项目" min-width="95"><template #default="{ row }">{{ serviceNames(row) }}</template></el-table-column>
        <el-table-column label="状态" min-width="128"><template #default="{ row }">{{ serviceStatus(row) }}</template></el-table-column>
        <el-table-column label="操作" width="90"><template #default="{ row }"><el-button link type="primary" @click="openDetail(row.id)">详情</el-button></template></el-table-column>
      </el-table>
      <el-pagination v-model:current-page="page" :page-size="20" :total="total" layout="prev,pager,next,total" @current-change="load" />
    </template>

    <el-dialog :model-value="!!detail" title="申请详情" width="min(640px, 94vw)" @update:model-value="detail = undefined">
      <dl v-if="detail">
        <dt>申请单号</dt><dd>{{ detail.serviceNo }}</dd>
        <dt>合作商订单号</dt><dd>{{ detail.externalOrderNo }}</dd>
        <dt>执行门店</dt><dd>{{ storeName(detail) }}</dd>
        <dt>执行车辆</dt><dd>{{ vehicleLabel(detail) }}</dd>
        <dt>车辆情况</dt><dd>{{ dispositionLabel(detail) }}</dd>
        <dt>租赁起止</dt><dd>{{ displayDate(detail.expectedStartAt) }} 至 {{ displayDate(detail.expectedEndAt) }}</dd>
        <dt>租客姓名</dt><dd>{{ detail.contactName }}</dd>
        <dt>租客电话</dt><dd>{{ detail.contactPhone }}</dd>
        <dt>服务项目</dt><dd>{{ serviceNames(detail) }}</dd>
        <dt>费用</dt><dd>{{ displayFees(detail) }}</dd>
        <dt>办理状态</dt><dd>{{ serviceStatus(detail) }}</dd>
      </dl>
    </el-dialog>

    <el-dialog v-model="creating" title="发起合作商服务申请" width="min(640px, 94vw)" :close-on-click-modal="false">
      <el-alert v-if="formError" :title="formError" type="error" :closable="false" />
      <el-form label-position="top" :disabled="submitting" @submit.prevent="submit">
        <el-form-item label="合作商订单号" required><el-input v-model.trim="form.externalOrderNo" maxlength="120" /></el-form-item>
        <el-form-item label="执行门店" required>
          <el-select v-model="form.storeId" filterable @change="reloadVehicles">
            <el-option v-for="store in stores" :key="store.id" :label="store.name" :value="store.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="车辆情况" required>
          <el-radio-group v-model="form.vehicleCase" @change="reloadVehicles">
            <el-radio value="in_library">库内车</el-radio>
            <el-radio value="outside_library">库外车</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item v-if="form.vehicleCase === 'in_library'" label="库内车辆" required>
          <el-select v-model="form.vehicleId" filterable remote :disabled="!form.storeId" :loading="vehicleBusy" :remote-method="searchVehicles" placeholder="搜索执行门店车辆">
            <el-option v-for="vehicle in vehicles" :key="vehicle.id" :label="vehicle.licensePlate + ' · ' + vehicle.name" :value="vehicle.id" />
          </el-select>
        </el-form-item>
        <template v-else>
          <el-form-item label="执行车辆牌照" required><el-input v-model.trim="form.licensePlate" maxlength="30" /></el-form-item>
          <el-form-item label="服务完成后处置" required>
            <el-radio-group v-model="form.disposition">
              <el-radio value="return_to_partner">返回合作商</el-radio>
              <el-radio value="intake_to_store">直接入库</el-radio>
            </el-radio-group>
          </el-form-item>
        </template>
        <el-form-item label="租赁开始日期" required><el-date-picker v-model="form.startDate" type="date" value-format="YYYY-MM-DD" /></el-form-item>
        <el-form-item label="租赁结束日期" required><el-date-picker v-model="form.endDate" type="date" value-format="YYYY-MM-DD" /></el-form-item>
        <el-form-item label="租客姓名" required><el-input v-model.trim="form.contactName" maxlength="60" /></el-form-item>
        <el-form-item label="租客电话" required><el-input v-model.trim="form.contactPhone" maxlength="11" /></el-form-item>
        <el-form-item label="服务项目" required>
          <el-checkbox-group v-model="form.services">
            <el-checkbox value="handover">取还</el-checkbox>
            <el-checkbox value="parking">停车</el-checkbox>
          </el-checkbox-group>
        </el-form-item>
        <el-button :disabled="submitting" @click="creating = false">取消</el-button>
        <el-button native-type="submit" type="primary" :loading="submitting">提交申请</el-button>
      </el-form>
    </el-dialog>
  </main>
</template>

<script setup lang="ts">
import { handoffServicesEnabled } from '@/config/business-features'
import { onMounted, reactive, ref } from 'vue'
import {
  getPartnerApplication, getPartnerApplicationOptions, listPartnerApplications, loginPartner, partnerApplicationInput, PartnerSessionExpired, submitPartnerApplication,
  type PartnerApplication, type PartnerApplicationForm, type PartnerApplicationOptions, type PartnerApplicationPage,
} from '@/api/partner-service-applications'
import { displayDate, displayFees, dispositionLabel, serviceNames, serviceStatus, statusFilters, vehicleLabel } from './partner-service-display'

const sessionKey = 'daodao-partner-service-session'
const props = defineProps<{embeddedToken?:string}>()
const emit = defineEmits<{ expired: [] }>()
const token = ref(props.embeddedToken ?? sessionStorage.getItem(sessionKey) ?? '')
const login = reactive({ phone: '', password: '' })
const items = ref<PartnerApplication[]>([])
const stores = ref<PartnerApplicationOptions['stores']>([])
const vehicles = ref<PartnerApplicationOptions['vehicles']>([])
const page = ref(1)
const total = ref(0)
const filters = reactive({ keyword: '', storeId: '', service: '', status: '' })
const detail = ref<PartnerApplication>()
const busy = ref(false)
const vehicleBusy = ref(false)
const creating = ref(false)
const submitting = ref(false)
const error = ref('')
const success = ref('')
const formError = ref('')
let listRequest = 0
let vehicleRequest = 0
let detailRequest = 0
let requestId = ''

function emptyForm(): PartnerApplicationForm {
  return { storeId: '', externalOrderNo: '', vehicleCase: 'in_library', vehicleId: '', licensePlate: '',
    disposition: '', services: [], startDate: '', endDate: '', contactName: '', contactPhone: '' }
}
const form = ref(emptyForm())

function signOut() {
  if (!props.embeddedToken) sessionStorage.removeItem(sessionKey)
  token.value = ''
  detail.value = undefined
  creating.value = false
  items.value = []
  stores.value = []
  vehicles.value = []
  error.value = ''
  success.value = ''
  listRequest++
  vehicleRequest++
  detailRequest++
  busy.value = false
}

function report(cause: unknown, fallback: string) {
  if (cause instanceof PartnerSessionExpired) {
    signOut()
    if (props.embeddedToken) emit('expired')
  }
  return cause instanceof Error ? cause.message : fallback
}

function applyPage(result: PartnerApplicationPage) {
  items.value = result.items
  total.value = result.total
}

async function signIn() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const session = await loginPartner(login.phone, login.password)
    sessionStorage.setItem(sessionKey, session.token)
    token.value = session.token
    page.value = 1
    Object.assign(filters, { keyword: '', storeId: '', service: '', status: '' })
    stores.value = session.options.stores
    applyPage(session.page)
  } catch (cause) {
    error.value = report(cause, '登录失败')
  } finally {
    login.password = ''
    busy.value = false
  }
}

async function load() {
  if (!token.value) return false
  const request = ++listRequest
  busy.value = true
  error.value = ''
  try {
    const result = await listPartnerApplications(token.value, { ...filters, page: String(page.value) })
    if (request !== listRequest) return false
    applyPage(result)
    return true
  } catch (cause) {
    if (request === listRequest) {
      items.value = []
      total.value = 0
      error.value = report(cause, '服务申请加载失败')
    }
    return false
  } finally {
    if (request === listRequest) busy.value = false
  }
}

function search() {
  page.value = 1
  void load()
}

async function openDetail(id: string) {
  const request = ++detailRequest
  try {
    const result = await getPartnerApplication(token.value, id)
    if (request === detailRequest) detail.value = result
  } catch (cause) {
    if (request === detailRequest) error.value = report(cause, '申请详情加载失败')
  }
}

function openNew() {
  form.value = emptyForm()
  formError.value = ''
  success.value = ''
  reloadVehicles()
  requestId = crypto.randomUUID()
  creating.value = true
}

function reloadVehicles() {
  vehicleRequest++
  form.value.vehicleId = ''
  vehicles.value = []
  vehicleBusy.value = false
  void searchVehicles('')
}

async function searchVehicles(vehicleKeyword: string) {
  if (!form.value.storeId || form.value.vehicleCase !== 'in_library') return
  const request = ++vehicleRequest
  vehicleBusy.value = true
  try {
    const result = await getPartnerApplicationOptions(token.value, { storeId: form.value.storeId, keyword: vehicleKeyword })
    if (request !== vehicleRequest) return
    const selected = vehicles.value.find(vehicle => vehicle.id === form.value.vehicleId)
    vehicles.value = selected && !result.vehicles.some(vehicle => vehicle.id === selected.id)
      ? [selected, ...result.vehicles] : result.vehicles
  } catch (cause) {
    if (request === vehicleRequest) {
      const message = report(cause, '车辆加载失败')
      if (token.value) formError.value = message
      else error.value = message
    }
  } finally {
    if (request === vehicleRequest) vehicleBusy.value = false
  }
}

async function submit() {
  if (submitting.value) return
  const sessionToken = token.value
  submitting.value = true
  formError.value = ''
  try {
    const result = await submitPartnerApplication(sessionToken, partnerApplicationInput(form.value, requestId))
    if (sessionToken !== token.value) return
    creating.value = false
    success.value = '已提交申请 ' + result.serviceNo
    search()
  } catch (cause) {
    if (sessionToken !== token.value) return
    const message = report(cause, '申请提交失败')
    if (token.value) formError.value = message
    else error.value = message
  } finally {
    submitting.value = false
  }
}

const storeName = (item: PartnerApplication) => item.storeName ?? stores.value.find(store => store.id === item.storeId)?.name ?? '—'
onMounted(async () => {
  const sessionToken = token.value
  if (!sessionToken) return
  try {
    const result = await getPartnerApplicationOptions(sessionToken)
    if (sessionToken !== token.value) return
    stores.value = result.stores
    void load()
  } catch (cause) {
    if (sessionToken === token.value) error.value = report(cause, '申请选项加载失败')
  }
})
</script>

<style scoped>
.applications { max-width: 1440px; margin: 0 auto; padding: 24px; }
header, .toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-bottom: 16px; }
header { justify-content: space-between; }
.toolbar .el-input { width: 250px; }
.toolbar .el-select { width: 165px; }
.login-form { max-width: 400px; margin-top: 16px; }
.el-pagination { margin-top: 16px; }
dl { display: grid; grid-template-columns: max-content 1fr; gap: 10px; }
dd { margin: 0; }
</style>

<template>
  <view class="screen direction-b-screen">
    <view class="title">合作商服务申请</view>
    <view v-if="!enabled">合作商服务申请暂未开放</view>
    <template v-else>
      <view v-if="error" class="error">{{ error }}</view>
      <view v-if="!token" class="card">
        <view class="section-title">合作商登录</view>
        <input v-model.trim="phone" type="number" maxlength="11" placeholder="请输入手机号" />
        <input v-model="password" password placeholder="请输入密码" confirm-type="done" @confirm="signIn" />
        <button :disabled="busy" @tap="signIn">登录</button>
      </view>
      <template v-else>
        <view class="toolbar">
          <button v-if="!handoffEnabled" size="mini" :disabled="busy" @tap="toggleForm">{{ showForm ? '查看我的申请' : '发起申请' }}</button>
          <button size="mini" :disabled="busy" @tap="signOut">退出合作商登录</button>
        </view>
        <form v-if="showForm" class="card" @submit="submit">
          <view>合作商订单号</view>
          <input v-model.trim="form.externalOrderNo" maxlength="120" placeholder="请输入合作商订单号" :disabled="busy" />
          <picker :range="stores" range-key="name" :disabled="busy" @change="selectStore">
            <view>执行门店：{{ stores.find(store => store.id === form.storeId)?.name || '请选择' }}</view>
          </picker>
          <radio-group @change="selectVehicleCase">
            <label><radio value="in_store" :checked="vehicleCase === 'in_store'" :disabled="busy" />库内车</label>
            <label><radio value="outside_store" :checked="vehicleCase === 'outside_store'" :disabled="busy" />库外车</label>
          </radio-group>
          <template v-if="vehicleCase === 'in_store'">
            <input v-model.trim="vehicleKeyword" maxlength="120" placeholder="输入车牌或车辆名称" :disabled="busy" @confirm="loadVehicles" />
            <button size="mini" :disabled="busy || !form.storeId" @tap="loadVehicles">查询库内车辆</button>
            <picker :range="vehicles" range-key="label" :disabled="busy" @change="form.vehicleId = vehicles[Number($event.detail.value)]?.id || ''">
              <view>库内车辆：{{ vehicles.find(vehicle => vehicle.id === form.vehicleId)?.label || '请选择' }}</view>
            </picker>
          </template>
          <template v-else>
            <view>执行车辆牌照</view>
            <input v-model.trim="form.licensePlate" maxlength="30" placeholder="请输入执行车辆牌照" :disabled="busy" />
            <view>服务完成后的车辆处置</view>
            <radio-group @change="form.disposition = $event.detail.value">
              <label><radio value="return_to_partner" :checked="form.disposition === 'return_to_partner'" :disabled="busy" />返回合作商</label>
              <label><radio value="intake_to_store" :checked="form.disposition === 'intake_to_store'" :disabled="busy" />直接入库</label>
            </radio-group>
          </template>
          <picker mode="date" :disabled="busy" @change="form.startDate = $event.detail.value">
            <view>租赁开始日期：{{ form.startDate || '请选择' }}</view>
          </picker>
          <picker mode="date" :start="form.startDate || undefined" :disabled="busy" @change="form.endDate = $event.detail.value">
            <view>租赁结束日期：{{ form.endDate || '请选择' }}</view>
          </picker>
          <view>租客姓名</view>
          <input v-model.trim="form.contactName" maxlength="60" placeholder="请输入租客姓名" :disabled="busy" />
          <view>租客电话</view>
          <input v-model.trim="form.contactPhone" type="number" maxlength="11" placeholder="请输入租客电话" :disabled="busy" />
          <view>服务项目</view>
          <checkbox-group @change="form.services = $event.detail.value">
            <label><checkbox value="handover" :checked="form.services.includes('handover')" :disabled="busy" />取还</label>
            <label><checkbox value="parking" :checked="form.services.includes('parking')" :disabled="busy" />停车</label>
          </checkbox-group>
          <button form-type="submit" :disabled="busy">提交申请</button>
        </form>
        <view v-else-if="selected" class="card">
          <view class="section-title">{{ selected.serviceNo }} · {{ labels[selected.status] || '待核对' }}</view>
          <view>合作商订单号：{{ selected.externalOrderNo }}</view>
          <view>执行门店：{{ selected.storeName }}</view>
          <view>租赁日期：{{ date(selected.expectedStartAt) }} 至 {{ date(selected.expectedEndAt) }}</view>
          <view>车辆牌照：{{ selected.licensePlate }} · {{ vehicleLabel(selected) }}</view>
          <view>租客姓名：{{ selected.contactName }}</view>
          <view>租客电话：{{ selected.contactPhone }}</view>
          <view>服务项目：{{ serviceNames(selected) }}</view>
          <button size="mini" :disabled="busy" @tap="selected = null">返回申请列表</button>
        </view>
        <template v-else>
          <view v-if="submittedNo">申请已提交 · {{ submittedNo }}</view>
          <view class="card">
            <input v-model.trim="filters.keyword" maxlength="120" placeholder="搜索申请编号、订单号或车牌" :disabled="busy" @confirm="loadApplications(1)" />
            <picker :range="filterStores" range-key="name" :disabled="busy" @change="filters.storeId = filterStores[Number($event.detail.value)].id">
              <view>执行门店：{{ filterStores.find(store => store.id === filters.storeId)?.name }}</view>
            </picker>
            <picker :range="serviceOptions" range-key="label" :disabled="busy" @change="filters.service = serviceOptions[Number($event.detail.value)].code">
              <view>服务项目：{{ serviceOptions.find(option => option.code === filters.service)?.label }}</view>
            </picker>
            <picker :range="statusOptions" range-key="label" :disabled="busy" @change="filters.status = statusOptions[Number($event.detail.value)].code">
              <view>申请状态：{{ statusOptions.find(option => option.code === filters.status)?.label }}</view>
            </picker>
            <button size="mini" :disabled="busy" @tap="loadApplications(1)">查询申请</button>
          </view>
          <view v-if="!items.length && !error">暂无申请</view>
          <view v-for="item in items" :key="item.id" class="card">
            <view>{{ item.serviceNo }} · {{ item.externalOrderNo }} · {{ labels[item.status] || '待核对' }}</view>
            <view>{{ item.storeName || stores.find(store => store.id === item.storeId)?.name }} · {{ item.licensePlate }}</view>
            <view>{{ date(item.expectedStartAt) }} 至 {{ date(item.expectedEndAt) }}</view>
            <view>{{ serviceNames(item) }} · {{ vehicleLabel(item) }}</view>
            <button size="mini" :disabled="busy" @tap="openApplication(item.id)">查看详情</button>
          </view>
          <button v-if="hasMore" :disabled="busy" @tap="loadApplications(page + 1)">加载更多</button>
        </template>
      </template>
    </template>
  </view>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { onUnload } from '@dcloudio/uni-app'
import { loginCooperationPartner, requestCooperationApplication, requestCooperationApplicationOptions, requestCooperationApplications } from '../../utils/api.js'
import { newOperationRequestId } from '../../utils/operation-request-id.mjs'

const enabled = import.meta.env.VITE_COOPERATION_MANAGEMENT_ENABLED === 'true' && import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED === 'true'
const token = ref('')
const phone = ref('')
const password = ref('')
const busy = ref(false)
const error = ref('')
const stores = ref([])
const vehicles = ref([])
const items = ref([])
const selected = ref(null)
const vehicleKeyword = ref('')
const vehicleCase = ref('in_store')
const showForm = ref(false)
const handoffEnabled = import.meta.env.VITE_HANDOFF_SERVICES_ENABLED === 'true'
const submittedNo = ref('')
const page = ref(1)
const hasMore = ref(false)
const labels = { pending: '待执行', confirmed: '待执行', in_progress: '执行中', pending_intake: '待入库', pending_partner_handover: '待交接给合作商', completed: '已完成', rejected: '已驳回', withdrawn: '已撤回' }
const statusOptions = [{ code: '', label: '全部' }, ...['pending', 'in_progress', 'pending_partner_handover', 'completed', 'rejected', 'withdrawn'].map(code => ({ code, label: labels[code] }))]
const serviceOptions = [{ code: '', label: '全部' }, { code: 'handover', label: '取还' }, { code: 'parking', label: '停车' }]
const filterStores = computed(() => [{ id: '', name: '全部' }, ...stores.value])
const emptyFilters = () => ({ keyword: '', storeId: '', service: '', status: '' })
const filters = reactive(emptyFilters())
let activeFilters = {}
const emptyForm = () => ({ externalOrderNo: '', storeId: '', vehicleId: '', licensePlate: '', disposition: '', startDate: '', endDate: '', contactName: '', contactPhone: '', services: [] })
const form = reactive(emptyForm())
let previousPayload = ''
let requestId = ''
let unloaded = false

function toggleForm() {
  selected.value = null
  showForm.value = !showForm.value
}

function serviceNames(item) {
  return item.services.map(project => project === 'parking' ? '停车' : '取还').join('、')
}

function vehicleLabel(item) {
  if (item.disposition === 'return_to_partner') return '库外车 · 返回合作商'
  if (item.disposition === 'intake_to_store') return '库外车 · 直接入库'
  return item.vehicleCase === 'in_library' ? '库内车' : ''
}

function date(value) {
  return value ? new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 10) : '待核对'
}

function applyList(data, nextPage) {
  items.value = nextPage === 1 ? data.items : [...items.value, ...data.items]
  page.value = data.page
  hasMore.value = data.page * data.pageSize < data.total
}

async function signIn() {
  if (!enabled || busy.value) return
  if (!/^1[3-9]\d{9}$/.test(phone.value) || !password.value) {
    error.value = '请输入有效手机号和密码'
    return
  }
  busy.value = true
  error.value = ''
  try {
    const session = await loginCooperationPartner(phone.value, password.value)
    if (unloaded) return
    stores.value = session.options.stores
    token.value = session.token
  } catch (cause) {
    error.value = cause.message
  } finally {
    password.value = ''
    busy.value = false
  }
  if (!unloaded && token.value) await loadApplications(1)
}

function signOut() {
  token.value = ''
  items.value = []
  selected.value = null
  stores.value = []
  vehicles.value = []
  submittedNo.value = ''
  previousPayload = ''
  requestId = ''
  showForm.value = false
  vehicleCase.value = 'in_store'
  vehicleKeyword.value = ''
  error.value = ''
  Object.assign(form, emptyForm())
  Object.assign(filters, emptyFilters())
  activeFilters = {}
}

function handleError(cause) {
  if ([401, 403].includes(cause.statusCode)) signOut()
  error.value = cause.statusCode === 401 ? '登录已失效，请重新登录' : cause.message
}

async function loadApplications(nextPage) {
  if (!token.value || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const query = nextPage === 1 ? Object.fromEntries(Object.entries(filters).filter(([, value]) => value)) : activeFilters
    const data = await requestCooperationApplications(token.value, { data: { ...query, page: nextPage } })
    if (!unloaded) {
      activeFilters = query
      applyList(data, nextPage)
    }
  } catch (cause) {
    handleError(cause)
  } finally {
    busy.value = false
  }
}

async function openApplication(id) {
  if (!token.value || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const item = await requestCooperationApplication(token.value, id)
    if (!unloaded) selected.value = item
  } catch (cause) {
    handleError(cause)
  } finally {
    busy.value = false
  }
}

async function selectStore(event) {
  form.storeId = stores.value[Number(event.detail.value)]?.id || ''
  form.vehicleId = ''
  vehicleKeyword.value = ''
  vehicles.value = []
  if (vehicleCase.value === 'in_store') await loadVehicles()
}

async function selectVehicleCase(event) {
  vehicleCase.value = event.detail.value
  form.vehicleId = ''
  form.licensePlate = ''
  form.disposition = ''
  vehicles.value = []
  if (vehicleCase.value === 'in_store') await loadVehicles()
}

async function loadVehicles() {
  if (!token.value || busy.value || !form.storeId || vehicleCase.value !== 'in_store') return
  busy.value = true
  error.value = ''
  vehicles.value = []
  form.vehicleId = ''
  try {
    const data = await requestCooperationApplicationOptions(token.value, { storeId: form.storeId, keyword: vehicleKeyword.value })
    if (!unloaded) {
      vehicles.value = data.vehicles.map(vehicle => ({ ...vehicle, label: vehicle.licensePlate + ' · ' + vehicle.name }))
      if (!vehicles.value.length) error.value = '未找到符合条件的库内车辆'
    }
  } catch (cause) {
    handleError(cause)
  } finally {
    busy.value = false
  }
}

async function submit() {
  if (!token.value || busy.value) return
  if (!form.externalOrderNo || !form.storeId || !form.startDate || !form.endDate || form.endDate < form.startDate ||
      !form.contactName || !/^1[3-9]\d{9}$/.test(form.contactPhone) || !form.services.length) {
    error.value = '请核对订单号、门店、租赁日期、租客资料和服务项目'
    return
  }
  if (vehicleCase.value === 'in_store' ? !form.vehicleId : !form.licensePlate || !form.disposition) {
    error.value = vehicleCase.value === 'in_store' ? '请选择库内车辆' : '请填写执行车辆牌照并选择处置方式'
    return
  }
  const data = {
    externalOrderNo: form.externalOrderNo, storeId: form.storeId, contactName: form.contactName,
    contactPhone: form.contactPhone, services: [...form.services], expectedStartAt: form.startDate + 'T00:00:00+08:00',
    expectedEndAt: form.endDate + 'T00:00:00+08:00',
    ...(vehicleCase.value === 'in_store' ? { vehicleId: form.vehicleId } : { licensePlate: form.licensePlate, disposition: form.disposition })
  }
  const serialized = JSON.stringify(data)
  if (serialized !== previousPayload) {
    previousPayload = serialized
    requestId = newOperationRequestId()
  }
  busy.value = true
  error.value = ''
  try {
    const result = await requestCooperationApplications(token.value, { method: 'POST', data: { ...data, requestId } })
    if (unloaded) return
    submittedNo.value = result.serviceNo
    showForm.value = false
    previousPayload = ''
    Object.assign(form, emptyForm())
    vehicleCase.value = 'in_store'
    vehicleKeyword.value = ''
    vehicles.value = []
  } catch (cause) {
    handleError(cause)
  } finally {
    busy.value = false
  }
  if (!unloaded && !showForm.value) await loadApplications(1)
}

onUnload(() => { unloaded = true; signOut() })
</script>

<style scoped>
input, picker, radio-group, checkbox-group { display: block; padding: 18rpx 0; }
input { border-bottom: 1px solid var(--dd-line); }
radio-group label, checkbox-group label { margin-right: 24rpx; }
.toolbar { display: flex; gap: 12rpx; margin-bottom: 16rpx; }
.error { margin-bottom: 16rpx; }
</style>

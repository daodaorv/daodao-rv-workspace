<template>
  <view class="screen direction-b-screen"
    ><view v-if="error" class="error">{{ error }}</view
    ><view v-if="!enabled" class="card">车辆入场验收暂未开放</view
    ><template v-else><view class="card"
      ><picker
        :disabled="!!origin.scene"
        :range="scenes"
        range-key="name"
        @change="form.scene = scenes[$event.detail.value].key"
        ><view>来源 {{ nameOf(form.scene) }}</view></picker
      ><picker
        :disabled="!!origin.storeId"
        :range="stores"
        range-key="name"
        @change="form.storeId = stores[$event.detail.value].id"
        ><view>接收门店 {{ stores.find((s) => s.id === form.storeId)?.name || '请选择' }}</view></picker
      ><input
        v-model.trim="form.sourceId"
        :disabled="!!origin.sourceId"
        placeholder="来源单号／交货凭证号"
      /><input
        v-model.trim="form.vehicleId"
        :disabled="!!origin.vehicleId"
        placeholder="已有车辆档案编号（库外车留空）"
      /><input
        v-model.trim="keyword"
        placeholder="按品牌型号搜索"
        confirm-type="search"
        @confirm="search"
      /><button @tap="search">搜索车型</button
      ><picker
        :range="models"
        range-key="name"
        @change="form.brandModelProfileId = models[$event.detail.value].id"
        ><view
          >品牌车型 {{ models.find((m) => m.id === form.brandModelProfileId)?.name || '请选择' }}</view
        ></picker
      ><input v-model.trim="form.vin" maxlength="17" placeholder="车辆识别号（样车必填）" /><input
        v-model.trim="form.licensePlate"
        placeholder="车牌"
      /><view v-if="['partner_supply', 'showroom', 'cooperation_service'].includes(form.scene)"
        ><input v-model.trim="form.partnerId" placeholder="供车方档案编号" /><input
          v-model.trim="form.signerAccountId"
          placeholder="授权交车人账号编号" /></view
      ><input
        v-for="f in details"
        :key="f.key"
        v-model.trim="form.details[f.key]"
        :placeholder="f.name"
      /><button :disabled="busy" class="action action-primary" @tap="create()">建立或继续验收单</button></view
    ><view v-if="openedTask" class="card"><view class="section-title">本次入场验收</view>
      <VehicleAcceptanceDraft :key="openedTask" :taskId="openedTask" :autoOpen="true" :directionBHandoff="true" />
    </view><view class="card"
      ><view>入场记录</view><button size="mini" @tap="load(1)">刷新</button
      ><view v-if="!visibleRows.length">暂无记录</view
      ><view v-for="row in visibleRows" :key="row.id" class="row"
        ><view>{{ nameOf(row.scene) }} · {{ row.licensePlate || row.vin || '待核对车辆' }}</view
        ><view>{{ states[row.status] || '办理中' }} {{ row.task?.taskNo }}</view
        ><button v-if="openedTask !== row.taskId" size="mini" @tap="openedTask = row.taskId">打开验收资料</button><button
          v-if="['conditional', 'reinspect'].includes(row.status)"
          size="mini"
          :disabled="busy"
          @tap="create(row)"
        >
          登记复验
        </button></view
      ><button v-if="page > 1" size="mini" @tap="load(page - 1)">上一页</button
      ><button v-if="rows.length === 30" size="mini" @tap="load(page + 1)">下一页</button></view
    ></template></view
  >
</template>
<script setup>
import { computed, reactive, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { request, requireSession } from '../../utils/api.js'
import VehicleAcceptanceDraft from '../../components/VehicleAcceptanceDraft.vue'
const acceptanceEnabled = import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED === 'true'
const cooperationEnabled = import.meta.env.VITE_COOPERATION_MANAGEMENT_ENABLED === 'true'
const entries = (keys, names) => keys.split(' ').map((key, i) => ({ key, name: names.split(' ')[i] })),
  scenes = entries(
    'partner_supply cooperation_service hosting_owner showroom consignment',
    '合作方直接供车 合作服务入库 托管车入场 新车样车接收 二手寄售接收'
  ).filter(scene => cooperationEnabled || scene.key !== 'cooperation_service'),
  details = entries(
    'handoverName location documents configuration disclosure deliveryList',
    '移交人 接收位置／库位 随车证件与权属材料 实际配置与选装件 车况披露与缺件 交货清单'
  ),
  states = {
    pending: '待验收',
    accepted: '已接收',
    conditional: '附问题接收',
    reinspect: '待复验',
    rejected: '已拒收'
  },
  nameOf = (key) => scenes.find((s) => s.key === key)?.name || '实车接收'
const path = '/ops/v1/vehicle-intakes',
  form = reactive({
    scene: 'showroom',
    sourceId: '',
    storeId: '',
    vehicleId: '',
    vin: '',
    licensePlate: '',
    brandModelProfileId: '',
    partnerId: '',
    signerAccountId: '',
    details: {}
  }),
  origin = reactive({}),
  stores = ref([]),
  models = ref([]),
  keyword = ref(''),
  openedTask = ref(''),
  page = ref(1),
  rows = ref([]),
  error = ref(''),
  busy = ref(false)
const visibleRows = computed(() => cooperationEnabled ? rows.value : rows.value.filter(row => row.scene !== 'cooperation_service'))
const enabled = computed(() => acceptanceEnabled && (cooperationEnabled || origin.scene !== 'cooperation_service'))
onLoad((q) => {
  for (const k of ['scene', 'sourceId', 'storeId', 'vehicleId', 'licensePlate'])
    if (q?.[k]) origin[k] = form[k] = q[k]
})
async function load(n) {
  if (!enabled.value) return
  try {
    const data = await request(path, {
      data: {
        page: n,
        ...(origin.scene ? { scene: origin.scene } : {}),
        ...(origin.sourceId ? { sourceId: origin.sourceId } : {})
      }
    })
    rows.value = data.items
    page.value = n
  } catch (e) {
    error.value = e.message || '读取入场记录失败'
  }
}
async function search() {
  if (!enabled.value) return
  try {
    const res = await request('/ops/v1/brand-models', {
      data: { keyword: keyword.value, page: 1, pageSize: 50 }
    })
    models.value = res.items
      .filter((m) => m.status === 'active')
      .map((m) => ({ id: m.id, name: m.brand + ' ' + m.model }))
  } catch (e) {
    error.value = e.message || '读取车型失败'
  }
}
onShow(async () => {
  if (!enabled.value || !requireSession()) return
  try {
    stores.value = (await request('/ops/v1/vehicles/intake-stores')).stores
    if (!form.storeId && stores.value.length === 1) form.storeId = stores.value[0].id
    await search()
  } catch (e) {
    error.value = e.message || '无法读取办理信息'
  }
  await load(1)
})
async function create(previous) {
  if (!enabled.value || (!cooperationEnabled && (previous || form).scene === 'cooperation_service')) return
  error.value = ''
  busy.value = true
  try {
    const entry = previous || form
    const data = Object.fromEntries(
      [
        'scene',
        'sourceId',
        'storeId',
        'vehicleId',
        'brandModelProfileId',
        'vin',
        'licensePlate',
        'partnerId',
        'signerAccountId'
      ]
        .filter((k) => entry[k])
        .map((k) => [k, entry[k]])
    )
    data.details = Object.fromEntries(
      details.filter((f) => entry.details?.[f.key]).map((f) => [f.key, entry.details[f.key]])
    )
    if (previous) data.previousIntakeId = previous.id
    const created = await request(path, { method: 'POST', data })
    openedTask.value = created.taskId
    await load(1)
  } catch (e) {
    error.value = e.message || '建立验收单失败'
  } finally {
    busy.value = false
  }
}
</script>
<style scoped>
.row {
  margin: 20rpx 0;
  padding: 14rpx;
  border-top: 1px solid #cedad3;
}
.card input,
.card picker {
  margin: 12rpx 0;
  padding: 10rpx;
  background: #f3f6f4;
}
</style>

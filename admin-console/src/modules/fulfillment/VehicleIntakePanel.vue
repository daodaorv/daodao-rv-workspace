<template>
  <el-button v-if="enabled && auth.hasPermission('vehicles.manage')" @click="open">{{
    buttonLabel || '车辆入场验收'
  }}</el-button
  ><el-dialog v-model="visible" append-to-body width="min(940px,96vw)" title="车辆入场验收"
    ><el-alert v-if="error" type="error" :title="error" :closable="false" /><el-form label-position="top"
      ><div class="inputs">
        <el-form-item label="业务来源"
          ><el-select v-model="form.scene" :disabled="!!scene"
            ><el-option
              v-for="(name, key) in names"
              :key="key"
              :value="key"
              :label="name" /></el-select></el-form-item
        ><el-form-item label="接收门店"
          ><el-select v-model="form.storeId" filterable :disabled="!!storeId"
            ><el-option
              v-for="s in stores"
              :key="s.id"
              :value="s.id"
              :label="s.name" /></el-select></el-form-item
        ><el-form-item label="来源单号或送货凭证号"
          ><el-input v-model="form.sourceId" :disabled="!!sourceId" /></el-form-item
        ><el-form-item label="已有车辆档案编号"
          ><el-input
            v-model="form.vehicleId"
            :disabled="!!vehicleId"
            placeholder="库外车辆可留空" /></el-form-item
        ><el-form-item label="品牌车型"><BrandModelSelect v-model="form.brandModelProfileId" /></el-form-item
        ><el-form-item label="车辆识别号"><el-input v-model="form.vin" maxlength="17" /></el-form-item
        ><el-form-item label="实车车牌"><el-input v-model="form.licensePlate" /></el-form-item
        ><template v-if="['partner_supply', 'showroom', 'cooperation_service'].includes(form.scene)"
          ><el-form-item label="供车方档案编号"><el-input v-model="form.partnerId" /></el-form-item
          ><el-form-item label="授权交车人账号编号"
            ><el-input v-model="form.signerAccountId" /></el-form-item></template
        ><el-form-item v-for="(name, key) in detailNames" :key="key" :label="name"
          ><el-input v-model="form.details[key]"
        /></el-form-item>
      </div>
      <el-button :loading="busy" type="primary" @click="create()">建立或继续验收单</el-button></el-form
    >
    <h3>入场记录</h3>
    <p v-if="!items.length">暂无入场记录</p>
    <div v-for="row in items" :key="row.id" class="intake-row">
      <span
        >{{ names[row.scene] }} · {{ row.licensePlate || row.vin }} ·
        {{ states[row.status] || '办理中' }}</span
      ><VehicleAcceptanceDraft :task-id="row.taskId" button-label="打开验收单" /><el-button
        v-if="['conditional', 'reinspect'].includes(row.status)"
        @click="create(row)"
        >登记复验</el-button
      >
    </div>
    <el-button v-if="page > 1" @click="list(page - 1)">上一页</el-button
    ><el-button v-if="items.length === 30" @click="list(page + 1)">下一页</el-button></el-dialog
  >
</template>
<script setup lang="ts">
import { reactive, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { fetchStores } from '@/api/store'
import { request } from '@/api/http'
import BrandModelSelect from '../vehicles/components/BrandModelSelect.vue'
import VehicleAcceptanceDraft from './VehicleAcceptanceDraft.vue'
const enabled=import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED==='true'
const names: Record<string, string> = {
    partner_supply: '合作方直接供车',
    cooperation_service: '合作服务车辆入库',
    hosting_owner: '托管车入场',
    showroom: '新车样车接收',
    consignment: '二手寄售接收'
  },
  states: Record<string, string> = {
    pending: '待验收',
    accepted: '已接收',
    conditional: '附问题接收',
    reinspect: '待复验',
    rejected: '已拒收'
  }
const detailNames = {
  handoverName: '移交人',
  location: '接收位置／库位',
  documents: '随车证件与权属材料',
  configuration: '实际配置与选装件',
  disclosure: '车况披露与缺件',
  deliveryList: '交货清单'
}
const props = defineProps<{
    buttonLabel?: string
    scene?: string
    sourceId?: string
    storeId?: string
    vehicleId?: string
    brandModelProfileId?: string
    licensePlate?: string
  }>(),
  auth = useAuthStore(),
  visible = ref(false),
  busy = ref(false),
  error = ref(''),
  page = ref(1),
  stores = ref<Array<{ id: string; name: string }>>([])
const blank = () => ({
  scene: props.scene || 'showroom',
  storeId: props.storeId || '',
  sourceId: props.sourceId || '',
  vehicleId: props.vehicleId || '',
  brandModelProfileId: props.brandModelProfileId || '',
  licensePlate: props.licensePlate || '',
  vin: '',
  partnerId: '',
  signerAccountId: '',
  details: {
    handoverName: '',
    location: '',
    documents: '',
    configuration: '',
    disclosure: '',
    deliveryList: ''
  }
})
const form = reactive(blank())
interface Intake {
  id: string
  taskId: string
  scene: string
  sourceId: string
  storeId: string
  vehicleId?: string
  brandModelProfileId?: string
  vin?: string
  licensePlate?: string
  signerAccountId?: string
  partnerId?: string
  status: string
  details?: Record<string, string>
}
const items = ref<Intake[]>([])
const path = '/admin/v1/vehicle-intakes'
async function list(n = 1) {
  const q = new URLSearchParams({ page: String(n) })
  if (props.sourceId) q.set('sourceId', props.sourceId)
  if (props.scene) q.set('scene', props.scene)
  if (props.vehicleId) q.set('vehicleId', props.vehicleId)
  items.value = (await request<{ items: Intake[] }>(path + '?' + q)).items
  page.value = n
}
async function open() {
  visible.value = true
  error.value = ''
  Object.assign(form, blank())
  try {
    await list()
    stores.value = await fetchStores()
    if (!form.storeId && stores.value.length === 1) form.storeId = stores.value[0].id
  } catch (e) {
    error.value = e instanceof Error ? e.message : '读取记录失败'
  }
}
async function create(previous?: Intake) {
  busy.value = true
  error.value = ''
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
        .map((k) => [k, entry[k as keyof typeof entry]])
        .filter(([, v]) => typeof v === 'string' && v.trim())
    )
    const details = Object.fromEntries(
      Object.entries(entry.details || {}).filter(([k, v]) => k in detailNames && v)
    )
    await request(path, {
      method: 'POST',
      body: JSON.stringify({ ...data, details, ...(previous ? { previousIntakeId: previous.id } : {}) })
    })
    await list()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '创建失败'
  } finally {
    busy.value = false
  }
}
</script>
<style scoped>
.inputs {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 8px 14px;
}
.intake-row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  border-top: 1px solid #ddd;
  padding: 12px 0;
}
</style>

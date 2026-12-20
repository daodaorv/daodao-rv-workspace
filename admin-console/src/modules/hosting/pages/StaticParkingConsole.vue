<template>
  <section class="parking-console">
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <p class="parking-pricing">
      <strong>{{ pricingSummary }}</strong>
      <span>可叠加增值服务</span>
    </p>
    <el-tabs v-model="tab">
      <el-tab-pane label="托管车辆" name="vehicles" />
      <el-tab-pane label="申请与验车" name="applications" />
      <el-tab-pane v-if="canManage" label="套餐设置" name="plans" />
    </el-tabs>
    <KeepAlive v-if="canManage">
      <StaticParkingPackages v-if="tab==='plans'" @plans-updated="handlePlansUpdated" @plans-saved="handlePlansSaved" />
    </KeepAlive>
    <template v-if="tab==='stores'">
      <el-table :data="stores" v-loading="loading">
        <el-table-column prop="name" label="门店" /><el-table-column prop="address" label="地址" />
        <el-table-column label="露天静态托管"><template #default="{row}"><el-switch v-model="row.staticParkingOutdoor" :disabled="busy" /></template></el-table-column>
        <el-table-column label="室内静态托管"><template #default="{row}"><el-switch v-model="row.staticParkingIndoor" :disabled="busy" /></template></el-table-column>
        <el-table-column label="操作"><template #default="{row}"><el-button :loading="busy" @click="saveStore(row)">保存</el-button></template></el-table-column>
      </el-table>
    </template>
    <template v-else-if="tab!=='plans'">
      <div class="parking-toolbar">
        <el-input v-model="keyword" placeholder="车牌 / 车主 / 申请号" clearable />
        <el-select v-model="storeFilter" placeholder="交付门店" clearable><el-option v-for="s in stores" :key="s.id" :value="s.id" :label="s.name" /></el-select>
        <el-select v-model="statusFilter" placeholder="申请状态" clearable><el-option v-for="(name,code) in statusNames" :key="code" :value="code" :label="name" /></el-select>
        <el-button type="primary" plain :loading="loading" @click="load">刷新</el-button>
      </div>
      <el-table :data="visibleRows" v-loading="loading" row-key="id">
        <el-table-column label="车辆" min-width="160"><template #default="{row}"><strong>{{row.vehicle?.licensePlate || row.licensePlate || '待补车牌'}}</strong><div>{{row.vehicle?.vehicleName || row.vehicleName || '待补车辆'}}</div></template></el-table-column>
        <el-table-column label="车主" min-width="120"><template #default="{row}">{{row.ownerName || '待补车主'}}<div>{{row.contactPhone}}</div></template></el-table-column>
        <el-table-column label="交付门店" min-width="130"><template #default="{row}">{{row.store?.name || '待补门店'}}</template></el-table-column>
        <el-table-column label="套餐" min-width="120"><template #default="{row}">{{row.plan.name}}<div>{{(row.totalFee/100).toFixed(2)}} 元</div></template></el-table-column>
        <el-table-column label="状态" min-width="100"><template #default="{row}">{{statusNames[row.status] || '状态待核查'}}<div>{{row.paymentStatus==='REFUNDED'?'已退款':row.paymentStatus==='PAID'?'已支付':'未支付'}}</div></template></el-table-column>
        <el-table-column label="到期时间" min-width="150"><template #default="{row}">{{row.endAt ? new Date(row.endAt).toLocaleDateString() : '入场后起算'}}</template></el-table-column>
        <el-table-column label="操作" min-width="200"><template #default="{row}">
          <el-button v-if="canManage && !row.vehicle && row.paymentStatus==='UNPAID' && ['PENDING_REVIEW','APPROVED'].includes(row.status)" size="small" type="primary" link @click="openDelivery(row)">交付资料</el-button>
          <template v-if="canManage && row.status==='PENDING_REVIEW'"><el-button size="small" type="primary" link :disabled="busy" @click="review(row,'APPROVED')">通过</el-button><el-button size="small" type="danger" link :disabled="busy" @click="review(row,'REJECTED')">驳回</el-button></template>
          <el-button v-if="row.status==='APPROVED' && row.paymentStatus==='PAID'" size="small" type="primary" link @click="openIntake(row)">验车入场</el-button>
          <el-button v-if="row.vehicle" size="small" type="primary" link @click="openRecords(row)">维护与事件</el-button>
        </template></el-table-column>
      </el-table>
    </template>
    <el-dialog v-model="dialog" :title="dialogTitle" width="min(760px, 96vw)" :close-on-click-modal="false">
      <el-alert v-if="dialogError" :title="dialogError" type="error" :closable="false" />
      <template v-if="selected">
        <p>{{selected.licensePlate}} · {{selected.store?.name}}</p>
        <el-form v-if="mode==='delivery'" label-width="100px">
          <el-form-item label="车主"><el-input v-model="delivery.ownerName" /></el-form-item><el-form-item label="联系电话"><el-input v-model="delivery.contactPhone" /></el-form-item>
          <el-form-item label="车牌"><el-input v-model="delivery.licensePlate" /></el-form-item><el-form-item label="车辆品牌及名称"><el-input v-model="delivery.vehicleName" /></el-form-item>
          <el-form-item label="交付门店"><el-select v-model="delivery.storeId"><el-option v-for="s in eligibleStores" :key="s.id" :label="s.name" :value="s.id" /></el-select></el-form-item>
          <el-button type="primary" :loading="busy" @click="saveDelivery">保存交付信息</el-button>
        </el-form>
        <el-form v-if="mode==='intake'" label-width="100px">
          <el-form-item label="车牌"><el-input v-model="intake.licensePlate" readonly /></el-form-item>
          <el-form-item label="车辆库"><el-select v-model="intake.vehicleId" :loading="loadingVehicles" @change="chooseIntakeVehicle"><el-option v-for="vehicle in intakeCandidates" :key="vehicle.id" :label="vehicle.licensePlate + ' · ' + vehicle.name" :value="vehicle.id" /></el-select></el-form-item><el-form-item label="车辆名称"><el-input v-model="intake.vehicleName" readonly /></el-form-item><el-form-item label="里程（公里）"><el-input-number v-model="intake.mileage" :min="0" :precision="0" /></el-form-item>
          <el-form-item label="交车确认人"><el-input v-model="intake.signerName" /></el-form-item><el-form-item label="验车结论"><el-input v-model="intake.description" type="textarea" placeholder="车况、油电水、随车设备及交接情况" /></el-form-item>
        </el-form>
        <template v-if="mode==='records'">
          <el-form label-width="90px">
            <el-form-item label="记录类型"><el-radio-group v-model="record.kind"><el-radio value="maintenance">日常维护</el-radio><el-radio value="incident">特殊事件</el-radio></el-radio-group></el-form-item>
            <el-form-item label="类别"><el-select v-model="record.category"><el-option v-for="(label,value) in categories" :key="value" :label="label" :value="value" /></el-select></el-form-item>
            <el-form-item label="发生时间"><el-date-picker v-model="record.occurredAt" type="datetime" /></el-form-item>
            <el-form-item label="记录内容"><el-input v-model="record.description" type="textarea" /></el-form-item>
          </el-form>
        </template>
        <template v-if="mode==='resolve'"><el-select v-model="resolution.status"><el-option value="processing" label="处理中" /><el-option value="resolved" label="已解决" /></el-select><el-input v-model="resolution.description" type="textarea" placeholder="处理措施和结果" /></template>
        <template v-if="['intake','records','resolve'].includes(mode)">
          <el-upload :auto-upload="false" :show-file-list="false" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" :on-change="upload" :disabled="busy || uploading"><el-button :loading="uploading">上传照片或视频</el-button></el-upload>
          <div class="parking-media"><div v-for="m in media" :key="m.id"><img v-if="m.type==='image'" :src="m.url" alt="现场照片" /><video v-else :src="m.url" controls preload="metadata" /><el-button link @click="media=media.filter(x=>x.id!==m.id)">移除</el-button></div></div>
          <el-button type="primary" :loading="busy" :disabled="uploading" @click="submitRecord">{{mode==='intake'?'确认验车入场':mode==='resolve'?'提交处理结果':'保存记录'}}</el-button>
        </template>
        <div v-if="mode==='records'" class="parking-history"><h3>服务记录</h3><article v-for="r in records" :key="r.id"><strong>{{recordNames[r.kind]}} · {{categories[r.category] || r.category}} · {{recordStatuses[r.status]}}</strong><p>{{new Date(r.occurredAt).toLocaleString()}}</p><p class="parking-description">{{r.description}}</p><div class="parking-media"><template v-for="m in r.media" :key="m.id"><img v-if="m.type==='image'" :src="m.url" alt="服务照片" /><video v-else :src="m.url" controls preload="metadata" /></template></div><div v-for="u in r.updates" :key="u.id"><p>{{new Date(u.createdAt).toLocaleString()}} · {{recordStatuses[u.status]}}</p><p>{{u.description}}</p><div class="parking-media"><template v-for="m in u.media" :key="m.id"><img v-if="m.type==='image'" :src="m.url" alt="处理照片" /><video v-else :src="m.url" controls preload="metadata" /></template></div></div><el-button v-if="r.kind==='incident' && r.status!=='resolved'" @click="openResolve(r)">处理事件</el-button></article></div>
      </template>
    </el-dialog>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import type { UploadFile } from 'element-plus'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const canManage = computed(() => auth.hasPermission('hosting.operations.manage'))
const intakeCandidates = ref<Array<{ id: string; name: string; licensePlate: string }>>([])
const loadingVehicles = ref(false)
function chooseIntakeVehicle(id: string) {
  const vehicle = intakeCandidates.value.find(row => row.id === id)
  intake.value.licensePlate = vehicle?.licensePlate || ''
  intake.value.vehicleName = vehicle?.name || ''
}
import StaticParkingPackages from './StaticParkingPackages.vue'
import { downloadParkingMedia, parkingRead, parkingWrite, uploadParkingMedia, type ParkingApplication, type ParkingMedia, type ParkingRecord, type ParkingStoredMedia, type ParkingStoredRecord, type ParkingStore } from '@/api/static-parking'
import { formatStaticParkingStartingPrice, type StaticParkingPlanLike } from '../static-parking-pricing'

const tab=ref(canManage.value ? 'vehicles' : 'applications'), loading=ref(false), busy=ref(false), uploading=ref(false), error=ref(''), dialogError=ref('')
type CatalogPlan = StaticParkingPlanLike & { id: string }
const rows=ref<ParkingApplication[]>([]), stores=ref<ParkingStore[]>([]), plans=ref<CatalogPlan[]>([])
let plansRequestGeneration = 0
let loadGeneration = 0
const pricingSummary = computed(() => formatStaticParkingStartingPrice(plans.value))

function handlePlansSaved(savedPlans: CatalogPlan[]) {
  // 写入只确认返回的套餐，其他场地和周期沿用父页最新目录。
  plansRequestGeneration += 1
  const savedIds = new Set(savedPlans.map(plan => plan.id))
  plans.value = [...plans.value.filter(plan => !savedIds.has(plan.id)), ...savedPlans]
}
function handlePlansUpdated(nextPlans: CatalogPlan[]) {
  if (tab.value !== 'plans') return
  plansRequestGeneration += 1
  plans.value = Array.isArray(nextPlans) ? nextPlans : []
}
const keyword=ref(''), storeFilter=ref(''), statusFilter=ref(''), selected=ref<ParkingApplication|null>(null), dialog=ref(false), mode=ref('intake')
const records=ref<ParkingRecord[]>([]), media=ref<ParkingMedia[]>([]), activeRecord=ref('')
const statusNames:Record<string,string>={PENDING_REVIEW:'待审核',APPROVED:'待验车入场',REJECTED:'已驳回',ACTIVE:'托管中',CANCELLED:'已取消',REFUNDED:'已退款'}
const recordNames:Record<string,string>={intake:'入场核验',maintenance:'日常维护',incident:'特殊事件'}
const recordStatuses:Record<string,string>={completed:'已完成',open:'待处理',processing:'处理中',resolved:'已解决'}
const categories:Record<string,string>={cleaning:'清洁',battery:'电瓶养护',utilities:'水电补给',inspection:'检查',repair:'维修',damage:'损伤',accident:'事故',weather:'天气',theft:'失窃',other:'其他'}
const intake=ref({vehicleId:'',licensePlate:'',vehicleName:'',mileage:0,signerName:'',description:''})
const delivery=ref({storeId:'',ownerName:'',contactPhone:'',licensePlate:'',vehicleName:''})
const record=ref({kind:'maintenance',category:'cleaning',occurredAt:new Date(),description:''})
const resolution=ref({status:'processing',description:''})
const dialogTitle=computed(()=>({intake:'门店验车入场',records:'维护记录与特殊事件',resolve:'事件处理',delivery:'交付资料'}[mode.value]))
const visibleRows=computed(()=>rows.value.filter(r=>(tab.value!=='vehicles'||r.vehicle)&&(!storeFilter.value||r.storeId===storeFilter.value)&&(!statusFilter.value||r.status===statusFilter.value)&&`${r.licensePlate} ${r.ownerName} ${r.applicationNo}`.includes(keyword.value.trim())))
const eligibleStores=computed(()=>stores.value.filter(s=>s.status==='active'&&((selected.value?.parkingType||selected.value?.plan.parkingType)==='indoor'?s.staticParkingIndoor:s.staticParkingOutdoor)))
async function loadPlans() {
  const requestId = ++plansRequestGeneration
  if (!canManage.value) {
    plans.value = []
    return
  }
  try {
    const result = await parkingRead<CatalogPlan[]>('/plans')
    if (requestId !== plansRequestGeneration) {
      return
    }
    plans.value = Array.isArray(result) ? result : []
  } catch {
    if (requestId !== plansRequestGeneration) {
      return
    }
    plans.value = []
  }
}

async function load() {
  const requestId = ++loadGeneration
  const plansGenerationAtStart = plansRequestGeneration
  loading.value = true
  error.value = ''
  try {
    if (canManage.value) {
      const [applications, storeList] = await Promise.all([
        parkingRead<ParkingApplication[]>('/applications'), parkingRead<ParkingStore[]>('/stores')
      ])
      if (requestId !== loadGeneration) return
      rows.value = applications
      stores.value = storeList
    } else {
      const applications = await parkingRead<ParkingApplication[]>('/workbench')
      if (requestId !== loadGeneration) return
      rows.value = applications
      stores.value = [...new Map(applications.flatMap(row => row.store ? [[row.store.id, row.store] as const] : [])).values()]
    }
  } catch (cause) {
    if (requestId === loadGeneration) error.value = cause instanceof Error ? cause.message : '加载失败'
  } finally {
    if (requestId === loadGeneration) {
      loading.value = false
      if (tab.value !== 'plans' && plansGenerationAtStart === plansRequestGeneration) void loadPlans()
    }
  }
}
async function run(action:()=>Promise<unknown>,close=true){if(busy.value)return;busy.value=true;dialogError.value='';error.value='';try{await action();if(close)dialog.value=false;await load()}catch(e){const message=e instanceof Error?e.message:'操作失败';if(dialog.value)dialogError.value=message;else error.value=message}finally{busy.value=false}}
function open(a:ParkingApplication,m:string){selected.value=a;mode.value=m;media.value=[];dialogError.value='';dialog.value=true}
async function openIntake(application: ParkingApplication) {
  open(application, 'intake')
  intake.value = { vehicleId: '', licensePlate: application.licensePlate || '', vehicleName: application.vehicleName || '', mileage: 0, signerName: application.ownerName || '', description: '' }
  intakeCandidates.value = []
  loadingVehicles.value = true
  try {
    const candidates = await parkingRead<typeof intakeCandidates.value>(`/workbench/vehicles?applicationId=${encodeURIComponent(application.id)}`)
    if (selected.value?.id === application.id) intakeCandidates.value = candidates
  } catch (cause) {
    if (selected.value?.id === application.id) dialogError.value = cause instanceof Error ? cause.message : '加载车辆失败'
  } finally {
    if (selected.value?.id === application.id) loadingVehicles.value = false
  }
}
function openDelivery(a:ParkingApplication){open(a,'delivery');delivery.value={storeId:a.storeId||'',ownerName:a.ownerName||'',contactPhone:a.contactPhone||'',licensePlate:a.licensePlate||'',vehicleName:a.vehicleName||''}}
const recordUrls = new Set<string>()
let recordLoad = 0
function clearRecordPreviews() {
  recordLoad += 1
  for (const url of recordUrls) URL.revokeObjectURL(url)
  recordUrls.clear()
}
watch(dialog, open => { if (!open) clearRecordPreviews() })
watch(tab, (nextTab, prevTab) => {
  if (canManage.value && prevTab === 'plans' && nextTab !== 'plans') {
    void loadPlans()
  }
})
onUnmounted(clearRecordPreviews)

async function loadRecordMedia(applicationId: string, items: ParkingStoredMedia[], loadId: number) {
  const result: ParkingMedia[] = []
  for (const item of items) {
    if (!item.assetId || loadId !== recordLoad) continue
    try {
      const blob = await downloadParkingMedia(applicationId, item.assetId)
      if (loadId !== recordLoad) break
      const url = URL.createObjectURL(blob)
      recordUrls.add(url)
      result.push({ id: item.assetId, type: item.type, url })
    } catch {
      if (loadId === recordLoad) dialogError.value = '部分服务记录附件暂时无法读取'
    }
  }
  return result
}
async function openRecords(a: ParkingApplication) {
  clearRecordPreviews()
  const loadId = recordLoad
  open(a, 'records')
  records.value = []
  record.value = { kind: 'maintenance', category: 'cleaning', occurredAt: new Date(), description: '' }
  try {
    const stored = await parkingRead<ParkingStoredRecord[]>(`/${a.id}/records`)
    const next: ParkingRecord[] = []
    for (const row of stored) {
      const updates: ParkingRecord['updates'] = []
      for (const update of row.updates) updates.push({ ...update, media: await loadRecordMedia(a.id, update.media, loadId) })
      next.push({ ...row, updates, media: await loadRecordMedia(a.id, row.media, loadId) })
    }
    if (loadId === recordLoad) records.value = next
  } catch {
    if (loadId === recordLoad) dialogError.value = '记录加载失败'
  }
}
function openResolve(r:ParkingRecord){activeRecord.value=r.id;mode.value='resolve';media.value=[];resolution.value={status:'processing',description:''}}
function saveStore(s:ParkingStore){void run(()=>parkingWrite(`/stores/${s.id}`,{staticParkingIndoor:s.staticParkingIndoor,staticParkingOutdoor:s.staticParkingOutdoor},'PUT'),false)}
function review(a:ParkingApplication,decision:string){void run(()=>parkingWrite(`/${a.id}/review`,{decision}),false)}
function saveDelivery(){void run(()=>parkingWrite(`/${selected.value!.id}/delivery`,{...delivery.value,expectedUpdatedAt:selected.value!.updatedAt},'PUT'))}
async function upload(file:UploadFile){if(!file.raw||!selected.value)return;if(media.value.length>=12){dialogError.value='每条记录最多12个附件';return}uploading.value=true;try{media.value.push(await uploadParkingMedia(selected.value.id,file.raw))}catch(e){dialogError.value=e instanceof Error?e.message:'上传失败'}finally{uploading.value=false}}
function submitRecord(){void run(async()=>{const id=selected.value!.id;const mediaIds=media.value.map(m=>m.id);if(mode.value==='intake'){await parkingWrite(`/${id}/intake`,{...intake.value,mediaIds})}else if(mode.value==='resolve'){await parkingWrite(`/${id}/records/${activeRecord.value}/updates`,{...resolution.value,mediaIds});await openRecords(selected.value!)}else{await parkingWrite(`/${id}/records`,{...record.value,occurredAt:record.value.occurredAt.toISOString(),mediaIds});await openRecords(selected.value!)}},mode.value==='intake')}
onMounted(load)
</script>
<style scoped>
.parking-console {
  min-width: 0;
}

.parking-pricing {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px 16px;
  margin: 0 0 12px;
  padding: 12px 16px;
  border: 1px solid var(--dd-teal-100);
  border-radius: var(--dd-radius);
  background: var(--dd-teal-50);
  color: var(--dd-nav);
  font-variant-numeric: tabular-nums;
}

.parking-pricing span {
  color: var(--dd-text-secondary);
}

.parking-console :deep(.el-tabs__item:hover),
.parking-console :deep(.el-tabs__item.is-active) {
  color: var(--dd-nav);
}

.parking-console :deep(.el-tabs__active-bar) {
  background-color: var(--dd-nav);
}

.parking-toolbar,
.parking-media {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  margin: 12px 0;
}

.parking-toolbar > * {
  max-width: 240px;
}

.parking-media img,
.parking-media video {
  width: 180px;
  height: 120px;
  object-fit: contain;
  background: var(--dd-bg);
}

.parking-description {
  white-space: pre-wrap;
}

.parking-history article {
  border-top: 1px solid var(--dd-line);
  padding: 16px 0;
}

.parking-console :deep(.el-table .cell) {
  overflow-wrap: anywhere;
}
</style>

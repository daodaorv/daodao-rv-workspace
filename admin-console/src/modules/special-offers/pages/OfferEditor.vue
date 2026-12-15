<template>
  <el-drawer class="direction-b-drawer" :model-value="true" size="1000px"
    :title="source ? '编辑特惠套餐' : '新增特惠套餐'" :before-close="beforeClose" @closed="emit('close')">
    <el-alert v-if="error" type="error" :closable="false" :title="error">
      <el-button v-if="!common" link @click="loadResources">重新加载</el-button>
    </el-alert>
    <div v-loading="loading" class="workspace">
      <el-form :disabled="locked" label-position="top" class="editor">
        <div class="heading"><b>车辆与线路</b><small>套餐编号 {{ offerId || '保存后自动生成' }}</small></div>
        <el-alert v-if="bookedCount" class="wide" type="info" :closable="false" title="已有订单，变更车辆、门店或租期请另建套餐。" />
        <el-form-item label="取车门店">
          <el-select v-model="draft.pickupStoreId" filterable placeholder="选择取车门店" :disabled="!!bookedCount" @change="changeStore">
            <el-option v-for="s in stores" :key="s.id" :value="s.id" :label="storeLabel(s)" />
          </el-select>
        </el-form-item>
        <el-form-item label="关联车辆">
          <el-select v-model="draft.vehicleId" :disabled="!!bookedCount || !draft.pickupStoreId || loadingVehicles || !!vehiclesError" filterable clearable
            :placeholder="draft.pickupStoreId ? '搜索车牌或名称' : '请先选择取车门店'" :loading="loadingVehicles" no-data-text="该门店暂无可选租赁车辆">
            <el-option v-for="v in vehicleOptions" :key="v.id" :label="v.licensePlate ? `${v.licensePlate} · ${v.name}` : v.name" :value="v.id"/>
          </el-select>
          <p v-if="vehiclesError" role="alert">{{ vehiclesError }} <el-button link @click="loadVehicles">重新加载</el-button></p>
          <p v-else-if="draft.pickupStoreId && !loadingVehicles && !vehicles.length">该门店暂无可选租赁车辆</p>
        </el-form-item>
        <el-form-item label="候选还车门店">
          <el-select v-model="draft.returnStoreIds" multiple :multiple-limit="50" filterable :disabled="!!bookedCount || !pickup" placeholder="选择可还车辆的门店">
            <el-option v-for="s in candidates" :key="s.id" :label="storeLabel(s)" :value="s.id"/>
          </el-select>
        </el-form-item>
        <div class="heading"><b>取车日期与售价</b><small>取车截止日可取车，归还日期按租期顺延。</small></div>
        <el-form-item label="取车日期起"><el-date-picker v-model="draft.availableStartDate" value-format="YYYY-MM-DD" :clearable="false" /></el-form-item>
        <el-form-item label="取车日期止"><el-date-picker v-model="draft.availableEndDate" value-format="YYYY-MM-DD" :clearable="false"/></el-form-item>
        <el-form-item label="固定租期（天）"><el-input-number v-model="draft.rentalDays" :disabled="!!bookedCount" :min="1" :max="30" :precision="0"/></el-form-item>
        <el-form-item label="区间平均日租金"><span>{{ estimate ? currency(estimate.averageDailyPrice) : '—' }}</span></el-form-item>
        <el-form-item label="套餐原价"><span>{{ estimate ? currency(estimate.originalPrice) : '—' }}</span></el-form-item>
        <p v-if="estimating" class="wide" role="status">正在计算套餐原价</p>
        <p v-if="estimateError" class="wide" role="alert">{{ estimateError }} <el-button link @click="loadEstimate">重新计算</el-button></p>
        <el-form-item label="特惠套餐售价（元）"><el-input-number v-model="draft.packagePrice" placeholder="请输入实际售价" :min="1" :precision="0"/></el-form-item>
        <el-form-item label="优惠金额"><span>{{ savings === undefined ? '—' : currency(savings) }}</span></el-form-item>
        <el-form-item :label="'活动总名额（已占 '+bookedCount+'）'"><el-input-number v-model="draft.totalQuota" :min="bookedCount" :precision="0"/></el-form-item>
        <el-form-item label="排序（较小的排在前面）"><el-input-number v-model="draft.sort" :min="0" :precision="0"/></el-form-item>
        <div class="heading"><b>套餐图片</b><small>封面和相册可从素材库选择或上传。</small></div>
        <OfferMedia v-if="offerId" ref="media" :offer-id="offerId" @cover="cover=$event" @busy="mediaBusy=$event"/>
        <div v-else class="wide">
          <el-button type="primary" plain :loading="saving" @click="save(true)">保存草稿并添加图片</el-button>
          <p>草稿保持停用，完成配置后再启用。</p>
        </div>
        <el-form-item class="wide" label="保存后启用"><el-switch v-model="draft.active" active-text="启用" inactive-text="停用"/></el-form-item>
      </el-form>
      <aside>
        <h3>小程序预览</h3>
        <img v-if="previewImage" :src="previewImage" alt="套餐封面"/>
        <div v-else class="empty">暂无封面</div>
        <h3>{{ pickup?.cityName || '出发城市' }} → {{ destinations || '还车城市' }}</h3>
        <p>{{ vehicle?.name || '待选择车辆' }}</p>
        <strong>{{ draft.packagePrice ? currency(draft.packagePrice) : '待设置售价' }} / {{ draft.rentalDays }} 天</strong>
        <p>含约定路线异地还车费，保险及其他增选另计。</p>
        <div v-if="estimate" class="quote" aria-live="polite">
          <p>预估原价 {{ currency(estimate.originalPrice) }}</p>
          <b v-if="savings">优惠 {{ currency(savings) }}</b>
        </div>
        <template v-if="common">
          <h4>套餐公告 · 通用版本 {{ common.version }}</h4>
          <p>{{ render(common.announcement) }}</p>
          <h4>套餐包含</h4>
          <p v-for="(item,i) in common.packageIncludes" :key="i">{{ render(item.name) }} · {{ render(item.description) }}</p>
          <h4>预订须知</h4>
          <p v-for="(item,i) in common.bookingNotices" :key="i">{{ i+1 }}. {{ render(item) }}</p>
        </template>
        <h4>取消与还车</h4>
        <p>未付取消或超时释放车辆。付款后客户取消扣留套餐费，增选费用原路退回；平台取消全额原路退回。不可续租，逾期或错还按普通租赁重算。</p>
      </aside>
    </div>
    <template #footer>
      <el-button v-if="createdHere" :disabled="locked" @click="abandon">放弃本次图片并保留停用草稿</el-button>
      <el-button :disabled="locked" @click="emit('close')">{{ createdHere ? '保留草稿并关闭' : '取消' }}</el-button>
      <el-button type="primary" :loading="saving" :disabled="locked || !common || (draft.active && !estimate)" @click="save(false)">保存配置</el-button>
    </template>
  </el-drawer>
</template>
<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { ElAlert, ElButton, ElDatePicker, ElDrawer, ElForm, ElFormItem, ElInputNumber, ElMessage, ElMessageBox, ElOption, ElSelect, ElSwitch } from 'element-plus'
import type { AdminSpecialOfferRecord, OfferEstimate, OfferStoreOption, OfferTemplate, OfferVehicleOption } from '@/api/types/special-offers'
import { createAdminSpecialOffer, updateAdminSpecialOffer, fetchSpecialOfferTemplate, estimateSpecialOffer } from '@/api/special-offers'
import { loadOfferOptions } from '../special-offer-lookups'
import { buildAdminSpecialOfferUpdatePlan, createEditableAdminSpecialOfferDraft, renderOfferText } from '../special-offer-page-logic'
import OfferMedia from './OfferMedia.vue'

const props=defineProps<{source:AdminSpecialOfferRecord|null}>()
const emit=defineEmits<{close:[];saved:[]}>()
const offerId=ref(props.source?.id || '')
const version=ref(props.source?.updatedAt)
const bookedCount=props.source?.bookedCount ?? 0
const draft=ref({
  ...createEditableAdminSpecialOfferDraft(props.source || { totalQuota: 1 }),
  packagePrice: props.source?.packagePrice
})
const stores=ref<OfferStoreOption[]>([])
const vehicles=ref<OfferVehicleOption[]>([])
const common=ref<OfferTemplate>()
const media=ref<InstanceType<typeof OfferMedia>>()
const loading=ref(false),saving=ref(false),mediaBusy=ref(false)
const locked=computed(()=>loading.value||saving.value||mediaBusy.value)
const error=ref(''),cover=ref(''),createdHere=ref(false)
const pickup=computed(()=>stores.value.find(store=>store.id===draft.value.pickupStoreId))
const vehicleOptions=computed(()=>{
  const source = props.source
  if (!source || source.vehicle.id !== draft.value.vehicleId || source.pickupStore.id !== draft.value.pickupStoreId || vehicles.value.some(row=>row.id===source.vehicle.id)) return vehicles.value
  return [...vehicles.value, { ...source.vehicle, storeId: source.pickupStore.id }]
})
const vehicle=computed(()=>vehicleOptions.value.find(row=>row.id===draft.value.vehicleId))
const previewImage=computed(()=>cover.value || vehicle.value?.image ||
  (draft.value.vehicleId === props.source?.vehicle.id ? props.source?.vehicle.image : '') || '')
const candidates=computed(()=>stores.value.filter(store=>store.id===pickup.value?.id || store.cityId===pickup.value?.cityId || store.supportsCrossStoreReturn))
const selected=computed(()=>stores.value.filter(store=>draft.value.returnStoreIds.includes(store.id)))
const destinations=computed(()=>[...new Set(selected.value.map(store=>store.cityName).filter(Boolean))].join('、'))
const estimate=ref<OfferEstimate>()
const estimateError=ref(''),estimating=ref(false)
const vehiclesError=ref(''),loadingVehicles=ref(false)
const savings = computed(() => estimate.value && draft.value.packagePrice
  ? Math.max(0, Math.round((estimate.value.originalPrice - draft.value.packagePrice) * 100) / 100)
  : undefined)
let estimateRequest = 0
let vehicleRequest = 0

function currency(amount:number) { return `¥${amount.toFixed(2).replace(/\.?0+$/, '')}` }
function storeLabel(store:OfferStoreOption){return [store.cityName,store.name].filter(Boolean).join(' · ')}
function beforeClose(done:()=>void){if(!locked.value) done()}
function changeStore() {
  draft.value.vehicleId=''
  draft.value.returnStoreIds=[]
  void loadVehicles()
}
function render(text:string){
  return renderOfferText(text,{days:draft.value.rentalDays,price:draft.value.packagePrice ?? 0,pickup:pickup.value?.name || '',destination:selected.value[0]?.name || ''})
}
async function loadResources(){
  loading.value=true
  error.value=''
  try {
    const [storeOptions,template]=await Promise.all([loadOfferOptions({ kind: 'stores' }),fetchSpecialOfferTemplate()])
    stores.value=storeOptions
    common.value=template
    await loadVehicles()
  } catch(e) {error.value=e instanceof Error ? e.message : '门店或模板读取失败'}
  finally {loading.value=false}
}
async function loadVehicles() {
  const requestId = ++vehicleRequest
  const pickupStoreId = draft.value.pickupStoreId
  vehicles.value = []
  vehiclesError.value = ''
  loadingVehicles.value = Boolean(pickupStoreId)
  if (!pickupStoreId) return
  try {
    const result = await loadOfferOptions({ kind: 'vehicles', pickupStoreId })
    if (requestId === vehicleRequest) vehicles.value = result
  } catch(e) {
    if (requestId === vehicleRequest) vehiclesError.value = e instanceof Error ? e.message : '可交付车辆读取失败'
  } finally {
    if (requestId === vehicleRequest) loadingVehicles.value = false
  }
}
async function loadEstimate(){
  const requestId = ++estimateRequest
  estimate.value = undefined
  estimateError.value = ''
  estimating.value = false
  const { vehicleId, pickupStoreId, availableStartDate, availableEndDate, rentalDays } = draft.value
  if (!vehicleId || !pickupStoreId || !availableStartDate || !availableEndDate || availableStartDate > availableEndDate || !rentalDays) return
  estimating.value = true
  try {
    const result = await estimateSpecialOffer({ vehicleId, pickupStoreId, availableStartDate, availableEndDate, rentalDays })
    if (requestId === estimateRequest) estimate.value = result
  } catch(e) {
    if (requestId === estimateRequest) estimateError.value = e instanceof Error ? e.message : '套餐原价计算失败，请重试'
  } finally {
    if (requestId === estimateRequest) estimating.value = false
  }
}
watch([
  () => draft.value.vehicleId,
  () => draft.value.pickupStoreId,
  () => draft.value.availableStartDate,
  () => draft.value.availableEndDate,
  () => draft.value.rentalDays
], loadEstimate, { immediate: true })

async function save(asDraft:boolean){
  if(locked.value||!common.value || (!asDraft && draft.value.active && !estimate.value)) return
  const plan=buildAdminSpecialOfferUpdatePlan({...draft.value,active:asDraft?false:draft.value.active,activeOfferId:'',offerId:offerId.value,allowCreate:!offerId.value,bookedCount})
  if(plan.status!=='ready'){
    if(plan.status==='invalid') ElMessage.warning(plan.message)
    return
  }
  saving.value=true
  error.value=''
  try {
    const result=offerId.value
      ? await updateAdminSpecialOffer(offerId.value,{...plan.payload,expectedUpdatedAt:version.value})
      : await createAdminSpecialOffer(plan.payload)
    emit('saved')
    if(asDraft){
      offerId.value=result.id
      version.value=result.updatedAt
      createdHere.value=true
      ElMessage.success('草稿已保存，请添加图片')
    }else{
      ElMessage.success('套餐配置已保存')
      emit('close')
    }
  }catch(e){
    error.value=e instanceof Error ? e.message : '保存失败，已保留输入，请重试'
    ElMessage.error(error.value)
  }finally{saving.value=false}
}
async function abandon(){
  if(!createdHere.value||locked.value) return
  try{await ElMessageBox.confirm('仅解除本次新增的图片引用，保留已保存的停用草稿。','放弃本次图片',{confirmButtonText:'确认',cancelButtonText:'取消'})}
  catch{return}
  saving.value=true
  try{await media.value?.releaseDraftAssets();emit('close')}
  catch(e){error.value=e instanceof Error ? e.message : '图片引用移除失败，请重试'}
  finally{saving.value=false}
}
onMounted(loadResources)
</script>
<style scoped>
.workspace{display:grid;grid-template-columns:minmax(0,1fr) minmax(270px,34%);gap:26px}
.editor{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-content:start;gap:10px 16px}
.editor :deep(.el-form-item){margin-bottom:6px}
.editor :deep(.el-input-number),.workspace :deep(.el-date-editor){width:100%;min-width:0}
.heading,.wide{grid-column:1/-1}
.heading{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:12px 0;border-bottom:1px solid var(--dd-line)}
p,small{color:var(--dd-text-secondary);line-height:1.65;font-size:13px;overflow-wrap:anywhere}
aside{background:var(--dd-teal-50);border-radius:var(--dd-radius-lg);padding:18px;min-width:0}
aside>*{margin:0 0 12px}
aside strong{font-size:20px;color:var(--dd-nav)}
aside img,.empty{width:100%;height:134px;border-radius:10px;object-fit:cover}
.empty{background:var(--dd-surface);display:grid;place-items:center;color:var(--dd-text-secondary)}
.quote{padding:10px;background:var(--dd-surface);border-radius:8px}
.quote p{margin:2px}
@media(max-width:850px){.workspace,.editor{grid-template-columns:1fr}}
</style>

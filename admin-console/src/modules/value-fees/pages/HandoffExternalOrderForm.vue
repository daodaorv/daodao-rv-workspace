<template>
  <el-button type="primary" @click="open">{{ label ?? '新建外部服务单' }}</el-button>
  <el-drawer v-model="visible" :title="label ?? '新建外部服务单'" size="min(600px, 100vw)" :close-on-click-modal="!saving" :close-on-press-escape="!saving" :show-close="!saving">
    <p v-if="loading" role="status">正在读取可选项目和门店…</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <button v-if="!loading && !options" @click="load">重新读取</button>
    <form v-if="options" @submit.prevent="submit">
      <fieldset :disabled="saving">
        <legend>委托信息</legend>
        <label>外部订单号<input v-model.trim="draft.externalOrderNo" required maxlength="191"></label>
        <label>车牌<input v-model.trim="draft.vehiclePlate" required maxlength="191"></label>
        <p v-if="partner">付款合作商：{{ partner.name }}</p>
        <template v-else>
        <label>付款方类型<select v-model="draft.payerType"><option value="partner">合作商</option><option value="temporary">临时委托方</option></select></label>
        <label v-if="draft.payerType === 'partner'">付款合作商
          <select v-model="draft.partnerId" required><option disabled value="">请选择合作商</option><option v-for="partner in options.partners" :key="partner.id" :value="partner.id">{{ partner.name }}</option></select>
        </label>
        <template v-else>
          <label>委托方名称<input v-model.trim="draft.name" required maxlength="191"></label>
          <label>联系方式<input v-model.trim="draft.contact" required maxlength="191"></label>
        </template>
        </template>
      </fieldset>
      <fieldset :disabled="saving">
        <legend>服务项目与执行门店</legend>
        <p v-if="!options.projects.length">暂无已启用的服务项目</p>
        <p v-if="!options.stores.length">当前工作范围暂无可办理的门店</p>
        <div v-for="project in options.projects" :key="project.code" class="project">
          <label><input v-model="draft.codes" type="checkbox" :value="project.code"> {{ project.name }}</label>
          <small v-if="partner && project.externalCents != null">¥{{ (project.externalCents / 100).toFixed(2) }} / {{ units[project.unit ?? ''] }} · {{ project.acceptance }}</small>
          <label v-if="draft.codes.includes(project.code)">执行门店
            <select v-model="draft.stores[project.code]" required>
              <option disabled value="">请选择门店</option>
              <option v-for="store in options.stores" :key="store.id" :value="store.id">{{ store.name }}</option>
            </select>
          </label>
        </div>
        <label v-if="needsPickup">计划交车时间<input v-model="draft.pickup" type="datetime-local" :required="requiresPickup"></label>
        <template v-if="!draft.pickup && !requiresPickup"><label v-for="project in chosen.filter(p => p.trigger === 'before_pickup_48h')" :key="project.code">{{ project.name }}约定查验时间<input v-model="draft.agreed[project.code]" type="datetime-local" required></label></template>
        <label v-if="needsReturn">计划还车时间<input v-model="draft.drop" type="datetime-local" required></label>
        <label>库存占用开始（默认取交车时间）<input v-model="draft.inventoryStartAt" type="datetime-local"></label>
        <label>库存占用结束（默认取还车时间）<input v-model="draft.inventoryEndAt" type="datetime-local"></label>
      </fieldset>
      <el-button native-type="submit" type="primary" :loading="saving" :disabled="!chosen.length || !options.stores.length">创建服务单</el-button>
    </form>
  </el-drawer>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { request } from '@/api/http'

import { requestPartner, PartnerSessionExpired } from '@/api/partner-service-applications'
const props = defineProps<{label?:string;partner?:{token:string;name:string}}>()
const partnerBase = '/v1/handoff-services/partner'
const units:Record<string,string> = {occurrence:'次',vehicle:'辆',day:'天'}
interface Project { externalCents?:number;unit?:string;acceptance?:string; code: string; version: number; name: string; trigger: string }
interface Choice { id: string; name: string }
interface Options { projects: Project[]; stores: Choice[]; partners: Choice[] }

const emit = defineEmits<{ created: []; expired: [] }>()
const visible = ref(false)
const saving = ref(false)
const loading = ref(false)
const error = ref('')
const options = ref<Options>()
const newDraft = () => ({
  externalOrderNo: '', vehiclePlate: '', payerType: 'partner', partnerId: '', name: '', contact: '',
  codes: [] as string[], stores: {} as Record<string,string>, agreed: {} as Record<string,string>, pickup: '', drop: '', inventoryStartAt: '', inventoryEndAt: ''
})
const draft = ref(newDraft())
const chosen = computed(() => options.value?.projects.filter(p => draft.value.codes.includes(p.code)) ?? [])
const needsPickup = computed(() => chosen.value.some(p => ['pickup','before_pickup_48h','before_pickup_24h'].includes(p.trigger)))
const needsReturn = computed(() => chosen.value.some(p => p.trigger === 'return'))
const requiresPickup = computed(() => chosen.value.some(p => ['pickup','before_pickup_24h'].includes(p.trigger)))
let requestKey = ''
let generation = 0

function open() {
  draft.value = newDraft()
  requestKey = crypto.randomUUID()
  visible.value = true
  void load()
}
async function load() {
  const current = ++generation
  loading.value = true
  error.value = ''
  options.value = undefined
  try {
    const result = props.partner
      ? { ...await requestPartner<Omit<Options,'partners'>>(partnerBase+'/order-options', props.partner.token), partners: [] }
      : await request<Options>('/admin/v1/handoff-services/order-options')
    if (current !== generation) return
    options.value = result
    for (const project of result.projects) {
      draft.value.stores[project.code] = result.stores.length === 1 ? result.stores[0].id : ''
    }
    if (!props.partner && !result.partners.length) draft.value.payerType = 'temporary'
  } catch (e) {
    if (e instanceof PartnerSessionExpired) { emit('expired'); return }
    if (current === generation) error.value = e instanceof Error ? e.message : '读取代录选项失败'
  } finally {
    if (current === generation) loading.value = false
  }
}

async function submit() {
  if (saving.value || !chosen.value.length) return
  const d = draft.value
  const plannedPickupAt = needsPickup.value && d.pickup ? new Date(d.pickup).toISOString() : undefined
  const plannedReturnAt = needsReturn.value ? new Date(d.drop).toISOString() : undefined
  if (plannedPickupAt && plannedReturnAt && plannedReturnAt < plannedPickupAt) {
    error.value = '还车时间不能早于交车时间'
    return
  }
  error.value = ''
  saving.value = true
  try {
    const payload = {
      requestKey, externalOrderNo: d.externalOrderNo, vehiclePlate: d.vehiclePlate,
      payer: props.partner ? undefined : d.payerType === 'partner' ? { type: 'partner', partnerId: d.partnerId } : { type: 'temporary', name: d.name, contact: d.contact },
    inventoryStartAt: d.inventoryStartAt ? new Date(d.inventoryStartAt).toISOString() : undefined,
    inventoryEndAt: d.inventoryEndAt ? new Date(d.inventoryEndAt).toISOString() : undefined,
      plannedPickupAt, plannedReturnAt,
      lines: chosen.value.map(p => ({ code: p.code, version: p.version, storeId: d.stores[p.code], agreedAt: !plannedPickupAt && p.trigger === 'before_pickup_48h' ? new Date(d.agreed[p.code]).toISOString() : undefined }))
    }
    if (props.partner) await requestPartner(partnerBase+'/orders', props.partner.token, payload)
    else await request('/admin/v1/handoff-services/orders', { method:'POST', body:JSON.stringify(payload) })
    visible.value = false
    ElMessage.success('外部服务单已创建')
    emit('created')
  } catch (e) {
    if (e instanceof PartnerSessionExpired) { emit('expired'); return }
    error.value = e instanceof Error ? e.message : '创建服务单失败'
  } finally {
    saving.value = false
  }
}
</script>
<style scoped>
fieldset { display: grid; gap: .8rem; margin: 0 0 1rem; border: 1px solid var(--el-border-color); border-radius: 6px; padding: 1rem; }
label { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
input:not([type="checkbox"]), select { flex: 1; min-width: 9rem; max-width: 100%; padding: .45rem; font: inherit; }
.project { display: grid; gap: .35rem; }
[role="alert"] { color: var(--el-color-danger); }
</style>

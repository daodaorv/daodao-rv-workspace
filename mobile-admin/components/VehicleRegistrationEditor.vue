<template>
  <view class="card">
    <button v-if="!draft" size="mini" :disabled="busy" @tap="edit">编辑车辆登记资料</button>
    <view v-else>
      <label>车牌<input v-model.trim="draft.licensePlate" maxlength="191" /></label>
      <label>运营证号<input v-model.trim="draft.operationCertificateNo" maxlength="500" /></label>
      <view>业务形态</view><checkbox-group @change="draft.businessForms = $event.detail.value"><label v-for="(label, key) in vehicleForms" :key="key"><checkbox :value="key" :checked="draft.businessForms.includes(key)" />{{ label }}</label></checkbox-group>
      <view>品牌型号：{{ draft.brand }} {{ draft.model }}</view>
      <input v-model.trim="brandKeyword" placeholder="品牌或型号" /><button size="mini" :disabled="busy" @tap="search('model', 1)">查询品牌型号</button>
      <picker :disabled="busy" :range="models" range-key="label" @change="selectModel"><view>选择品牌型号</view></picker>
      <button v-if="moreModels" size="mini" :disabled="busy" @tap="search('model', modelPage + 1)">更多型号</button>
      <picker :disabled="busy" :range="sources" range-key="label" :value="sourceIndex" @change="selectSource"><view>车辆来源：{{ sources[sourceIndex]?.label || '待核查' }}</view></picker>
      <view v-if="draft.sourceType !== 'self_operated'">
        <view>来源主体：{{ ownerLabel || '未登记' }}</view>
        <input v-model.trim="ownerKeyword" :placeholder="draft.sourceType === 'hosting' ? '车主完整手机号' : '来源方编号或名称'" /><button size="mini" :disabled="busy || !ownerKeyword" @tap="search('owner', 1)">查询来源方</button>
        <picker :disabled="busy" :range="owners" range-key="label" @change="selectOwner"><view>选择来源方</view></picker>
        <button v-if="moreOwners" size="mini" :disabled="busy" @tap="search('owner', ownerPage + 1)">更多来源方</button>
      </view>
      <button size="mini" :disabled="busy" @tap="save">保存登记资料</button><button size="mini" :disabled="busy" @tap="draft = null">取消编辑</button>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
  </view>
</template>
<script setup>
import { computed, ref } from 'vue'
import { request } from '../utils/api.js'
import { vehicleForms } from '../utils/vehicle-profile.mjs'
const props = defineProps({ vehicleId: { type: String, required: true } }), emit = defineEmits(['refresh'])
const draft = ref(null), busy = ref(false), error = ref('')
const models = ref([]), owners = ref([]), brandKeyword = ref(''), ownerKeyword = ref(''), ownerLabel = ref('')
const modelPage = ref(0), ownerPage = ref(0), moreModels = ref(false), moreOwners = ref(false)
const sources = [{ code: 'self_operated', label: '平台自营' }, { code: 'hosting', label: '托管车辆' }, { code: 'agency', label: '代理商供车' }, { code: 'partner', label: '合作商供车' }]
const sourceIndex = computed(() => sources.findIndex(item => item.code === draft.value?.sourceType))
let original, modelQuery, ownerQuery
const path = () => '/ops/v1/vehicles/' + encodeURIComponent(props.vehicleId) + '/registration'
async function edit() {
  if (busy.value) return
  busy.value = true; error.value = ''
  try {
    original = await request(path()); draft.value = { ...original, businessForms: [...original.businessForms] }; ownerLabel.value = original.sourceOwnerId ? '已关联来源主体' : ''
    models.value = []; owners.value = []; moreModels.value = false; moreOwners.value = false; brandKeyword.value = ''; ownerKeyword.value = ''
  } catch (cause) { error.value = cause.message || '车辆登记资料读取失败' } finally { busy.value = false }
}
function selectModel(event) { const row = models.value[Number(event.detail.value)]; if (row) Object.assign(draft.value, { brand: row.brand, model: row.model, brandModelProfileId: row.id }) }
function selectOwner(event) { const row = owners.value[Number(event.detail.value)]; if (row) { draft.value.sourceOwnerId = row.id; ownerLabel.value = row.label } }
function selectSource(event) {
  const type = sources[Number(event.detail.value)].code
  if (draft.value.sourceType === type) return
  draft.value.sourceType = type; draft.value.sourceOwnerId = null; ownerLabel.value = ''; owners.value = []; ownerKeyword.value = ''; moreOwners.value = false
}
async function search(kind, page) {
  if (busy.value) return
  busy.value = true; error.value = ''
  try {
    if (kind === 'model') {
      if (page === 1) { modelQuery = brandKeyword.value; models.value = []; moreModels.value = false }
      const result = await request('/ops/v1/brand-models', { data: { keyword: modelQuery, page, pageSize: 30 } })
      models.value.push(...result.items.filter(row => row.status === 'active').map(row => ({ ...row, label: `${row.brand} ${row.model}` }))); modelPage.value = page; moreModels.value = page < result.pagination.pages
      if (!models.value.length) error.value = '未找到已启用的品牌型号'
    } else {
      if (page === 1) { ownerQuery = ownerKeyword.value; owners.value = []; moreOwners.value = false }
      const result = await request('/ops/v1/vehicles/intake-source-owners', { data: { type: draft.value.sourceType, keyword: ownerQuery, page } })
      owners.value.push(...result.owners); ownerPage.value = page; moreOwners.value = result.hasMore
      if (!owners.value.length) error.value = '未找到符合条件的来源方'
    }
  } catch (cause) { error.value = cause.message || '查询失败' } finally { busy.value = false }
}
async function save() {
  if (busy.value) return
  const row = draft.value, data = { previousUpdatedAt: original.updatedAt }
  if (!row.businessForms.length) { error.value = '请至少选择一种业务形态'; return }
  for (const field of ['licensePlate', 'operationCertificateNo', 'brandModelProfileId']) if ((row[field] || null) !== original[field]) data[field] = row[field] || null
  if (JSON.stringify(row.businessForms) !== JSON.stringify(original.businessForms)) data.businessForms = row.businessForms
  if (row.sourceType !== original.sourceType || row.sourceOwnerId !== original.sourceOwnerId) {
    if (row.sourceType !== 'self_operated' && !row.sourceOwnerId) { error.value = '请查询并选择来源主体'; return }
    data.source = { type: row.sourceType, ownerId: row.sourceOwnerId }
  }
  if (Object.keys(data).length === 1) { draft.value = null; return }
  busy.value = true
  try { await request(path(), { method: 'PATCH', data }); emit('refresh') }
  catch (cause) { error.value = cause.message || '车辆登记资料保存失败'; if ([403,404,409].includes(cause.statusCode)) draft.value = null }
  finally { busy.value = false }
}
</script>

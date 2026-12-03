<template>
  <view class="card">
    <button class="action" size="mini" :disabled="busy" @tap="toggle">{{ opened ? '收起城市管理' : '城市管理' }}</button>
    <view v-if="opened">
      <button class="action" size="mini" :disabled="busy" @tap="edit(null)">新增城市</button>
      <view v-for="city in cities" :key="city.id">
        <text>{{ city.name }} · {{ city.storeCount }} 家门店</text>
        <button class="action" size="mini" :disabled="busy" @tap="emit('filter-city', city)">查看该市门店</button>
        <button class="action" size="mini" :disabled="busy" @tap="edit(city)">修改名称</button>
        <button class="action" size="mini" :disabled="busy" @tap="startStore(city)">在此建店</button>
        <button class="action" size="mini" :disabled="busy || city.storeCount > 0" @tap="remove(city)">删除城市</button>
      </view>
      <form v-if="storeDraft" class="store-form" @submit="saveStore">
        <view class="section-title">在{{ storeDraft.cityName }}新增门店</view>
        <label v-for="field in storeFields" :key="field.key">{{ field.label }}<input v-model.trim="storeDraft[field.key]" :maxlength="field.max" /></label>
        <picker :range="storeTypes" range-key="label" @change="setType(Number($event.detail.value))"><view>门店类型：{{ storeTypes[typeIndex].label }}</view></picker>
        <view v-if="typeIndex">
          <input v-model.trim="ownerKeyword" placeholder="合作方名称或编号" />
          <button class="action" size="mini" :disabled="busy" @tap="findOwners">查询合作方</button>
          <picker :range="owners" range-key="name" @change="ownerIndex = Number($event.detail.value)"><view>所属合作方：{{ owners[ownerIndex]?.name || '请选择' }}</view></picker>
        </view>
        <button class="action action-primary" size="mini" form-type="submit" :disabled="busy">确认建店</button><button class="action" size="mini" :disabled="busy" @tap="storeDraft = null">取消建店</button>
      </form>
      <view v-if="error">{{ error }}</view>
    </view>
  </view>
</template>
<script setup>
import { onUnmounted, ref, watch } from 'vue'
import { request, getSessionAccountId, requireSession } from '../../utils/api.js'
const emit = defineEmits(['changed', 'filter-city'])
const creating = defineModel('creating', { type: Boolean })
const opened = ref(false), busy = ref(false), error = ref(''), cities = ref([])
const path = '/ops/v1/stores/cities'
const storeFields = [
  { key: 'name', label: '门店名称', max: 80 }, { key: 'phone', label: '电话', max: 40 },
  { key: 'address', label: '地址', max: 200 }, { key: 'businessHours', label: '营业时间', max: 80 },
  { key: 'latitude', label: '纬度', max: 20 }, { key: 'longitude', label: '经度', max: 20 }
]
const storeTypes = [{ code: 'direct', label: '直营' }, { code: 'agency', label: '代理' }, { code: 'partner', label: '合作' }]
const storeDraft = ref(null), typeIndex = ref(0), ownerKeyword = ref(''), owners = ref([]), ownerIndex = ref(-1)
watch(() => opened.value && Boolean(storeDraft.value), value => { creating.value = value }, { flush: 'sync' })
onUnmounted(() => { creating.value = false })
function setType(index) {
  typeIndex.value = index; ownerIndex.value = -1; owners.value = []; ownerKeyword.value = ''
}
function startStore(city) {
  setType(0); storeDraft.value = { cityName: city.name, cityId: city.id }; error.value = ''
}
async function findOwners() {
  if (busy.value || !requireSession()) return
  const actor = getSessionAccountId(), type = storeTypes[typeIndex.value].code
  owners.value = []; ownerIndex.value = -1; busy.value = true; error.value = ''
  try {
    const result = await request('/ops/v1/stores/owner-partners', { data: { storeType: type, keyword: ownerKeyword.value, pageSize: 100 } })
    if (actor === getSessionAccountId() && type === storeTypes[typeIndex.value].code) {
      owners.value = result.items
      if (!owners.value.length) error.value = '没有找到符合条件的合作方'
    }
  } catch (cause) { if (actor === getSessionAccountId()) error.value = cause.message || '读取合作方失败' }
  finally { busy.value = false }
}
async function saveStore() {
  if (busy.value || !requireSession()) return
  const actor = getSessionAccountId(), { cityName, ...data } = storeDraft.value
  if (storeFields.some(field => !data[field.key])) { error.value = '请填写完整门店资料和经纬度'; return }
  data.latitude = Number(data.latitude); data.longitude = Number(data.longitude)
  if (!Number.isFinite(data.latitude) || Math.abs(data.latitude) > 90 || !Number.isFinite(data.longitude) || Math.abs(data.longitude) > 180) { error.value = '请填写有效的经纬度'; return }
  data.storeType = storeTypes[typeIndex.value].code
  data.ownerPartnerId = owners.value[ownerIndex.value]?.id || null
  if (typeIndex.value && !data.ownerPartnerId) { error.value = '请选择所属合作方'; return }
  busy.value = true; error.value = ''
  try {
    const result = await new Promise((resolve, reject) => uni.showModal({ title: '新增门店', content: '确定在' + cityName + '创建“' + data.name + '”吗？', success: resolve, fail: reject }))
    if (!result.confirm || actor !== getSessionAccountId()) return
    await request('/ops/v1/stores', { method: 'POST', data })
    if (actor === getSessionAccountId()) emit('changed')
  } catch (cause) { if (actor === getSessionAccountId()) error.value = cause.message || '新增门店失败' }
  finally { busy.value = false }
}
async function toggle() {
  opened.value = !opened.value
  if (!opened.value || !requireSession()) return
  const actor = getSessionAccountId()
  busy.value = true; error.value = ''; cities.value = []
  try {
    const result = await request(path)
    if (actor === getSessionAccountId()) cities.value = result.cities
  } catch (cause) { if (actor === getSessionAccountId()) error.value = cause.message || '城市读取失败' }
  finally { busy.value = false }
}
async function edit(city) {
  if (busy.value || !requireSession()) return
  const actor = getSessionAccountId()
  busy.value = true; error.value = ''
  try {
    const result = await new Promise((resolve, reject) => uni.showModal({ title: city ? '修改城市名称' : '新增城市', editable: true, content: city?.name || '', placeholderText: '请输入城市名称', success: resolve, fail: reject }))
    if (!result.confirm || actor !== getSessionAccountId()) return
    const name = result.content?.trim()
    if (!name || name.length > 80) { error.value = '城市名称须填写 1 至 80 字'; return }
    await request(city ? path + '/' + encodeURIComponent(city.id) : path, { method: city ? 'PATCH' : 'POST', data: { name } })
    if (actor === getSessionAccountId()) emit('changed')
  } catch (cause) { if (actor === getSessionAccountId()) error.value = cause.message || '保存城市失败' }
  finally { busy.value = false }
}
async function remove(city) {
  if (busy.value || !requireSession()) return
  const actor = getSessionAccountId()
  busy.value = true; error.value = ''
  try {
    const result = await new Promise((resolve, reject) => uni.showModal({ title: '删除城市', content: '确定删除“' + city.name + '”吗？', success: resolve, fail: reject }))
    if (!result.confirm || actor !== getSessionAccountId()) return
    await request(path + '/' + encodeURIComponent(city.id), { method: 'DELETE' })
    if (actor === getSessionAccountId()) emit('changed')
  } catch (cause) { if (actor === getSessionAccountId()) error.value = cause.message || '删除城市失败' }
  finally { busy.value = false }
}
</script>

<style scoped>
.card,
.store-form {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}
.action {
  align-self: flex-start;
}
.action-primary {
  width: 100%;
}
input,
textarea,
picker > view:not(.card) {
  box-sizing: border-box;
  width: 100%;
  min-height: 96rpx;
  padding: 16rpx 20rpx;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
  color: var(--dd-ink);
}
input:focus,
textarea:focus {
  border-color: var(--dd-action-primary);
}
.direction-b-screen .action.action-danger {
  color: var(--dd-danger);
  border-color: var(--dd-danger);
}
</style>

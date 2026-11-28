<template>
  <view>
    <view>适用对象</view>
    <view v-for="(name,index) in names" :key="index">{{ name }} <button size="mini" @tap="remove(index)">移除</button></view>
    <picker v-if="usesLocation" :range="places" range-key="name" @change="place = places[Number($event.detail.value)]"><view>{{ place?.name || (kind === 'replacement' ? '选择门店' : '选择城市') }}</view></picker>
    <template v-if="kind !== 'city_factor'">
      <input v-model="keyword" :placeholder="isVehicle ? '车辆名称或车牌' : '品牌或型号'" />
      <button size="mini" @tap="search">{{ isVehicle ? '搜索车辆' : '搜索品牌型号' }}</button>
      <picker v-if="options.length" :range="options" range-key="name" @change="option = options[Number($event.detail.value)]"><view>{{ option?.name || '请选择搜索结果' }}</view></picker>
      <button v-if="page < pages" size="mini" @tap="load(page + 1)">更多结果</button>
    </template>
    <button size="mini" @tap="add">添加适用对象</button>
    <view v-if="error" class="error">{{ error }}<button v-if="usesLocation && !places.length" size="mini" @tap="locations">重新加载城市和门店</button></view>
  </view>
</template>
<script setup>
import { computed, onMounted, ref } from 'vue'
import { request } from '../utils/api.js'
const props = defineProps({ kind: String, targets: Array, names: Array })
const emit = defineEmits(['change'])
const isVehicle = computed(() => props.kind === 'vehicle_add')
const usesLocation = computed(() => !isVehicle.value)
const places = ref([]), place = ref(null), options = ref([]), option = ref(null), keyword = ref(''), error = ref(''), page = ref(0), pages = ref(0)
let filter = '', sequence = 0
async function locations() {
  if (!usesLocation.value) return
  try { const data = await request('/ops/v1/vehicle-price-strategy/locations'); places.value = props.kind === 'replacement' ? data.stores : data.cities; error.value = '' }
  catch (cause) { error.value = cause.message }
}
onMounted(locations)
function search() { filter = keyword.value.trim(); page.value = 0; pages.value = 0; option.value = null; options.value = []; return load(1) }
async function load(next) {
  const current = ++sequence
  try {
    const vehicles = isVehicle.value
    const result = await request(vehicles ? '/ops/v1/vehicles' : '/ops/v1/brand-models', { data: { keyword: filter, page: next, pageSize: 30, ...(vehicles ? { businessForm: 'rental' } : {}) } })
    if (current !== sequence) return
    const items = vehicles ? result.vehicles.map(row => ({ id: row.id, name: `${row.name} · ${row.licensePlate || row.store.name}` })) : result.items.map(row => ({ id: row.id, name: `${row.brand} ${row.model}` }))
    options.value = [...new Map([...options.value, ...items].map(item => [item.id, item])).values()]; page.value = next; pages.value = result.pagination.pages
    error.value = options.value.length ? '' : '未找到匹配对象'
  } catch (cause) { if (current === sequence) error.value = cause.message }
}
function remove(index) { emit('change', props.targets.filter((_, i) => i !== index), props.names.filter((_, i) => i !== index)) }
function add() {
  const target = {}, labels = []
  if (usesLocation.value) {
    if (!place.value) { error.value = '请先选择城市或门店'; return }
    target[props.kind === 'replacement' ? 'storeId' : 'cityId'] = place.value.id; labels.push(place.value.name)
  }
  if (props.kind !== 'city_factor') {
    if (!option.value) { error.value = '请先选择车辆或品牌型号'; return }
    target[isVehicle.value ? 'vehicleId' : 'brandModelProfileId'] = option.value.id; labels.push(option.value.name)
  }
  if (props.targets.some(item => Object.keys(target).every(key => item[key] === target[key]))) { error.value = '该对象已在适用范围中'; return }
  emit('change', [...props.targets, target], [...props.names, labels.join(' · ')]); error.value = ''
}
</script>

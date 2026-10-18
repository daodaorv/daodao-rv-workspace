<template>
  <section class="partner-vehicles">
    <header class="page-header">
      <div>
        <h1>我的车辆</h1>
        <p>这里只展示当前账号所属合作方名下的车辆，不提供车辆录入、修改或经营分配操作。</p>
      </div>
      <button :disabled="loading" @click="load">刷新</button>
    </header>

    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <div class="summary" aria-label="车辆统计">
      <div><span>来源车辆</span><strong>{{ sourceVehicles.length }}</strong></div>
      <div><span>经营车辆</span><strong>{{ operatingVehicles.length }}</strong></div>
      <div><span>车辆总数</span><strong>{{ items.length }}</strong></div>
    </div>

    <div class="table-wrap" :aria-busy="loading">
      <table>
        <caption class="sr-only">本人车辆列表</caption>
        <thead><tr><th>车辆名称</th><th>车牌号</th><th>车辆来源</th><th>本人关系</th><th>经营门店</th><th>车辆状态</th><th>经营分成</th></tr></thead>
        <tbody>
          <tr v-for="item in items" :key="item.id">
            <td>{{ item.name }}</td>
            <td>{{ item.licensePlate || '未登记' }}</td>
            <td>{{ sourceLabels[item.sourceType] || item.sourceType }}</td>
            <td>{{ item.relationTypes.map(type => type === 'source' ? '来源车辆' : '经营车辆').join('、') }}</td>
            <td>{{ item.storeName || '未分配门店' }}</td>
            <td>{{ statusLabels[item.status] || item.status }}</td>
            <td>{{ item.relationTypes.includes('operating') ? basisLabel(item.basisPoints) : '—' }}</td>
          </tr>
          <tr v-if="!items.length"><td colspan="7">{{ loading ? '正在加载…' : '暂无名下车辆' }}</td></tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { listMyVehicles, type MyVehicle } from '../../api/partner-vehicles'

const items = ref<MyVehicle[]>([])
const loading = ref(false)
const error = ref('')
const sourceLabels: Record<string, string> = { self_operated: '平台自营', partner: '合作商', agency: '代理商', hosting: '托管车主' }
const statusLabels: Record<string, string> = { available: '可租', rented: '已出租', maintenance: '维保中', inactive: '停用', pending: '待启用' }
const sourceVehicles = computed(() => items.value.filter(item => item.relationTypes.includes('source')))
const operatingVehicles = computed(() => items.value.filter(item => item.relationTypes.includes('operating')))
function basisLabel(value: number | null | undefined) { return value == null ? '按经营协议结算' : `${(value / 100).toFixed(2)}%` }
async function load() {
  loading.value = true
  error.value = ''
  try { items.value = (await listMyVehicles()).items } catch (e) { error.value = e instanceof Error ? e.message : '车辆列表加载失败'; items.value = [] } finally { loading.value = false }
}
onMounted(() => { void load() })
</script>

<style scoped>
.partner-vehicles { display: grid; gap: 18px; color: #253248; }
.page-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
h1 { margin: 0 0 8px; font-size: 24px; } .page-header p { margin: 0; color: #637087; }
button { font: inherit; border: 1px solid #bfcadb; border-radius: 6px; padding: 8px 12px; cursor: pointer; background: white; color: #235cb8; } button:disabled { opacity: .55; cursor: not-allowed; }
.summary { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border: 1px solid #dce2eb; border-radius: 8px; background: white; }
.summary div { display: grid; gap: 8px; padding: 18px; border-right: 1px solid #e8edf3; } .summary div:last-child { border-right: 0; }
.summary span { color: #637087; font-size: 13px; } .summary strong { font-size: 24px; }
.table-wrap { overflow-x: auto; background: white; border: 1px solid #dce2eb; border-radius: 8px; } table { width: 100%; border-collapse: collapse; text-align: left; font-size: 14px; } th, td { padding: 14px; border-bottom: 1px solid #e8edf3; min-width: 100px; } th { background: #f4f7fb; }
.error { color: #b42318; } .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip: rect(0, 0, 0, 0); }
@media (max-width: 700px) { .page-header { display: grid; } .summary { grid-template-columns: 1fr; } .summary div { border-right: 0; border-bottom: 1px solid #e8edf3; } .summary div:last-child { border-bottom: 0; } }
</style>

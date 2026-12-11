<template>
  <el-button @click="open">停车记录</el-button>
  <el-dialog v-model="visible" append-to-body title="停车记录" width="min(640px, 95vw)">
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <p v-if="loading" role="status">正在读取停车记录…</p>
    <template v-else-if="loaded">
      <p v-if="!intervals.length">暂无入场记录</p>
      <article v-for="item in intervals" :key="item.id">
        <strong>{{ item.exitedAt ? '已出场' : '停车中' }} · {{ item.billable ? '收费停车' : '免费停车' }}</strong>
        <p>入场 {{ time(item.enteredAt) }}<span v-if="item.exitedAt"> 出场 {{ time(item.exitedAt) }}（{{ item.exitReason === 'pickup' ? '实际发车' : '自行离场' }}）</span></p>
        <p>{{ item.exitedAt ? '停车金额' : '当前预估' }} <span v-if="item.storeCents != null">门店 ¥{{ money(item.storeCents) }}</span> <span v-if="item.externalCents != null"> 对外 ¥{{ money(item.externalCents) }}</span></p>
        <template v-if="!item.exitedAt">
          <el-button :disabled="busy" @click="quote(item)">刷新报价</el-button>
          <template v-if="canExecute">
            <label>出场原因
              <select v-model="reason" :disabled="busy"><option value="departure">自行离场</option><option value="pickup">实际发车</option></select>
            </label>
            <el-button :disabled="busy" @click="exit(item)">确认出场</el-button>
          </template>
        </template>
      </article>
      <fieldset v-if="canExecute && !intervals.some(item => !item.exitedAt)" :disabled="busy">
        <legend>实际入场</legend>
        <label><input type="checkbox" v-model="billable"> 收取停车费</label>
        <label v-if="billable">停车项目
          <select v-model="selected"><option value="" disabled>请选择日价项目</option><option v-for="p in projects" :key="key(p)" :value="key(p)">{{ p.name }}（版本 {{ p.version }}）</option></select>
        </label>
        <el-button :disabled="busy || (billable && !selected)" type="primary" @click="entry">确认入场</el-button>
      </fieldset>
    </template>
    <template #footer><el-button :disabled="busy || loading" @click="open">刷新记录</el-button><el-button @click="visible=false">关闭</el-button></template>
  </el-dialog>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { request } from '@/api/http'
import { fetchWorkspace } from '@/api/auth'
import { useAuthStore } from '@/stores/auth'

interface Interval {
  id:string; enteredAt:string; exitedAt:string|null; exitReason:string|null
  billable:boolean; storeCents?:number; externalCents?:number
}
interface Project { code:string; version:number; name:string }
const props = defineProps<{orderId:string}>()
const emit = defineEmits<{changed:[]}>()
const auth = useAuthStore()
const visible = ref(false), loading = ref(false), loaded = ref(false), busy = ref(false)
const error = ref(''), canExecute = ref(false), billable = ref(false), selected = ref('')
const reason = ref<'pickup'|'departure'>('departure')
const intervals = ref<Interval[]>([]), projects = ref<Project[]>([])
const base = '/admin/v1/handoff-services'
const orderBase = () => base + '/orders/' + encodeURIComponent(props.orderId)
const time = (value:string) => new Date(value).toLocaleString('zh-CN', {hour12:false})
const money = (cents:number) => (cents/100).toFixed(2)
const key = (project:Project) => project.code + '/' + project.version
let lastCommand = '', requestKey = ''

async function open() {
  visible.value = true
  loading.value = true
  loaded.value = false
  canExecute.value = false
  error.value = ''
  try {
    intervals.value = await request<Interval[]>(orderBase() + '/parking')
    loaded.value = true
    if (auth.hasPermission('handoff.orders.execute')) {
      const workspace = await fetchWorkspace()
      if (workspace.currentStoreId) {
        canExecute.value = true
        if (!intervals.value.some(item => !item.exitedAt)) {
          projects.value = (await request<{projects:Project[]}>(orderBase() + '/parking-projects')).projects
          if (!projects.value.some(p => key(p) === selected.value)) selected.value = ''
        }
      }
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : '读取停车记录失败'
  } finally {
    loading.value = false
  }
}

async function command(path:string, data:Record<string,unknown>) {
  if (busy.value) return
  const signature = path + JSON.stringify(data)
  if (lastCommand !== signature) {
    requestKey = crypto.randomUUID()
    lastCommand = signature
  }
  busy.value = true
  error.value = ''
  try {
    const row = await request<Interval>(path, {method:'POST',body:JSON.stringify({...data,requestKey})})
    intervals.value = [row, ...intervals.value.filter(item => item.id !== row.id)]
    lastCommand = ''
    billable.value = false
    selected.value = ''
    emit('changed')
    await open()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '停车操作失败'
  } finally {
    busy.value = false
  }
}
function entry() {
  const p = projects.value.find(project => key(project) === selected.value)
  if (billable.value && !p) return
  return command(orderBase() + '/parking-entry', billable.value && p ? {billable:true,project:{code:p.code,version:p.version}} : {billable:false})
}
function exit(item:Interval) {
  return command(base + '/parking/' + encodeURIComponent(item.id) + '/exit', {reason:reason.value})
}
async function quote(item:Interval) {
  busy.value = true
  error.value = ''
  try {
    const result = await request<Interval>(base + '/parking/' + encodeURIComponent(item.id) + '/quote')
    intervals.value = intervals.value.map(row => row.id === result.id ? result : row)
  } catch(e) {
    error.value = e instanceof Error ? e.message : '读取停车报价失败'
  } finally {
    busy.value = false
  }
}
</script>
<style scoped>
article, fieldset { margin: 1rem 0; padding: 1rem; border: 1px solid var(--el-border-color); border-radius: 6px; }
fieldset { display: grid; gap: .8rem; }
</style>

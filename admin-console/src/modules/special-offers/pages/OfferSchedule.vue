<template>
  <section v-loading="loading" class="schedule">
    <header>
      <div>
        <h3>{{ offer.vehicle.name }} · {{ offer.route.from }} → {{ offer.route.to }}</h3>
        <p v-if="schedule">当前门店：{{ schedule.storeName }} 车辆状态：{{ schedule.status }}</p>
      </div>
      <el-radio-group v-model="mode" aria-label="排期范围">
        <el-radio-button value="all">全部排期</el-radio-button>
        <el-radio-button value="offer">本套餐订单</el-radio-button>
      </el-radio-group>
      <el-button :disabled="loading" @click="load">刷新排期</el-button>
    </header>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-alert v-if="offer.saleReason" :title="offer.saleReason" type="warning" :closable="false"/>
    <el-table v-if="schedule" :data="rows" empty-text="此范围内暂无排期记录">
      <el-table-column label="类型 / 状态" min-width="160">
        <template #default="{row}">{{ row.kind }} · {{ row.status }}</template>
      </el-table-column>
      <el-table-column label="开始（北京时间）" min-width="160">
        <template #default="{row}">{{ stamp(row.start) }}</template>
      </el-table-column>
      <el-table-column label="结束（北京时间）" min-width="160">
        <template #default="{row}">
          {{ stamp(row.end) }}
          <div v-if="row.dueAt">截止 {{ stamp(row.dueAt) }}</div>
        </template>
      </el-table-column>
      <el-table-column label="起始门店 → 预计到达门店" min-width="240">
        <template #default="{row}">{{ row.from || '待确认' }} → {{ row.to || '待确认' }}</template>
      </el-table-column>
      <el-table-column label="原订单与异常处理" min-width="195">
        <template #default="{row}">
          <el-button v-if="row.orderId" link type="primary" @click="emit('order',row.orderId)">{{ row.orderNo || '查看订单' }}</el-button>
          <span v-else>无关联订单</span>
        </template>
      </el-table-column>
    </el-table>
  </section>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElAlert, ElButton, ElRadioButton, ElRadioGroup, ElTable, ElTableColumn } from 'element-plus'
import { fetchSpecialOfferSchedule } from '@/api/special-offers'
import type { AdminSpecialOfferRecord, OfferSchedule } from '@/api/types/special-offers'
const props = defineProps<{offer:AdminSpecialOfferRecord}>()
const emit = defineEmits<{order:[id:string]}>()
const mode = defineModel<'all'|'offer'>({default:'all'})
const loading=ref(false)
const error=ref('')
const schedule=ref<OfferSchedule>()
const rows=computed(()=>schedule.value?.items.filter(row=> mode.value==='all' || (row.orderId && row.offerId===props.offer.id)) ?? [])
const formatter=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai', year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
function stamp(value:string|null) {
  return value && Number.isFinite(Date.parse(value)) ? formatter.format(new Date(value)) : '待确认'
}
let requestId=0
async function load() {
  const sequence=++requestId
  loading.value=true
  error.value=''
  schedule.value=undefined
  try {
    const data=await fetchSpecialOfferSchedule(props.offer.id)
    if (sequence===requestId) schedule.value=data
  } catch(e) {
    if (sequence===requestId) error.value=e instanceof Error ? e.message : '排期读取失败，请重试'
  } finally { if(sequence===requestId) loading.value=false }
}
watch([()=>props.offer.id,()=>props.offer.vehicle.id],load,{immediate:true})
</script>
<style scoped>
.schedule{padding:18px;border:1px solid var(--dd-line);background:var(--dd-surface);border-radius:var(--dd-radius-lg)}
header{display:flex;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:16px}
header>div:first-child{margin-right:auto}
h3,p{margin:6px 0}
p{color:var(--dd-text-secondary)}
</style>

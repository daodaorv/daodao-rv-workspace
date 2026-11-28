<template>
  <view class="card">
    <picker :range="years" :value="index" @change="changeYear"><view>节假日参考：{{ years[index] }} 年</view></picker>
    <button size="mini" :disabled="busy" @tap="fetchCalendar(false)">查看假期与补班</button>
    <button v-if="canSync" size="mini" :disabled="busy" @tap="fetchCalendar(true)">手动同步节假日</button>
    <view v-if="status">{{ status }}</view>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-for="range in ranges" :key="range.startDate">
      <view>{{ range.name }} · {{ range.kind === 'holiday' ? '放假' : '补班' }} · {{ range.startDate }} 至 {{ range.endDate }}</view>
      <button v-if="range.kind === 'holiday'" size="mini" @tap="$emit('choose', range)">添加到时段系数</button>
    </view>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { request } from '../utils/api.js'
import { groupHolidayRanges } from '../utils/price-time-ranges.mjs'
defineEmits(['choose'])
defineProps({ canSync: Boolean })
const currentYear = new Date().getFullYear()
const years = [currentYear, currentYear + 1, currentYear + 2]
const index = ref(0), ranges = ref([]), status = ref(''), error = ref(''), busy = ref(false)
let version = 0
function changeYear(event) { index.value = Number(event.detail.value); return fetchCalendar(false) }
async function fetchCalendar(sync) {
  const current = ++version, year = years[index.value]
  busy.value = true; ranges.value = []; status.value = ''; error.value = ''
  try {
    if (sync) await request('/ops/v1/holidays/sync?year=' + year, { method: 'POST' })
    const calendar = await request('/v1/holidays', { data: { startDate: `${year}-01-01`, endDate: `${year}-12-31` } })
    if (current !== version) return
    ranges.value = groupHolidayRanges(calendar.days)
    const state = calendar.yearStatuses.find(item => item.year === year)
    status.value = state?.fetchedAt ? `最近同步：${state.fetchedAt.slice(0, 10)}` : '该年份暂无已同步数据'
  } catch (cause) { if (current === version) error.value = cause.message }
  finally { if (current === version) busy.value = false }
}
</script>

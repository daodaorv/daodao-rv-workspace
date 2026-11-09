<template>
  <div v-if="startDate && endDate && specialDays.length" class="holiday-range-hint" aria-live="polite">
      <span>区间内：</span>
      <span v-for="day in specialDays" :key="day.date" class="holiday-range-hint__day">
        {{ day.date.slice(5) }} {{ holidayDayLabel(day) }}
      </span>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { fetchHolidayCalendar, holidayDayLabel, type HolidayDay } from '@/api/holidays'

const props = defineProps<{ startDate: string; endDate: string }>()
const days = ref<HolidayDay[]>([])
let requestVersion = 0
const specialDays = computed(() => days.value.filter((day) => day.kind === 'holiday' || day.kind === 'makeup_workday'))

watch(() => [props.startDate, props.endDate] as const, async ([startDate, endDate]) => {
  const version = ++requestVersion
  days.value = []
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) || startDate > endDate) return
  try {
    const result = await fetchHolidayCalendar(startDate, endDate)
    if (version === requestVersion) days.value = result.days
  } catch {
    if (version === requestVersion) days.value = []
  }
}, { immediate: true })
</script>

<style scoped>
.holiday-range-hint { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 2px 0 14px; color: #606266; font-size: 12px; }
.holiday-range-hint__day { padding: 3px 7px; border-radius: 4px; background: #fff3e8; color: #a54b00; }
</style>

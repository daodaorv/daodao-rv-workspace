<template>
  <u-popup
    :show="show"
    mode="bottom"
    :closeable="false"
    :z-index="11000"
    :safe-area-inset-bottom="true"
    :safe-area-inset-top="true"
    @close="close"
  >
    <view class="rent-date-picker">
      <view class="popup-header">
        <text class="header-action header-action--muted" @tap="close">取消</text>
        <text class="popup-title">{{ titleText }}</text>
        <text class="header-action header-action--confirm" @tap="confirm">确定</text>
      </view>

      <view class="picker-body">
        <view class="calendar-header">
          <view class="date-info">
            <text class="date-info__label">{{ pickupLabelText }}</text>
            <text class="date-info__value" :class="{ placeholder: !tempPickupDate }">
              {{ formatDate(tempPickupDate) || '请选择日期' }}
            </text>
          </view>

          <view v-if="duration > 0" class="duration-info">
            <text class="duration-tag">共 {{ duration }} {{ durationUnitText }}</text>
          </view>

          <view class="date-info date-info--right">
            <text class="date-info__label">{{ returnLabelText }}</text>
            <text class="date-info__value" :class="{ placeholder: !tempReturnDate }">
              {{ formatDate(tempReturnDate) || '请选择日期' }}
            </text>
          </view>
        </view>

        <view v-if="holidayNotice" class="holiday-notice">
          <text>{{ holidayNotice }}</text>
          <text class="holiday-notice__refresh" @tap.stop="loadHolidayDays">刷新</text>
        </view>

        <scroll-view scroll-y class="calendar-scroll">
          <view class="calendar-container">
            <view v-for="month in calendarData" :key="`${month.year}-${month.month}`" class="month-block">
              <view class="month-title">
                <text>{{ month.year }}年 {{ month.month }}月</text>
              </view>

              <view class="weekdays">
                <text v-for="weekday in weekdays" :key="weekday" class="weekday">{{ weekday }}</text>
              </view>

              <view class="days-grid">
                <view
                  v-for="(day, index) in month.days"
                  :key="`${month.year}-${month.month}-${index}`"
                  class="day-cell"
                  :class="{
                    empty: !day.date,
                    disabled: day.disabled,
                    selected: isSelected(day),
                    start: isStartDate(day),
                    end: isEndDate(day),
                    'in-range': isInRange(day)
                  }"
                  @tap="onDayClick(day)"
                >
                  <view v-if="day.date" class="day-content">
                    <text class="day-number">{{ day.day }}</text>
                    <text v-if="holidayDayLabel(holidayDays[day.date])" class="day-holiday" :class="{ 'day-holiday--makeup': holidayDays[day.date]?.kind === 'makeup_workday' }">{{ holidayDayLabel(holidayDays[day.date]) }}</text>
                    <text v-if="isStartDate(day)" class="day-tag">{{ pickupLabelText }}</text>
                    <text v-else-if="isEndDate(day)" class="day-tag">{{ returnLabelText }}</text>
                  </view>
                </view>
              </view>
            </view>
          </view>
        </scroll-view>

        <view v-if="props.showTimeSelection" class="time-section">
          <view class="time-header">
            <text class="time-header__title">{{ pickupTimeTitle }}</text>
            <text class="time-header__desc">{{ returnTimeDesc }}</text>
          </view>

          <scroll-view scroll-x class="time-scroll" :show-scrollbar="false">
            <view class="time-list">
              <view
                v-for="time in timeList"
                :key="time"
                class="time-chip"
                :class="{ active: tempTime === time }"
                @tap="onTimeClick(time)"
              >
                <text class="time-chip__text">{{ time }}</text>
                <u-icon v-if="tempTime === time" name="checkbox-mark" size="12" color="#FFFFFF" />
              </view>
            </view>
          </scroll-view>
        </view>
      </view>
    </view>
  </u-popup>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import dayjs from 'dayjs'
import { logger } from '@/utils/logger'
import { getHolidayCalendar } from '@/api/holiday'
import { holidayDayLabel, holidayDayMap, type HolidayDay } from '@/utils/holiday'

interface DayCell {
  date: string
  day: number | string
  disabled?: boolean
}

interface MonthData {
  year: number
  month: number
  days: DayCell[]
}

interface Props {
  disabledDates?: string[] | null
  titleText?: string
  pickupLabel?: string
  returnLabel?: string
  showTimeSelection?: boolean
  defaultTime?: string
  durationUnit?: string
}

const props = withDefaults(defineProps<Props>(), {
  disabledDates: () => [],
  titleText: '选择取还车时间',
  pickupLabel: '取车',
  returnLabel: '还车',
  showTimeSelection: true,
  defaultTime: '10:00',
  durationUnit: '天'
})

const emit = defineEmits<{
  (
    event: 'confirm',
    data: {
      pickupDate: string
      returnDate: string
      time: string
      pickupTime: string
      returnTime: string
    }
  ): void
}>()

const weekdays = ['日', '一', '二', '三', '四', '五', '六']
const show = ref(false)
const calendarData = ref<MonthData[]>([])
const holidayDays = ref<Record<string, HolidayDay>>({})
const holidayNotice = ref('')
let holidayRequestVersion = 0
const timeList = ref<string[]>([])

const tempPickupDate = ref('')
const tempReturnDate = ref('')
const tempTime = ref('')

const safeDisabledDates = computed(() =>
  Array.isArray(props.disabledDates)
    ? props.disabledDates.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : []
)

const disabledDateSet = computed(() => new Set(safeDisabledDates.value))
const titleText = computed(() => props.titleText?.trim() || '选择取还车时间')
const pickupLabelText = computed(() => props.pickupLabel?.trim() || '取车')
const returnLabelText = computed(() => props.returnLabel?.trim() || '还车')
const durationUnitText = computed(() => props.durationUnit?.trim() || '天')
const pickupTimeTitle = computed(() => `${pickupLabelText.value}时间`)
const returnTimeDesc = computed(() => `${returnLabelText.value}时间将自动同步`)

const duration = computed(() => {
  if (!tempPickupDate.value || !tempReturnDate.value) {
    return 0
  }

  const start = dayjs(tempPickupDate.value)
  const end = dayjs(tempReturnDate.value)
  return end.diff(start, 'day')
})

function initCalendar() {
  const today = dayjs()
  const months: MonthData[] = []

  for (let monthIndex = 0; monthIndex < 18; monthIndex += 1) {
    const current = today.add(monthIndex, 'month')
    const year = current.year()
    const month = current.month() + 1
    const daysInMonth = current.daysInMonth()
    const firstDayOfWeek = current.startOf('month').day()
    const days: DayCell[] = []

    for (let blankIndex = 0; blankIndex < firstDayOfWeek; blankIndex += 1) {
      days.push({ date: '', day: '' })
    }

    for (let dayNumber = 1; dayNumber <= daysInMonth; dayNumber += 1) {
      const dateObject = current.date(dayNumber)
      const dateText = dateObject.format('YYYY-MM-DD')

      days.push({
        date: dateText,
        day: dayNumber,
        disabled: dateObject.isBefore(today, 'day') || disabledDateSet.value.has(dateText)
      })
    }

    months.push({ year, month, days })
  }

  calendarData.value = months
}

function initTimeList() {
  const times: string[] = []
  for (let hour = 9; hour <= 18; hour += 1) {
    times.push(`${hour.toString().padStart(2, '0')}:00`)
  }
  timeList.value = times
}

async function loadHolidayDays() {
  const version = ++holidayRequestVersion
  const dates = calendarData.value.flatMap((month) => month.days.map((day) => day.date)).filter(Boolean)
  if (!dates.length) return
  try {
    const calendar = await getHolidayCalendar(dates[0], dates[dates.length - 1])
    if (version !== holidayRequestVersion) return
    holidayDays.value = holidayDayMap(calendar.days)
    const nextHoliday = calendar.days.find((day) => day.kind === 'holiday' && day.date >= dayjs().format('YYYY-MM-DD'))
    holidayNotice.value = nextHoliday ? `近期节假日：${dayjs(nextHoliday.date).format('M月D日')} ${nextHoliday.holidayName || '放假'}` : ''
  } catch (error) {
    if (version !== holidayRequestVersion) return
    holidayDays.value = {}
    holidayNotice.value = ''
    logger.error('加载节假日信息失败', error)
  }
}

function formatDate(date: string) {
  return date ? dayjs(date).format('MM月D日') : ''
}

function isSelected(day: DayCell) {
  return Boolean(day.date) && (day.date === tempPickupDate.value || day.date === tempReturnDate.value)
}

function isStartDate(day: DayCell) {
  return Boolean(day.date) && day.date === tempPickupDate.value
}

function isEndDate(day: DayCell) {
  return Boolean(day.date) && day.date === tempReturnDate.value
}

function isInRange(day: DayCell) {
  return Boolean(tempPickupDate.value && tempReturnDate.value && day.date) &&
    day.date > tempPickupDate.value &&
    day.date < tempReturnDate.value
}

function onDayClick(day: DayCell) {
  if (!day.date || day.disabled) {
    return
  }

  if (!tempPickupDate.value || (tempPickupDate.value && tempReturnDate.value)) {
    tempPickupDate.value = day.date
    tempReturnDate.value = ''
    return
  }

  if (day.date < tempPickupDate.value) {
    tempReturnDate.value = tempPickupDate.value
    tempPickupDate.value = day.date
    return
  }

  if (day.date === tempPickupDate.value) {
    uni.showToast({
      title: `至少 1 ${durationUnitText.value}`,
      icon: 'none'
    })
    return
  }

  tempReturnDate.value = day.date
}

function onTimeClick(time: string) {
  tempTime.value = time
}

function open(pickupDate?: string, returnDate?: string, time?: string) {
  logger.debug('RentDatePicker open 被调用', { pickupDate, returnDate, time })
  tempPickupDate.value = pickupDate || ''
  tempReturnDate.value = returnDate || ''
  tempTime.value = time || props.defaultTime
  show.value = true
  initCalendar()
  void loadHolidayDays()
}

function close() {
  show.value = false
}

function confirm() {
  if (!tempPickupDate.value) {
    uni.showToast({
      title: `请选择${pickupLabelText.value}日期`,
      icon: 'none'
    })
    return
  }

  if (!tempReturnDate.value) {
    uni.showToast({
      title: `请选择${returnLabelText.value}日期`,
      icon: 'none'
    })
    return
  }

  if (props.showTimeSelection && !tempTime.value) {
    uni.showToast({
      title: `请选择${pickupLabelText.value}时间`,
      icon: 'none'
    })
    return
  }

  const resolvedTime = tempTime.value || props.defaultTime

  emit('confirm', {
    pickupDate: tempPickupDate.value,
    returnDate: tempReturnDate.value,
    time: resolvedTime,
    pickupTime: resolvedTime,
    returnTime: resolvedTime
  })

  close()
}

watch(
  () => safeDisabledDates.value,
  () => {
    initCalendar()
  },
  { deep: true }
)

onMounted(() => {
  initCalendar()
  initTimeList()
})

defineExpose({
  open,
  close
})
</script>

<style scoped lang="scss">
.rent-date-picker {
  display: flex;
  flex-direction: column;
  max-height: 78vh;
  overflow: hidden;
  background: #ffffff;
  border-radius: 32rpx 32rpx 0 0;
  padding-bottom: env(safe-area-inset-bottom);
}

.popup-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 28rpx 32rpx;
  border-bottom: 1rpx solid #f2f3f5;
}

.popup-title {
  flex: 1;
  text-align: center;
  font-size: 32rpx;
  font-weight: 700;
  color: #1d2129;
}

.header-action {
  min-width: 88rpx;
  font-size: 28rpx;
}

.header-action--muted {
  color: #86909c;
}

.header-action--confirm {
  text-align: right;
  color: $uni-color-primary;
  font-weight: 700;
}

.picker-body {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  overflow: hidden;
}

.calendar-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 24rpx 32rpx;
  border-bottom: 1rpx solid #f2f3f5;
}

.date-info {
  display: flex;
  flex-direction: column;
}

.date-info--right {
  align-items: flex-end;
  text-align: right;
}

.date-info__label {
  margin-bottom: 8rpx;
  font-size: 24rpx;
  color: #86909c;
}

.date-info__value {
  font-size: 32rpx;
  font-weight: 700;
  color: #1d2129;
}

.date-info__value.placeholder {
  color: #c9cdd4;
  font-weight: 500;
}

.duration-tag {
  padding: 6rpx 18rpx;
  border-radius: 999rpx;
  background: #fff7e8;
  color: $uni-color-primary;
  font-size: 24rpx;
  font-weight: 600;
}

.calendar-scroll {
  flex: none;
  width: 100%;
  height: 46vh;
  min-height: 520rpx;
  max-height: 760rpx;
}

.calendar-container {
  padding: 0 32rpx 24rpx;
}

.holiday-notice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  padding: 10rpx 32rpx;
  color: #ad6800;
  font-size: 22rpx;
}

.holiday-notice__refresh {
  flex-shrink: 0;
  color: #ff9f29;
}

.month-block {
  margin-bottom: 36rpx;
}

.month-title {
  padding: 28rpx 0;
  text-align: center;
  font-size: 30rpx;
  font-weight: 700;
  color: #1d2129;
}

.weekdays,
.days-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
}

.weekdays {
  margin-bottom: 16rpx;
}

.weekday {
  text-align: center;
  font-size: 24rpx;
  color: #86909c;
}

.days-grid {
  gap: 16rpx 0;
}

.day-cell {
  display: flex;
  min-height: 104rpx;
  align-items: center;
  justify-content: center;
  position: relative;
}

.day-cell.empty {
  pointer-events: none;
}

.day-cell.disabled {
  opacity: 0.3;
}

.day-cell.in-range {
  background: rgba(255, 159, 41, 0.12);
}

.day-cell.selected {
  background: $uni-color-primary;
  color: #ffffff;
}

.day-cell.selected.start {
  border-top-left-radius: 999rpx;
  border-bottom-left-radius: 999rpx;
}

.day-cell.selected.end {
  border-top-right-radius: 999rpx;
  border-bottom-right-radius: 999rpx;
}

.day-cell.selected:not(.in-range):not(.start):not(.end) {
  border-radius: 999rpx;
}

.day-content {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.day-number {
  font-size: 28rpx;
  font-weight: 600;
}

.day-tag {
  margin-top: 4rpx;
  font-size: 20rpx;
}

.day-holiday {
  max-width: 100%;
  margin-top: 2rpx;
  overflow: hidden;
  color: #d46b08;
  font-size: 18rpx;
  line-height: 22rpx;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.day-holiday--makeup {
  color: #2872a8;
}

.day-cell.selected .day-holiday {
  color: #ffffff;
}

.time-section {
  border-top: 1rpx solid #f2f3f5;
  background: #ffffff;
  padding: 24rpx 32rpx 28rpx;
}

.time-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  margin-bottom: 18rpx;
}

.time-header__title {
  font-size: 28rpx;
  font-weight: 700;
  color: #1d2129;
}

.time-header__desc {
  font-size: 24rpx;
  color: #86909c;
}

.time-scroll {
  width: 100%;
  white-space: nowrap;
}

.time-list {
  display: flex;
  gap: 16rpx;
  padding-right: 32rpx;
}

.time-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8rpx;
  min-width: 128rpx;
  height: 80rpx;
  padding: 0 20rpx;
  border: 1rpx solid #e5e6eb;
  border-radius: 18rpx;
  background: #ffffff;
}

.time-chip.active {
  border-color: $uni-color-primary;
  background: $uni-color-primary;
  box-shadow: 0 8rpx 20rpx rgba(255, 159, 41, 0.18);
}

.time-chip__text {
  font-size: 26rpx;
  color: #1d2129;
  font-weight: 500;
}

.time-chip.active .time-chip__text {
  color: #ffffff;
}
</style>

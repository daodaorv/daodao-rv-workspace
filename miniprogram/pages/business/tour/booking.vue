<template>
  <scroll-view scroll-y class="page">
    <view class="panel">
      <view class="title">{{ tour.title }}</view>
      <view class="meta-row">
        <text>{{ tour.duration }}天{{ tour.duration - 1 }}晚</text>
        <text>出发日期：{{ batch.departureDate || '--' }}</text>
      </view>
      <view class="meta-row">
        <text>目的地：{{ tour.destination || '--' }}</text>
        <text>当前余位：{{ remainingSeats }}</text>
      </view>
    </view>

    <view class="panel">
      <view class="section-title">出行人数</view>
      <view class="stepper-row">
        <text>成人</text>
        <view class="stepper">
          <button class="step-btn" @tap="updateAdults(-1)" :disabled="form.adults <= 1">-</button>
          <text class="step-value">{{ form.adults }}</text>
          <button class="step-btn" @tap="updateAdults(1)" :disabled="form.adults + form.children >= remainingSeats">+</button>
        </view>
      </view>
      <view class="stepper-row">
        <text>儿童</text>
        <view class="stepper">
          <button class="step-btn" @tap="updateChildren(-1)" :disabled="form.children <= 0">-</button>
          <text class="step-value">{{ form.children }}</text>
          <button class="step-btn" @tap="updateChildren(1)" :disabled="form.adults + form.children >= remainingSeats">+</button>
        </view>
      </view>
      <text class="helper-text">旅游 MVP 当前统一使用基础出行险，报价与下单都以真实后端返回为准。</text>
    </view>

    <view class="panel">
      <view class="section-title">联系人信息</view>
      <input v-model="form.contactName" class="input" placeholder="联系人姓名" />
      <input v-model="form.contactPhone" class="input" type="number" maxlength="11" placeholder="联系人手机号" />
      <input v-model="form.idCard" class="input" maxlength="18" placeholder="身份证号" />
      <input v-model="form.emergencyContact" class="input" placeholder="紧急联系人" />
      <input
        v-model="form.emergencyPhone"
        class="input"
        type="number"
        maxlength="11"
        placeholder="紧急联系人手机号"
      />
      <textarea v-model="form.remark" class="textarea" maxlength="200" placeholder="备注（选填）" />
    </view>

    <view class="panel">
      <view class="section-title">报价明细</view>
      <view v-if="pricing.loading" class="helper-text">正在计算最新价格...</view>
      <view v-else class="price-list">
        <view class="price-row">
          <text>成人费用</text>
          <text>¥{{ pricing.quote.adultFee }}</text>
        </view>
        <view class="price-row">
          <text>儿童费用</text>
          <text>¥{{ pricing.quote.childFee }}</text>
        </view>
        <view class="price-row">
          <text>基础出行险</text>
          <text>¥{{ pricing.quote.insuranceFee }}</text>
        </view>
        <view class="divider" />
        <view class="price-row total">
          <text>应付金额</text>
          <text>¥{{ pricing.quote.totalPrice }}</text>
        </view>
      </view>
      <view v-if="pricing.error" class="error-text">{{ pricing.error }}</view>
    </view>

    <view class="panel" v-if="tour.bookingNotices.length > 0">
      <view class="section-title">预订须知</view>
      <view v-for="(item, index) in tour.bookingNotices" :key="`${index}-${item}`" class="notice-item">
        {{ index + 1 }}. {{ item }}
      </view>
      <label class="agreement">
        <checkbox :checked="agreed" color="#ff9f29" @tap.stop="toggleAgreement" />
        <text>我已阅读并同意本线路预订须知</text>
      </label>
    </view>

    <view class="bottom-space" />
    <view class="bottom-bar">
      <view>
        <text class="total-label">应付金额</text>
        <text class="total-price">¥{{ pricing.quote.totalPrice }}</text>
      </view>
      <button class="submit-btn" :loading="submitting" @tap="submitBooking">提交预订</button>
    </view>
  </scroll-view>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import {
  calculateTourPrice,
  checkTourAvailability,
  createTourBooking,
  getTourDetail,
  type TourBookingResponse
} from '@/api/tour'
import { buildRedirectUrl, isLoggedIn, requireLogin } from '@/utils/auth'
import { logger } from '@/utils/logger'
import { buildTourOrderCache, getTourOrderCacheKey } from '@/utils/tour'

const tourId = ref('')
const batchId = ref('')
const redirectUrl = ref('/pages/business/tour/booking')
const submitting = ref(false)
const agreed = ref(false)

const tour = reactive({
  id: '',
  title: '',
  destination: '',
  duration: 0,
  bookingNotices: [] as string[],
  pricePerPerson: 0,
  childPrice: 0
})

const batch = reactive({
  id: '',
  departureDate: '',
  currentPeople: 0,
  maxPeople: 0
})

const form = reactive({
  adults: 1,
  children: 0,
  contactName: '',
  contactPhone: '',
  idCard: '',
  emergencyContact: '',
  emergencyPhone: '',
  remark: ''
})

const pricing = reactive({
  loading: false,
  error: '',
  quote: {
    adultFee: 0,
    childFee: 0,
    insuranceFee: 0,
    totalPrice: 0
  }
})

const remainingSeats = ref(0)

const updateAdults = (delta: number) => {
  form.adults = Math.max(1, form.adults + delta)
}

const updateChildren = (delta: number) => {
  form.children = Math.max(0, form.children + delta)
}

const toggleAgreement = () => {
  agreed.value = !agreed.value
}

const loadBookingContext = async () => {
  uni.showLoading({ title: '加载中...' })
  try {
    const response = await getTourDetail(tourId.value)
    if (response.code !== 0 || !response.data) {
      throw new Error(response.message || '加载旅游线路失败')
    }

    const detail = response.data
    const selectedBatch = detail.batches.find((item) => item.id === batchId.value)

    if (!selectedBatch) {
      throw new Error('未找到指定团期')
    }

    tour.id = detail.id
    tour.title = detail.title
    tour.destination = detail.destination
    tour.duration = detail.duration
    tour.bookingNotices = detail.bookingNotices || []
    tour.pricePerPerson = detail.pricePerPerson
    tour.childPrice = detail.childPrice

    batch.id = selectedBatch.id
    batch.departureDate = selectedBatch.departureDate
    batch.currentPeople = selectedBatch.currentPeople
    batch.maxPeople = selectedBatch.maxPeople
    remainingSeats.value = Math.max(0, selectedBatch.maxPeople - selectedBatch.currentPeople)
  } catch (error) {
    logger.error('加载旅游预订上下文失败', error)
    uni.showToast({
      title: error instanceof Error ? error.message : '加载预订数据失败',
      icon: 'none'
    })
  } finally {
    uni.hideLoading()
  }
}

const refreshPricing = async () => {
  if (!tourId.value || !batchId.value) {
    return
  }

  pricing.loading = true
  pricing.error = ''

  try {
    const availabilityResponse = await checkTourAvailability({
      tourId: tourId.value,
      batchId: batchId.value,
      people: form.adults + form.children
    })

    if (availabilityResponse.code === 0 && availabilityResponse.data) {
      remainingSeats.value = availabilityResponse.data.remainingSeats
    }

    const priceResponse = await calculateTourPrice({
      tourId: tourId.value,
      batchId: batchId.value,
      adults: form.adults,
      children: form.children
    })

    if (priceResponse.code !== 0 || !priceResponse.data) {
      throw new Error(priceResponse.message || '计算价格失败')
    }

    pricing.quote = {
      adultFee: priceResponse.data.adultFee,
      childFee: priceResponse.data.childFee,
      insuranceFee: priceResponse.data.insuranceFee,
      totalPrice: priceResponse.data.totalPrice
    }
  } catch (error) {
    logger.error('刷新旅游报价失败', error)
    pricing.error = error instanceof Error ? error.message : '计算价格失败'
  } finally {
    pricing.loading = false
  }
}

const validateForm = () => {
  if (!agreed.value) {
    return '请先勾选预订须知'
  }

  if (!/^1[3-9]\\d{9}$/.test(form.contactPhone)) {
    return '请输入正确的联系人手机号'
  }

  if (!/^1[3-9]\\d{9}$/.test(form.emergencyPhone)) {
    return '请输入正确的紧急联系人手机号'
  }

  if (!form.contactName.trim() || !form.idCard.trim() || !form.emergencyContact.trim()) {
    return '请完整填写联系人信息'
  }

  if (form.adults + form.children > remainingSeats.value) {
    return '当前团期余位不足'
  }

  return ''
}

const cacheOrder = (result: TourBookingResponse) => {
  const startDate = new Date(`${batch.departureDate}T09:00:00`)
  const endDate = new Date(startDate)
  endDate.setDate(endDate.getDate() + Math.max(tour.duration - 1, 0))
  endDate.setHours(18, 0, 0, 0)

  uni.setStorageSync(
    getTourOrderCacheKey(result.orderNo),
    buildTourOrderCache({
      orderId: result.orderId,
      orderNo: result.orderNo,
      amount: result.totalPrice,
      tourId: tour.id,
      tourTitle: tour.title,
      batchId: batch.id,
      batchDate: batch.departureDate,
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString()
    })
  )
}

const submitBooking = async () => {
  if (!isLoggedIn()) {
    requireLogin(redirectUrl.value)
    return
  }

  const validationMessage = validateForm()
  if (validationMessage) {
    uni.showToast({
      title: validationMessage,
      icon: 'none'
    })
    return
  }

  submitting.value = true
  uni.showLoading({ title: '提交中...' })

  try {
    const response = await createTourBooking({
      tourId: tourId.value,
      batchId: batchId.value,
      adults: form.adults,
      children: form.children,
      contactName: form.contactName.trim(),
      contactPhone: form.contactPhone,
      idCard: form.idCard.trim(),
      emergencyContact: form.emergencyContact.trim(),
      emergencyPhone: form.emergencyPhone,
      remark: form.remark.trim(),
      insurancePlanId: 'basic',
      insurancePlanName: '基础出行险'
    })

    if (response.code !== 0 || !response.data) {
      throw new Error(response.message || '创建旅游订单失败')
    }

    cacheOrder(response.data)
    uni.redirectTo({
      url: `/pages/order/pay?orderNo=${response.data.orderNo}&amount=${response.data.totalPrice}&orderType=tour`
    })
  } catch (error) {
    logger.error('提交旅游预订失败', error)
    uni.showToast({
      title: error instanceof Error ? error.message : '提交旅游预订失败',
      icon: 'none'
    })
  } finally {
    uni.hideLoading()
    submitting.value = false
  }
}

watch(
  () => [form.adults, form.children, batchId.value],
  () => {
    void refreshPricing()
  }
)

onLoad((options: Record<string, string>) => {
  tourId.value = options.tourId || ''
  batchId.value = options.batchId || ''
  redirectUrl.value = buildRedirectUrl('/pages/business/tour/booking', options || {})

  if (!tourId.value || !batchId.value) {
    uni.showToast({
      title: '缺少旅游预订参数',
      icon: 'none'
    })
    return
  }

  void loadBookingContext()
  void refreshPricing()
})
</script>

<style scoped lang="scss">
.page {
  min-height: 100vh;
  background: #f5f7fb;
}

.panel {
  margin: 24rpx;
  padding: 28rpx;
  border-radius: 24rpx;
  background: #ffffff;
  box-shadow: 0 12rpx 36rpx rgba(15, 23, 42, 0.08);
}

.title,
.section-title,
.total-price {
  color: #1d2129;
}

.title {
  font-size: 34rpx;
  font-weight: 700;
}

.section-title {
  margin-bottom: 20rpx;
  font-size: 30rpx;
  font-weight: 600;
}

.meta-row,
.price-row,
.stepper-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  margin-top: 16rpx;
  color: #4e5969;
  font-size: 24rpx;
}

.input,
.textarea {
  display: block;
  width: auto;
  margin-top: 16rpx;
  padding: 20rpx 22rpx;
  border-radius: 16rpx;
  background: #f7f8fa;
}

.textarea {
  min-height: 180rpx;
}

.stepper {
  display: flex;
  align-items: center;
  gap: 16rpx;
}

.step-btn {
  width: 72rpx;
  min-width: 72rpx;
  height: 72rpx;
  border-radius: 50%;
  background: #fff7e8;
  color: #ad6800;
  line-height: 72rpx;
  padding: 0;
}

.step-value {
  min-width: 40rpx;
  text-align: center;
}

.helper-text,
.notice-item {
  color: #4e5969;
  font-size: 24rpx;
  line-height: 1.6;
}

.helper-text {
  margin-top: 20rpx;
}

.price-list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.divider {
  height: 1rpx;
  background: #e5e6eb;
}

.price-row.total,
.total-price {
  font-size: 32rpx;
  font-weight: 700;
  color: #ff7d00;
}

.error-text {
  margin-top: 16rpx;
  color: #d03050;
  font-size: 24rpx;
}

.agreement {
  display: flex;
  align-items: center;
  gap: 12rpx;
  margin-top: 24rpx;
  color: #4e5969;
  font-size: 24rpx;
}

.bottom-space {
  height: 140rpx;
}

.bottom-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20rpx 24rpx calc(20rpx + env(safe-area-inset-bottom));
  background: #ffffff;
  box-shadow: 0 -8rpx 24rpx rgba(15, 23, 42, 0.08);
}

.total-label {
  display: block;
  color: #4e5969;
  font-size: 24rpx;
}

.submit-btn {
  min-width: 220rpx;
  border-radius: 999rpx;
  background: #ff9f29;
  color: #ffffff;
}
</style>

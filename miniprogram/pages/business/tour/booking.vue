<template>
  <view>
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
      <text class="helper-text">报价和下单均以真实后端计算为准，保险与附加服务只表达订单费用和运营准备，不代表外部承保或供应商履约已完成。</text>
    </view>

    <view class="panel">
      <view class="section-title">出行保险</view>
      <view class="option-list">
        <view
          v-for="(plan, index) in insurancePlans"
          :key="plan.id"
          class="option-card"
          :class="{ active: selectedInsurance === index }"
          @tap="selectInsurance(index)"
        >
          <view class="option-row">
            <view><text>{{ plan.name }}</text><FeeDescriptionButton :fee="plan" @open="activeFee = $event" /></view>
            <text>+¥{{ plan.price }}/人</text>
          </view>
        </view>
      </view>
    </view>

    <view class="panel">
      <view class="section-title">附加服务</view>
      <view class="option-list">
        <view
          v-for="(service, index) in additionalServices"
          :key="service.id"
          class="option-card"
          :class="{ active: service.selected }"
          @tap="toggleService(index)"
        >
          <view class="option-row">
            <view><text>{{ service.name }}</text><FeeDescriptionButton :fee="service" @open="activeFee = $event" /></view>
            <text>+¥{{ service.price }}{{ service.perPerson ? '/人' : '/单' }}</text>
          </view>
        </view>
      </view>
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
          <text>{{ selectedInsurancePlan.name }}</text>
          <text>¥{{ pricing.quote.insuranceFee }}</text>
        </view>
        <view class="price-row" v-if="pricing.quote.servicesFee > 0">
          <text>附加服务</text>
          <text>¥{{ pricing.quote.servicesFee }}</text>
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
        <checkbox :checked="agreed" color="#FF8A1F" @tap.stop="toggleAgreement" />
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
  <FeeDescriptionPopup :fee="activeFee" @close="activeFee = null" />
  </view>
</template>

<script setup lang="ts">
import FeeDescriptionButton from '@/components/business/FeeDescriptionButton.vue'
import FeeDescriptionPopup from '@/components/business/FeeDescriptionPopup.vue'
import type { FeeDescription } from '@/utils/fee-description'

import { computed, reactive, ref, watch } from 'vue'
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

const activeFee = ref<FeeDescription | null>(null)

const tourId = ref('')
const batchId = ref('')
const idempotencyKey = ref('')
const channelCode = ref('')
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
  childPrice: 0,
  fees: [] as Array<{ id: string; name: string; description: string; descriptionContent?: unknown; feeType: string; pricingUnit: string; price: number; excludeFromCommission: boolean }>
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

const insurancePlans = computed(() => tour.fees
  .filter((fee) => fee.feeType === 'insurance_fee'))

const selectedInsurance = ref(0)

const selectedInsurancePlan = computed(() => insurancePlans.value[selectedInsurance.value] || insurancePlans.value[0] || { id: '', name: '不购买保险', price: 0, description: '' })

const additionalServices = ref<Array<{ id: string; name: string; price: number; description: string; descriptionContent?: unknown; perPerson: boolean; selected: boolean }>>([])

const selectedAdditionalServices = computed(() =>
  additionalServices.value
    .filter((service) => service.selected)
    .map((service) => ({
      id: service.id,
      name: service.name,
      quantity: service.perPerson ? form.adults + form.children : 1,
      perPerson: service.perPerson,
      price: service.price
    }))
)

const pricing = reactive({
  loading: false,
  error: '',
  quote: {
    adultFee: 0,
    childFee: 0,
    insuranceFee: 0,
    servicesFee: 0,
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

const selectInsurance = (index: number) => {
  if (index < 0 || index >= insurancePlans.value.length) {
    return
  }
  selectedInsurance.value = index
  void refreshPricing()
}

const toggleService = (index: number) => {
  if (index < 0 || index >= additionalServices.value.length) {
    return
  }
  additionalServices.value[index].selected = !additionalServices.value[index].selected
  void refreshPricing()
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
    tour.fees = detail.fees || []

    additionalServices.value = tour.fees
      .filter((fee) => fee.feeType === 'services_fee')
      .map((fee) => ({ id: fee.id, name: fee.name, price: fee.price, description: fee.description, descriptionContent: fee.descriptionContent, perPerson: fee.pricingUnit === 'per_person' || fee.pricingUnit === 'per_child', selected: false }))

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
      people: form.adults + form.children,
      serviceDate: batch.departureDate,
      adults: form.adults,
      children: form.children
    })

    if (availabilityResponse.code === 0 && availabilityResponse.data) {
      remainingSeats.value = availabilityResponse.data.remainingSeats
    }

    const priceResponse = await calculateTourPrice({
      tourId: tourId.value,
      batchId: batchId.value,
      adults: form.adults,
      children: form.children,
      serviceDate: batch.departureDate,
      insurancePlanId: selectedInsurancePlan.value.id,
      insurancePlanName: selectedInsurancePlan.value.name,
      additionalServices: selectedAdditionalServices.value,
      channelCode: channelCode.value || undefined
    })

    if (priceResponse.code !== 0 || !priceResponse.data) {
      throw new Error(priceResponse.message || '计算价格失败')
    }

    pricing.quote = {
      adultFee: priceResponse.data.adultFee,
      childFee: priceResponse.data.childFee,
      insuranceFee: priceResponse.data.insuranceFee,
      servicesFee: priceResponse.data.servicesFee,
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
    if (!idempotencyKey.value) {
      idempotencyKey.value = `tour-${tourId.value}-${batchId.value}-${Date.now()}`
    }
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
      insurancePlanId: selectedInsurancePlan.value.id,
      insurancePlanName: selectedInsurancePlan.value.name,
      additionalServices: selectedAdditionalServices.value,
      channelCode: channelCode.value || undefined,
      serviceDate: batch.departureDate,
      amountSnapshot: pricing.quote.totalPrice,
      idempotencyKey: idempotencyKey.value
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

onLoad((options = {}) => {
  tourId.value = options.tourId || ''
  batchId.value = options.batchId || ''
  channelCode.value = typeof options.channelCode === 'string' ? options.channelCode.trim() : ''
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
  background: $uni-bg-color;
}

.panel {
  margin: 24rpx;
  padding: 28rpx;
  border: 1px solid $uni-border-color;
  border-radius: $uni-radius-lg;
  background: $uni-bg-color-card;
  box-shadow: $uni-shadow-card;
}

.title,
.section-title,
.total-price {
  color: $uni-text-color;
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
  color: $uni-text-color-secondary;
  font-size: 24rpx;
}

.input,
.textarea {
  display: block;
  width: auto;
  margin-top: 16rpx;
  padding: 20rpx 22rpx;
  border-radius: 16rpx;
  background: $uni-bg-color-grey;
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
  background: $dd-teal-50;
  color: $uni-color-secondary;
  line-height: 72rpx;
  padding: 0;
}

.step-value {
  min-width: 40rpx;
  text-align: center;
}

.helper-text,
.notice-item {
  color: $uni-text-color-secondary;
  font-size: 24rpx;
  line-height: 1.6;
}

.helper-text {
  margin-top: 20rpx;
}

.option-list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.option-card {
  padding: 20rpx;
  border: 2rpx solid $uni-border-color;
  border-radius: 16rpx;
  background: $uni-bg-color-card;
}

.option-card.active {
  border-color: $uni-color-primary;
  background: #fff7e8;
}

.option-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  color: $uni-text-color;
  font-size: 26rpx;
}

.price-list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.divider {
  height: 1rpx;
  background: $uni-border-color;
}

.price-row.total,
.total-price {
  font-size: 32rpx;
  font-weight: 700;
  color: #ff7d00;
}

.error-text {
  margin-top: 16rpx;
  color: $uni-color-error;
  font-size: 24rpx;
}

.agreement {
  display: flex;
  align-items: center;
  gap: 12rpx;
  margin-top: 24rpx;
  color: $uni-text-color-secondary;
  font-size: 24rpx;
}

.bottom-space {
  height: calc(136rpx + env(safe-area-inset-bottom));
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
  background: $uni-bg-color-card;
  box-shadow: 0 -8rpx 24rpx rgba(15, 23, 42, 0.08);
}

.total-label {
  display: block;
  color: $uni-text-color-secondary;
  font-size: 24rpx;
}

.submit-btn {
  min-width: 220rpx;
  min-height: 88rpx;
  line-height: 88rpx;
  margin: 0;
  border-radius: $uni-radius-btn;
  background: $uni-color-primary;
  color: var(--dd-action-primary-text);

  &::after {
    border: none;
  }
}
.submit-btn:not([disabled]):hover,
.submit-btn:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}
</style>

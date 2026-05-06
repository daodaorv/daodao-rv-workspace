<template>
  <view class="self-use">
    <view class="info-card">
      <text class="vehicle-name">{{ vehicle.name }}</text>
      <text class="plate">{{ vehicle.plateNumber }}</text>
    </view>

    <view class="form">
      <view class="form-item">
        <text class="label">取车门店</text>
        <text class="value">{{ pickupStoreDisplay }}</text>
      </view>

      <view class="form-item switch-item">
        <text class="label">异地还车</text>
        <switch :checked="isDifferentLocation" color="#FF9F29" @change="handleDifferentLocationChange" />
      </view>

      <view v-if="isDifferentLocation" class="different-block">
        <view class="form-item">
          <text class="label">还车城市</text>
          <picker mode="selector" :range="returnCityOptions" range-key="name" @change="onReturnCityChange">
            <view class="picker">{{ returnCityName || '请选择城市' }}</view>
          </picker>
        </view>
        <view class="form-item">
          <text class="label">还车门店</text>
          <picker
            :disabled="availableReturnStores.length === 0"
            mode="selector"
            :range="availableReturnStores"
            range-key="name"
            @change="onReturnStoreChange"
          >
            <view class="picker">{{ form.returnStoreName || '请选择门店' }}</view>
          </picker>
        </view>
      </view>

      <view class="form-item" @tap="openDatePicker">
        <text class="label">取车时间</text>
        <view class="picker">{{ pickupTimeDisplay }}</view>
      </view>
      <view class="form-item" @tap="openDatePicker">
        <text class="label">还车时间</text>
        <view class="picker">{{ returnTimeDisplay }}</view>
      </view>
    </view>

    <view class="insurance-section">
      <view class="section-title">选择保险方案</view>
      <view class="insurance-list">
        <view
          v-for="(plan, index) in insurancePlans"
          :key="index"
          class="insurance-item"
          :class="{ active: selectedInsurance === index }"
          @tap="selectInsurance(index)"
        >
          <view class="insurance-select">
            <view class="radio" :class="{ checked: selectedInsurance === index }">
              <view v-if="selectedInsurance === index" class="radio-inner" />
            </view>
          </view>
          <view class="insurance-main">
            <view class="insurance-name-box">
              <text class="insurance-name">{{ plan.name }}</text>
              <text class="insurance-price">+¥{{ plan.price }}/天</text>
            </view>
            <text class="insurance-desc">{{ plan.description }}</text>
          </view>
        </view>
      </view>
    </view>

    <view class="fee-section">
      <view class="section-title">费用明细</view>
      <view class="fee-item">
        <text>租金</text>
        <text class="free">¥0</text>
      </view>
      <view class="fee-item">
        <text>门店服务费</text>
        <text>¥{{ fees.serviceFee }}</text>
      </view>
      <view class="fee-item">
        <text>保险费</text>
        <text>¥{{ fees.insuranceFee }}</text>
      </view>
      <view class="fee-item">
        <text>异地还车费</text>
        <text>¥{{ fees.returnFee }}</text>
      </view>
      <view class="fee-total">
        <text>合计</text>
        <text class="total">¥{{ totalFee }}</text>
      </view>
    </view>

    <button class="submit-btn" @click="submit">提交申请</button>

    <RentDatePicker
      ref="rentDatePicker"
      :disabled-dates="disabledDatesForPicker"
      @confirm="handleDateConfirm"
    />
  </view>
</template>

<script>
import dayjs from 'dayjs'
import RentDatePicker from '@/components/business/RentDatePicker.vue'
import { applySelfUse, getStoreList, getVehicleDetail } from '@/api/hosting'
import { buildSelfUseApplicationPayload, validateSelfUseApplicationForm } from '@/utils/hosting'
import { logger } from '@/utils/logger'

const FREE_DISTANCE_KM = 30
const RETURN_FEE_RATE = 4
const MIN_RETURN_FEE = 200
const INSURANCE_PLAN_CODES = ['basic', 'standard', 'comprehensive']

function navigateBackWithDelay(delay = 1500) {
  setTimeout(() => {
    uni.navigateBack()
  }, delay)
}

export default {
  components: { RentDatePicker },
  data() {
    return {
      vehicle: {
        id: '',
        name: '大通V90',
        plateNumber: '京A·12345',
        defaultStoreId: ''
      },
      stores: [],
      cityOptions: [],
      blockedRanges: [],
      isDifferentLocation: false,
      insurancePlans: [
        {
          name: '基础险',
          price: 50,
          description: '第三者责任险，保障第三方人身和财产损失'
        },
        {
          name: '标准险',
          price: 100,
          description: '基础险 + 车辆损失险（80%赔付），更全面的保障'
        },
        {
          name: '全险',
          price: 150,
          description: '标准险 + 车辆损失险（100%赔付）+ 驾意险，无忧出行'
        }
      ],
      selectedInsurance: 0,
      form: {
        pickupStoreId: '',
        pickupStoreName: '',
        pickupCityId: '',
        pickupCityName: '',
        returnCityId: '',
        returnCityName: '',
        returnStoreId: '',
        returnStoreName: '',
        pickupDate: '',
        returnDate: '',
        pickupTime: '10:00',
        returnTime: '10:00'
      },
      fees: {
        serviceFee: 300,
        insuranceFee: 0,
        returnFee: 0
      }
    }
  },
  computed: {
    totalFee() {
      return this.fees.serviceFee + this.fees.insuranceFee + this.fees.returnFee
    },
    rentalDays() {
      if (!this.form.pickupDate || !this.form.returnDate) {
        return 0
      }

      const pickupAt = dayjs(`${this.form.pickupDate} ${this.form.pickupTime}`)
      const returnAt = dayjs(`${this.form.returnDate} ${this.form.returnTime}`)
      if (!pickupAt.isValid() || !returnAt.isValid() || !returnAt.isAfter(pickupAt)) {
        return 0
      }

      const durationHours = returnAt.diff(pickupAt, 'hour', true)
      return Math.max(1, Math.ceil(durationHours / 24))
    },
    pickupStoreDisplay() {
      if (!this.form.pickupStoreName) {
        return '加载中'
      }

      return `${this.form.pickupCityName} · ${this.form.pickupStoreName}`
    },
    returnCityOptions() {
      return this.cityOptions
    },
    availableReturnStores() {
      if (!this.form.returnCityId) {
        return []
      }

      const city = this.cityOptions.find((item) => item.id === this.form.returnCityId)
      return city ? city.stores : []
    },
    returnCityName() {
      return this.form.returnCityName
    },
    pickupTimeDisplay() {
      return this.formatDateTime(this.form.pickupDate, this.form.pickupTime)
    },
    returnTimeDisplay() {
      return this.formatDateTime(this.form.returnDate, this.form.returnTime)
    },
    disabledDatesForPicker() {
      const dates = []
      this.blockedRanges.forEach((range) => {
        let current = dayjs(range.start)
        const end = dayjs(range.end)

        while (current.isBefore(end) || current.isSame(end, 'day')) {
          dates.push(current.format('YYYY-MM-DD'))
          current = current.add(1, 'day')
        }
      })
      return dates
    }
  },
  onLoad(options) {
    this.initPage(options)
  },
  methods: {
    async initPage(options) {
      if (!options?.vehicleId) {
        uni.showToast({ title: '车辆参数错误', icon: 'none' })
        navigateBackWithDelay()
        return
      }

      await Promise.all([this.loadStores(), this.loadVehicleDetail(options.vehicleId)])
      this.initDefaultForm()
      this.calculateInsuranceFee()
    },
    async loadStores() {
      try {
        const list = await getStoreList()
        this.stores = list.map((store) => {
          const cityName = store.cityName || this.extractCityName(store)
          return {
            ...store,
            cityId: store.cityId,
            cityName
          }
        })
        this.cityOptions = this.buildCityOptions(this.stores)
      } catch (error) {
        logger.error('加载门店列表失败:', error)
        uni.showToast({ title: '门店加载失败', icon: 'none' })
      }
    },
    async loadVehicleDetail(vehicleId) {
      try {
        const targetVehicleId = vehicleId || this.vehicle.id
        if (!targetVehicleId) {
          throw new Error('missing hosting vehicle id')
        }

        const detail = await getVehicleDetail(targetVehicleId)
        this.vehicle = {
          ...this.vehicle,
          ...detail,
          plateNumber: detail.plate || detail.plateNumber || this.vehicle.plateNumber
        }
        this.blockedRanges = Array.isArray(detail.blockedRanges) ? detail.blockedRanges : []
        if (detail.defaultStoreId) {
          this.form.pickupStoreId = detail.defaultStoreId
        }
      } catch (error) {
        logger.error('加载车辆详情失败:', error)
        this.blockedRanges = []
        uni.showToast({ title: '车辆详情加载失败', icon: 'none' })
        navigateBackWithDelay()
      }
    },
    initDefaultForm() {
      const pickupStore = this.getStoreById(this.form.pickupStoreId) || this.stores[0]
      if (pickupStore) {
        this.form.pickupStoreId = pickupStore.id
        this.form.pickupStoreName = pickupStore.name
        this.form.pickupCityId = pickupStore.cityId
        this.form.pickupCityName = pickupStore.cityName
        this.form.returnCityId = pickupStore.cityId
        this.form.returnCityName = pickupStore.cityName
        this.form.returnStoreId = pickupStore.id
        this.form.returnStoreName = pickupStore.name
      }

      if (!this.form.pickupDate || !this.form.returnDate) {
        const pickup = dayjs().add(1, 'day')
        const dropoff = pickup.add(2, 'day')
        this.form.pickupDate = pickup.format('YYYY-MM-DD')
        this.form.returnDate = dropoff.format('YYYY-MM-DD')
      }
    },
    extractCityName(store) {
      const fromAddress = store.address?.match(/([\u4e00-\u9fa5]+?)市/)
      if (fromAddress && fromAddress[1]) {
        return fromAddress[1]
      }

      const match = store.name?.match(/^([\u4e00-\u9fa5]{2})/)
      return match ? match[1] : '本地'
    },
    buildCityOptions(stores) {
      const map = new Map()
      stores.forEach((store) => {
        if (!map.has(store.cityId)) {
          map.set(store.cityId, {
            id: store.cityId,
            name: store.cityName,
            stores: []
          })
        }
        map.get(store.cityId).stores.push(store)
      })
      return Array.from(map.values())
    },
    getStoreById(storeId) {
      return this.stores.find((store) => String(store.id) === String(storeId))
    },
    handleDifferentLocationChange(e) {
      this.isDifferentLocation = e.detail.value
      if (!this.isDifferentLocation) {
        this.form.returnCityId = this.form.pickupCityId
        this.form.returnCityName = this.form.pickupCityName
        this.form.returnStoreId = this.form.pickupStoreId
        this.form.returnStoreName = this.form.pickupStoreName
        this.fees.returnFee = 0
      }
    },
    selectInsurance(index) {
      this.selectedInsurance = index
      this.calculateInsuranceFee()
    },
    calculateInsuranceFee() {
      const days = this.rentalDays
      this.fees.insuranceFee = days > 0 ? this.insurancePlans[this.selectedInsurance].price * days : 0
    },
    onReturnCityChange(e) {
      const index = Number(e.detail.value)
      const city = this.returnCityOptions[index]
      if (!city) {
        return
      }

      this.form.returnCityId = city.id
      this.form.returnCityName = city.name
      this.form.returnStoreId = ''
      this.form.returnStoreName = ''
      this.fees.returnFee = 0
    },
    onReturnStoreChange(e) {
      const index = Number(e.detail.value)
      const store = this.availableReturnStores[index]
      if (!store) {
        return
      }

      const oldFee = this.fees.returnFee
      this.form.returnStoreId = store.id
      this.form.returnStoreName = store.name
      this.calculateReturnFee()

      if (this.fees.returnFee !== oldFee) {
        const message =
          this.fees.returnFee > 0 ? `异地还车费用：¥${this.fees.returnFee}` : '该门店无需异地还车费'
        uni.showToast({
          title: message,
          icon: 'none',
          duration: 2000
        })
      }
    },
    calculateReturnFee() {
      if (!this.isDifferentLocation) {
        this.fees.returnFee = 0
        return
      }

      const pickupStore = this.getStoreById(this.form.pickupStoreId)
      const returnStore = this.getStoreById(this.form.returnStoreId)
      if (!pickupStore || !returnStore || pickupStore.id === returnStore.id) {
        this.fees.returnFee = 0
        return
      }

      const distance = this.calculateDistanceKm(pickupStore, returnStore)
      const extraDistance = Math.max(0, distance - FREE_DISTANCE_KM)
      if (extraDistance <= 0) {
        this.fees.returnFee = 0
        return
      }

      this.fees.returnFee = Math.max(MIN_RETURN_FEE, Math.round(extraDistance * RETURN_FEE_RATE))
    },
    calculateDistanceKm(start, end) {
      const toRad = (value) => (value * Math.PI) / 180
      const radius = 6371
      const dLat = toRad(end.latitude - start.latitude)
      const dLon = toRad(end.longitude - start.longitude)
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(start.latitude)) *
          Math.cos(toRad(end.latitude)) *
          Math.sin(dLon / 2) *
          Math.sin(dLon / 2)
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
      return Math.round(radius * c * 10) / 10
    },
    openDatePicker() {
      this.$refs.rentDatePicker?.open(this.form.pickupDate, this.form.returnDate, this.form.pickupTime)
    },
    handleDateConfirm(data) {
      this.form.pickupDate = data.pickupDate
      this.form.returnDate = data.returnDate
      this.form.pickupTime = data.time
      this.form.returnTime = data.time
      this.calculateInsuranceFee()
    },
    formatDateTime(date, time) {
      if (!date) {
        return '请选择'
      }

      return `${dayjs(date).format('YYYY年MM月DD日')} ${time}`
    },
    async submit() {
      if (!this.vehicle.id) {
        uni.showToast({ title: '车辆信息加载中', icon: 'none' })
        return
      }

      const effectiveReturnStoreId = this.isDifferentLocation ? this.form.returnStoreId : this.form.pickupStoreId
      const form = {
        vehicleId: this.vehicle.id,
        pickupStoreId: this.form.pickupStoreId,
        returnStoreId: effectiveReturnStoreId,
        pickupDate: this.form.pickupDate,
        pickupTime: this.form.pickupTime,
        returnDate: this.form.returnDate,
        returnTime: this.form.returnTime,
        insurancePlan: INSURANCE_PLAN_CODES[this.selectedInsurance] || INSURANCE_PLAN_CODES[0],
        differentLocation: this.isDifferentLocation,
        fees: {
          serviceFee: this.fees.serviceFee,
          insuranceFee: this.fees.insuranceFee,
          returnFee: this.fees.returnFee,
          totalFee: this.totalFee
        }
      }

      if (!form.pickupStoreId || !form.returnStoreId) {
        uni.showToast({ title: '请选择取还车门店', icon: 'none' })
        return
      }

      const validationMessage = validateSelfUseApplicationForm(form)
      if (validationMessage) {
        uni.showToast({ title: validationMessage, icon: 'none' })
        return
      }

      const submitPayload = buildSelfUseApplicationPayload(form)
      uni.showLoading({ title: '提交中...' })
      try {
        await applySelfUse(submitPayload)
        uni.hideLoading()
        uni.showModal({
          title: '提交成功',
          content: '您的自用申请已提交，平台将在24小时内审核',
          showCancel: false,
          success: () => uni.navigateBack()
        })
      } catch (error) {
        logger.error('提交失败:', error)
        uni.hideLoading()
        uni.showToast({ title: '提交失败，请稍后再试', icon: 'none' })
      }
    }
  }
}
</script>

<style scoped lang="scss">
.self-use {
  min-height: 100vh;
  background: $uni-bg-color;
  padding: $uni-spacing-xl $uni-spacing-xl 120rpx;
}

.info-card {
  background: $uni-bg-color-card;
  border-radius: $uni-radius-lg;
  padding: $uni-spacing-xl;
  margin-bottom: $uni-spacing-xl;
  box-shadow: $uni-shadow-card;
}

.vehicle-name {
  display: block;
  font-size: $uni-font-size-lg;
  font-weight: 600;
  color: $uni-text-color;
  margin-bottom: $uni-spacing-sm;
}

.plate {
  display: block;
  font-size: $uni-font-size-xs;
  color: $uni-text-color-placeholder;
}

.form {
  background: $uni-bg-color-card;
  border-radius: $uni-radius-lg;
  padding: $uni-spacing-xl;
  margin-bottom: $uni-spacing-xl;
  box-shadow: $uni-shadow-card;
}

.form-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: $uni-spacing-xl 0;
  border-bottom: 1rpx solid $uni-border-color-light;
  transition: all 0.2s ease;

  &:last-child {
    border-bottom: none;
  }
}

.label {
  font-size: $uni-font-size-base;
  color: $uni-text-color;
}

.value {
  font-size: $uni-font-size-base;
  color: $uni-text-color-secondary;
}

.picker {
  font-size: $uni-font-size-base;
  color: $uni-text-color;
}

.switch-item {
  padding-top: 0;
}

.different-block {
  background: rgba($uni-color-primary, 0.08);
  border-radius: $uni-radius-md;
  padding: $uni-spacing-xl $uni-spacing-xl $uni-spacing-sm;
  margin-bottom: $uni-spacing-sm;

  .form-item {
    border-bottom: none;
    padding: $uni-spacing-lg 0;
  }
}

.insurance-section {
  background: $uni-bg-color-card;
  border-radius: $uni-radius-lg;
  padding: $uni-spacing-xl;
  margin-bottom: $uni-spacing-lg;
  box-shadow: $uni-shadow-card;
}

.insurance-list {
  display: flex;
  flex-direction: column;
  gap: $uni-spacing-lg;
}

.insurance-item {
  display: flex;
  align-items: flex-start;
  padding: $uni-spacing-lg;
  border: 2rpx solid $uni-border-color-light;
  border-radius: $uni-radius-base;
  transition: all 0.3s;

  &.active {
    border-color: $uni-color-primary;
    background: rgba($uni-color-primary, 0.05);
  }
}

.insurance-select {
  margin-right: $uni-spacing-lg;
  padding-top: 4rpx;
}

.radio {
  width: 40rpx;
  height: 40rpx;
  border: 2rpx solid $uni-border-color;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.3s;

  &.checked {
    border-color: $uni-color-primary;
    background: $uni-color-primary;
  }
}

.radio-inner {
  width: 20rpx;
  height: 20rpx;
  background: white;
  border-radius: 50%;
}

.insurance-main {
  flex: 1;
}

.insurance-name-box {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: $uni-spacing-sm;
}

.insurance-name {
  font-size: $uni-font-size-lg;
  font-weight: 600;
  color: $uni-text-color;
}

.insurance-price {
  font-size: $uni-font-size-base;
  color: $uni-color-primary;
  font-weight: 600;
}

.insurance-desc {
  font-size: $uni-font-size-sm;
  color: $uni-text-color-secondary;
  line-height: 1.6;
}

.fee-section {
  background: $uni-bg-color-card;
  border-radius: $uni-radius-lg;
  padding: $uni-spacing-xl;
  box-shadow: $uni-shadow-card;
}

.section-title {
  font-size: $uni-font-size-lg;
  font-weight: 600;
  color: $uni-text-color;
  margin-bottom: $uni-spacing-xl;
}

.fee-item {
  display: flex;
  justify-content: space-between;
  padding: $uni-spacing-lg 0;
  font-size: $uni-font-size-base;
  color: $uni-text-color-secondary;
}

.free {
  color: $uni-color-success;
  font-weight: 500;
}

.fee-total {
  display: flex;
  justify-content: space-between;
  padding-top: $uni-spacing-xl;
  margin-top: $uni-spacing-xl;
  border-top: 1rpx solid $uni-border-color-light;
  font-size: $uni-font-size-lg;
  font-weight: 600;
  color: $uni-text-color;
}

.total {
  color: $uni-color-primary;
  font-family: 'DIN Alternate', sans-serif;
}

.submit-btn {
  position: fixed;
  bottom: $uni-spacing-xl;
  left: $uni-spacing-xl;
  right: $uni-spacing-xl;
  height: 88rpx;
  background: $uni-color-primary-gradient;
  color: $uni-text-color-inverse;
  border-radius: $uni-radius-btn;
  font-size: $uni-font-size-lg;
  font-weight: 600;
  border: none;
  box-shadow: $uni-shadow-glow;
  transition: all 0.2s ease;

  &:active {
    transform: scale(0.98);
    opacity: 0.9;
  }
}
</style>

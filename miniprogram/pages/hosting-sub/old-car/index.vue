<template>
  <view class="old-car-hosting">
    <view class="info-banner">
      <text class="banner-title">自有车托管，让闲置房车为您赚钱</text>
      <text class="banner-desc">按实际订单和签约方案分成 · 两种维保方案</text>
      <text class="banner-desc">旧合同已终止的车辆须重新申请、验车和签约。同一车主、同一辆车可以重新申请，旧记录保留。</text>
    </view>

    <view class="process-section">
      <view class="section-title">托管流程</view>
      <view class="process-steps">
        <view v-for="(step, index) in steps" :key="step" class="step-item">
          <view class="step-number">{{ index + 1 }}</view>
          <text class="step-text">{{ step }}</text>
        </view>
      </view>
    </view>

    <view class="form-section">
      <view class="section-title">车辆信息</view>

      <view class="form-item">
        <text class="form-label">行驶证 <text class="required">*</text></text>
        <view class="upload-area" @click="uploadLicense">
          <image v-if="formData.licensePreview" :src="formData.licensePreview" class="uploaded-img" mode="aspectFill" />
          <view v-else class="upload-placeholder">
            <text class="upload-icon">+</text>
            <text class="upload-text">点击上传行驶证</text>
          </view>
        </view>
      </view>

      <view class="form-item">
        <text class="form-label">车况照片（至少2张，最多9张） <text class="required">*</text></text>
        <view class="photo-grid">
          <view v-for="(photo, index) in formData.photoAssets" :key="photo.assetId" class="photo-item">
            <image :src="photo.preview" class="photo-img" mode="aspectFill" />
            <view class="photo-delete" @click.stop="deletePhoto(index)">×</view>
          </view>
          <view v-if="formData.photoAssets.length < 9" class="photo-add" @click="uploadPhotos">
            <text class="add-icon">+</text>
            <text class="add-text">添加照片</text>
          </view>
        </view>
        <text class="form-tip">请至少上传2张车辆照片，建议包含外观、内饰等。</text>
      </view>

      <view class="form-item">
        <text class="form-label">车主姓名 <text class="required">*</text></text>
        <input v-model="formData.ownerName" class="form-input" placeholder="请输入车主姓名" />
      </view>

      <view class="form-item">
        <text class="form-label">联系电话 <text class="required">*</text></text>
        <input v-model="formData.phone" class="form-input" type="number" placeholder="请输入联系电话" />
      </view>

      <view class="form-item">
        <text class="form-label">选择城市 <text class="required">*</text></text>
        <picker mode="selector" :range="cities" range-key="name" @change="onCityChange">
          <view class="picker-input">
            <text :class="formData.cityId ? '' : 'placeholder'">
              {{ selectedCityName || (loadingCities ? '加载中...' : '请选择城市') }}
            </text>
            <text class="picker-arrow">></text>
          </view>
        </picker>
      </view>

      <view class="form-item">
        <text class="form-label">交车门店 <text class="required">*</text></text>
        <picker
          mode="selector"
          :range="stores"
          range-key="name"
          :disabled="!formData.cityId || loadingStores"
          @change="onStoreChange"
        >
          <view class="picker-input" :class="{ disabled: !formData.cityId || loadingStores }">
            <text :class="formData.storeId ? '' : 'placeholder'">
              {{
                selectedStoreName ||
                (loadingStores ? '加载中...' : formData.cityId ? '请选择门店' : '请先选择城市')
              }}
            </text>
            <text class="picker-arrow">></text>
          </view>
        </picker>
      </view>
    </view>

    <view class="income-section">
      <view class="section-title">收益说明</view>
      <view v-if="plansLoading">正在加载托管方案</view>
      <view v-else-if="plansError">
        <text>托管方案加载失败，请重试</text>
        <button @tap="loadPlans">重试</button>
      </view>
      <radio-group v-else class="income-card" @change="changeRevenueShare">
        <label v-for="plan in plans" :key="plan.code" class="income-item">
          <radio :value="plan.code" :checked="selectedPlanCode === plan.code" />
          <text>{{ formatOwnerPlan(plan) }}</text>
        </label>
      </radio-group>
    </view>

    <view class="submit-section">
      <button class="submit-btn" :disabled="submitting || !selectedPlan" @click="handleSubmit">
        {{ submitting ? '提交中...' : '提交申请' }}
      </button>
      <view class="agreement">
        <checkbox-group @change="onAgreementChange">
          <label>
            <checkbox value="hosting-agreement" :checked="agreed" :disabled="!selectedPlan" />
            <text>我已阅读并同意</text>
            <text class="link" @click.stop="viewAgreement">《托管协议》</text>
          </label>
        </checkbox-group>
      </view>
    </view>
  </view>
</template>

<script>
import { formatOwnerPlan, loadOwnerPlans } from '../hosting-view'
import { getCities } from '@/api/store'

import {
  createHostingUploadSession,
  downloadHostingAsset,
  getStoreList,
  submitOldCarApplication,
  uploadHostingAsset
} from '@/api/hosting'
import { logger } from '@/utils/logger'
import {
  buildOldCarApplicationPayload,
  normalizeHostingStore,
  validateOldCarApplicationForm
} from '@/utils/hosting'

export default {
  data() {
    return {
      steps: ['提交车辆和交付资料', '平台审核', '门店验车', '签署托管协议', '上架出租'],
      selectedPlanCode: null,
      plans: [],
      plansLoading: true,
      plansError: false,
      freshApplication: false,
      formData: {
        licenseAssetId: '',
        licensePreview: '',
        licenseUploadSessionId: '',
        photoAssets: [],
        photoUploadSessionId: '',
        ownerName: '',
        phone: '',
        cityId: '',
        storeId: ''
      },
      cities: [],
      stores: [],
      agreed: false,
      loadingCities: false,
      loadingStores: false,
      submitting: false
    }
  },

  computed: {
    selectedPlan() {
      return this.plans.find((plan) => plan.code === this.selectedPlanCode)
    },
    selectedCityName() {
      return this.cities.find((city) => city.id === this.formData.cityId)?.name || ''
    },
    selectedStoreName() {
      return this.stores.find((store) => store.id === this.formData.storeId)?.name || ''
    }
  },

  onLoad(options) {
    this.freshApplication = options?.fresh === '1'
    if (!this.freshApplication) this.restoreDraftMedia()
    this.loadPlans()
    this.loadCities()
  },

  methods: {
    formatOwnerPlan,
    async loadPlans() {
      this.plansLoading = true
      this.plansError = false
      this.plans = []
      this.selectedPlanCode = null
      this.agreed = false
      try {
        this.plans = await loadOwnerPlans()
      } catch {
        this.plansError = true
      } finally {
        this.plansLoading = false
      }
    },
    async restoreDraftMedia() {
      const draft = uni.getStorageSync('hosting_old_car_media_draft')
      if (!draft || typeof draft !== 'object') return

      const licenseAssetId = typeof draft.licenseAssetId === 'string' ? draft.licenseAssetId : ''
      const licenseUploadSessionId = typeof draft.licenseUploadSessionId === 'string' ? draft.licenseUploadSessionId : ''
      const photoUploadSessionId = typeof draft.photoUploadSessionId === 'string' ? draft.photoUploadSessionId : ''
      const photoAssetIds = Array.isArray(draft.photoAssetIds)
        ? draft.photoAssetIds.filter((item) => typeof item === 'string' && item).slice(0, 9)
        : []

      this.formData.licenseAssetId = licenseAssetId
      this.formData.licenseUploadSessionId = licenseUploadSessionId
      this.formData.photoUploadSessionId = photoUploadSessionId
      this.formData.photoAssets = photoAssetIds.map((assetId) => ({ assetId, preview: '' }))

      try {
        if (licenseAssetId) this.formData.licensePreview = await downloadHostingAsset(licenseAssetId)
        for (const photo of this.formData.photoAssets) {
          photo.preview = await downloadHostingAsset(photo.assetId)
        }
      } catch (error) {
        logger.warn('恢复托管媒体预览失败', error)
      }
    },

    persistDraftMedia() {
      if (this.freshApplication) return
      uni.setStorageSync('hosting_old_car_media_draft', {
        licenseAssetId: this.formData.licenseAssetId,
        licenseUploadSessionId: this.formData.licenseUploadSessionId,
        photoAssetIds: this.formData.photoAssets.map((item) => item.assetId),
        photoUploadSessionId: this.formData.photoUploadSessionId
      })
    },

    async loadCities() {
      this.loadingCities = true

      try {
        const cities = await getCities()
        this.cities = Array.isArray(cities) ? cities : []

        if (!this.formData.cityId && this.cities.length > 0) {
          this.formData.cityId = this.cities[0].id
        }

        await this.loadStores(this.formData.cityId)
      } catch (error) {
        logger.error('加载城市列表失败', error)
        uni.showToast({ title: '城市加载失败', icon: 'none' })
      } finally {
        this.loadingCities = false
      }
    },

    async loadStores(cityId = this.formData.cityId) {
      if (!cityId) {
        this.stores = []
        this.formData.storeId = ''
        return
      }

      this.loadingStores = true

      try {
        const stores = await getStoreList(cityId)
        this.stores = Array.isArray(stores) ? stores.map((item) => normalizeHostingStore(item)) : []

        const currentStoreExists = this.stores.some((store) => store.id === this.formData.storeId)
        if (!currentStoreExists) {
          this.formData.storeId = this.stores[0]?.id || ''
        }
      } catch (error) {
        logger.error('加载门店列表失败', error)
        this.stores = []
        this.formData.storeId = ''
        uni.showToast({ title: '门店加载失败', icon: 'none' })
      } finally {
        this.loadingStores = false
      }
    },

    uploadLicense() {
      uni.chooseImage({
        count: 1,
        sizeType: ['compressed'],
        sourceType: ['album', 'camera'],
        success: async (res) => {
          const filePath = Array.isArray(res.tempFilePaths) ? res.tempFilePaths[0] : ''
          if (!filePath) {
            return
          }

          uni.showLoading({ title: '上传中...' })

          try {
            const session = await createHostingUploadSession('driver-license')
            const uploaded = await uploadHostingAsset(filePath, session.sessionId)
            const preview = await downloadHostingAsset(uploaded.assetId)
            this.formData.licenseAssetId = uploaded.assetId
            this.formData.licensePreview = preview
            this.formData.licenseUploadSessionId = session.sessionId
            this.persistDraftMedia()
            uni.showToast({ title: '上传成功', icon: 'success' })
          } catch (error) {
            logger.error('行驶证上传失败', error)
            uni.showToast({ title: error?.message || '上传失败', icon: 'none' })
          } finally {
            uni.hideLoading()
          }
        }
      })
    },

    uploadPhotos() {
      const maxCount = 9 - this.formData.photoAssets.length
      if (maxCount <= 0) {
        return
      }

      uni.chooseImage({
        count: maxCount,
        sizeType: ['compressed'],
        sourceType: ['album', 'camera'],
        success: async (res) => {
          const tempFilePaths = Array.isArray(res.tempFilePaths) ? res.tempFilePaths : []
          if (tempFilePaths.length === 0) {
            return
          }

          uni.showLoading({ title: '上传中...' })

          try {
            if (!this.formData.photoUploadSessionId) {
              const session = await createHostingUploadSession('gallery')
              this.formData.photoUploadSessionId = session.sessionId
            }
            const uploadedPhotos = await Promise.all(
              tempFilePaths.map(async (filePath) => {
                const uploaded = await uploadHostingAsset(filePath, this.formData.photoUploadSessionId)
                const preview = await downloadHostingAsset(uploaded.assetId)
                return { assetId: uploaded.assetId, preview }
              })
            )
            this.formData.photoAssets.push(...uploadedPhotos)
            this.formData.photoAssets = this.formData.photoAssets.slice(0, 9)
            this.persistDraftMedia()
            uni.showToast({ title: '上传成功', icon: 'success' })
          } catch (error) {
            logger.error('车辆图片上传失败', error)
            uni.showToast({ title: error?.message || '上传失败', icon: 'none' })
          } finally {
            uni.hideLoading()
          }
        }
      })
    },

    deletePhoto(index) {
      this.formData.photoAssets.splice(index, 1)
      this.persistDraftMedia()
    },

    async onCityChange(e) {
      const selectedCity = this.cities[Number(e.detail.value)]
      if (!selectedCity?.id) {
        return
      }

      this.formData.cityId = selectedCity.id
      this.formData.storeId = ''
      await this.loadStores(selectedCity.id)
    },

    onStoreChange(e) {
      const store = this.stores[Number(e.detail.value)]
      if (!store?.id) {
        return
      }

      this.formData.storeId = store.id
    },

    onAgreementChange(e) {
      this.agreed = e.detail.value.length > 0
    },

    viewAgreement() {
      uni.navigateTo({
        url: `/pages/hosting-sub/agreement/index${this.selectedPlan ? `?plan=${this.selectedPlan.code}` : ''}`
      })
    },

    changeRevenueShare(event) {
      this.selectedPlanCode = event.detail.value
      this.agreed = false
    },

    async handleSubmit() {
      const plan = this.selectedPlan
      if (this.plansLoading || this.plansError || !plan) {
        uni.showToast({ title: '请选择分成方案', icon: 'none' })
        return
      }
      const payload = buildOldCarApplicationPayload({
        ...this.formData,
        photoAssetIds: this.formData.photoAssets.map((item) => item.assetId)
      })
      const validationMessage = validateOldCarApplicationForm(payload)

      if (validationMessage) {
        uni.showToast({ title: validationMessage, icon: 'none' })
        return
      }

      if (!this.agreed) {
        uni.showToast({ title: '请阅读并同意托管协议', icon: 'none' })
        return
      }

      if (this.submitting) {
        return
      }

      this.submitting = true
      uni.showLoading({ title: '提交中...' })

      try {
        const result = await submitOldCarApplication({ ...payload, revenueSharePercent: plan.revenueSharePercent })
        if (!this.freshApplication) uni.removeStorageSync('hosting_old_car_media_draft')
        uni.hideLoading()
        uni.showModal({
          title: '提交成功',
          content: result?.message || '您的托管申请已提交，我们将在24小时内完成审核',
          showCancel: false,
          success: () => {
            uni.navigateBack()
          }
        })
      } catch (error) {
        logger.error('提交自有车托管申请失败', error)
        uni.hideLoading()
        uni.showToast({ title: error?.message || '提交失败', icon: 'none' })
      } finally {
        this.submitting = false
      }
    }
  }
}
</script>

<style scoped lang="scss">
.old-car-hosting {
  min-height: 100vh;
  background: $uni-bg-color;
  padding-bottom: 200rpx;
}

.info-banner {
  background: $dd-teal-700;
  padding: 48rpx $uni-spacing-xl;
  text-align: center;
  color: $uni-text-color-inverse;
}

.banner-title {
  display: block;
  font-size: 36rpx;
  font-weight: 600;
  margin-bottom: $uni-spacing-lg;
}

.banner-desc {
  display: block;
  font-size: $uni-font-size-xs;
  opacity: 0.9;
}

.process-section,
.form-section,
.income-section {
  margin: $uni-spacing-xl;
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

.process-steps {
  display: flex;
  flex-direction: column;
  gap: $uni-spacing-xl;
}

.step-item {
  display: flex;
  align-items: center;
}

.step-number {
  width: 48rpx;
  height: 48rpx;
  margin-right: $uni-spacing-lg;
  border-radius: 50%;
  background: $uni-color-primary;
  color: $uni-text-color-inverse;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: $uni-font-size-xs;
  font-weight: 600;
  flex-shrink: 0;
}

.step-text {
  font-size: $uni-font-size-base;
  color: $uni-text-color-secondary;
}

.form-item {
  margin-bottom: $uni-spacing-xl;
}

.form-label {
  display: block;
  margin-bottom: $uni-spacing-lg;
  font-size: $uni-font-size-base;
  color: $uni-text-color;
}

.required {
  color: $uni-color-error;
}

.upload-area {
  width: 100%;
  height: 300rpx;
  border: 2rpx dashed $uni-border-color;
  border-radius: $uni-radius-md;
  overflow: hidden;
}

.uploaded-img {
  width: 100%;
  height: 100%;
}

.upload-placeholder {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.upload-icon {
  font-size: 80rpx;
  line-height: 1;
  margin-bottom: $uni-spacing-lg;
  color: $uni-color-primary;
}

.upload-text {
  font-size: $uni-font-size-xs;
  color: $uni-text-color-placeholder;
}

.photo-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: $uni-spacing-lg;
}

.photo-item {
  position: relative;
  padding-bottom: 100%;
}

.photo-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border-radius: $uni-radius-sm;
}

.photo-delete {
  position: absolute;
  top: $uni-spacing-sm;
  right: $uni-spacing-sm;
  width: 40rpx;
  height: 40rpx;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.6);
  color: $uni-text-color-inverse;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 28rpx;
}

.photo-add {
  position: relative;
  padding-bottom: 100%;
  border: 2rpx dashed $uni-border-color;
  border-radius: $uni-radius-sm;
}

.add-icon,
.add-text {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
}

.add-icon {
  top: 34%;
  font-size: 48rpx;
  color: $uni-color-primary;
}

.add-text {
  top: 58%;
  font-size: 20rpx;
  color: $uni-text-color-placeholder;
  white-space: nowrap;
}

.form-tip {
  display: block;
  margin-top: $uni-spacing-lg;
  font-size: $uni-font-size-xs;
  color: $uni-text-color-placeholder;
  line-height: 1.5;
}

.form-input,
.picker-input {
  display: block;
  width: auto;
  min-height: 88rpx;
  padding: 0 $uni-spacing-xl;
  background: $uni-bg-color-grey;
  border-radius: $uni-radius-md;
  font-size: $uni-font-size-base;
  color: $uni-text-color;
}

.picker-input {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.picker-input.disabled {
  opacity: 0.5;
}

.placeholder {
  color: $uni-text-color-placeholder;
}

.picker-arrow {
  color: $uni-text-color-placeholder;
}

.income-card {
  display: flex;
  justify-content: space-around;
  gap: $uni-spacing-md;
}

.income-item {
  flex: 1;
  text-align: center;
}

.income-label {
  display: block;
  margin-bottom: $uni-spacing-lg;
  font-size: $uni-font-size-xs;
  color: $uni-text-color-placeholder;
}

.income-value {
  display: block;
  font-size: $uni-font-size-lg;
  color: $uni-color-primary;
  font-weight: 600;
}

.submit-section {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  background: $uni-bg-color-card;
  padding: $uni-spacing-xl;
  padding-bottom: calc(#{$uni-spacing-xl} + env(safe-area-inset-bottom));
  box-shadow: 0 -4rpx 16rpx rgba(0, 0, 0, 0.05);
}

.submit-btn {
  width: 100%;
  height: 88rpx;
  border: none;
  border-radius: $uni-radius-btn;
  background: $uni-color-primary;
  color: var(--dd-action-primary-text);
  font-size: $uni-font-size-lg;
  font-weight: 600;
  margin-bottom: $uni-spacing-lg;
}
.submit-btn:not([disabled]):hover,
.submit-btn:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}

.submit-btn[disabled] {
  opacity: 0.7;
}

.agreement {
  text-align: center;
  font-size: $uni-font-size-xs;
  color: $uni-text-color-placeholder;
}

.link {
  color: $uni-color-primary;
}
</style>

<template>
  <view class="page">
    <view class="section">
      <text class="section-title">发起众筹项目申请</text>
      <text class="section-desc">项目先提交审核，审核通过后才会进入公开募集。</text>
    </view>

    <view class="section model-summary">
      <image :src="model.thumbnail" class="model-image" mode="aspectFill"></image>
      <view class="model-info">
        <text class="model-name">{{ model.name || '加载中...' }}</text>
        <text class="model-brand">{{ model.brand }}</text>
        <text class="model-meta">建议 {{ model.suggestedShares }} 份 / 单份 ¥{{ formatAmount(model.suggestedPricePerShare) }}</text>
      </view>
    </view>

    <view class="section form-grid">
      <view class="form-item">
        <text class="form-label">项目标题</text>
        <input v-model="form.title" class="form-input" maxlength="50" placeholder="例如：周末亲子房车众筹计划" />
      </view>
      <view class="form-item">
        <text class="form-label">项目说明</text>
        <textarea v-model="form.description" class="form-textarea" maxlength="500" placeholder="简要说明用途、目标人群和线路计划"></textarea>
      </view>
      <view class="form-item">
        <text class="form-label">募集份数</text>
        <input v-model="form.totalShares" class="form-input" type="number" placeholder="建议 2-100 之间" />
      </view>
      <view class="form-item">
        <text class="form-label">单份金额（元）</text>
        <input v-model="form.pricePerShare" class="form-input" type="digit" placeholder="例如 2.5" />
      </view>
      <view class="form-item">
        <text class="form-label">募集天数</text>
        <input v-model="form.durationDays" class="form-input" type="number" placeholder="建议 7-90 天" />
      </view>
      <view class="form-item">
        <text class="form-label">联系人</text>
        <input v-model="form.contactName" class="form-input" maxlength="30" placeholder="请输入联系人姓名" />
      </view>
      <view class="form-item">
        <text class="form-label">联系电话</text>
        <input v-model="form.contactPhone" class="form-input" type="number" maxlength="11" placeholder="请输入手机号" />
      </view>
    </view>

    <view class="section preview-card">
      <text class="preview-title">募集预览</text>
      <view class="preview-row">
        <text>目标金额</text>
        <text>¥{{ formatAmount(totalAmount) }}</text>
      </view>
      <view class="preview-row">
        <text>预估月收益</text>
        <text>¥{{ formatAmount(model.estimatedMonthlyIncome) }}</text>
      </view>
      <view class="preview-row">
        <text>预估年化</text>
        <text class="highlight">{{ model.estimatedAnnualReturn }}%</text>
      </view>
    </view>

    <view class="section agreement-row" @click="agree = !agree">
      <checkbox :checked="agree" />
      <text>我已知悉项目需审核后上线，且募集与收益存在不确定性。</text>
    </view>

    <view class="bottom-bar">
      <button class="primary-button" :disabled="submitting" @click="submitProject">
        {{ submitting ? '提交中...' : '提交审核' }}
      </button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { createCrowdfundingProject, getCrowdfundingModelDetail } from '@/api/crowdfunding'
import { logger } from '@/utils/logger'
import {
  buildCrowdfundingProjectPayload,
  normalizeCrowdfundingModelSummary,
  validateCrowdfundingPhone
} from '@/utils/crowdfunding'
import type { CrowdfundingVehicleModel } from '@/types/crowdfunding'

const modelId = ref('')
const submitting = ref(false)
const agree = ref(false)
const model = ref<CrowdfundingVehicleModel>({
  id: '',
  name: '',
  brand: '',
  thumbnail: '',
  images: [],
  purchasePrice: 0,
  suggestedShares: 0,
  suggestedPricePerShare: 0,
  estimatedMonthlyIncome: 0,
  estimatedAnnualReturn: 0,
  description: '',
  specifications: {},
  isRecommended: false,
  projectCount: 0
})

const form = ref({
  title: '',
  description: '',
  totalShares: '10',
  pricePerShare: '',
  durationDays: '30',
  contactName: '',
  contactPhone: ''
})

const totalAmount = computed(() => {
  const totalShares = Number(form.value.totalShares || 0)
  const pricePerShare = Number(form.value.pricePerShare || 0)
  return totalShares * pricePerShare
})

onLoad((options) => {
  if (options?.modelId) {
    modelId.value = String(options.modelId)
    void loadModel()
  }
})

async function loadModel() {
  try {
    const payload = await getCrowdfundingModelDetail(modelId.value)
    model.value = normalizeCrowdfundingModelSummary(payload.data)
    if (!form.value.pricePerShare) {
      form.value.pricePerShare = String(model.value.suggestedPricePerShare)
    }
  } catch (error) {
    logger.error('加载众筹车型失败', error)
    uni.showToast({
      title: '加载车型失败',
      icon: 'none'
    })
  }
}

function formatAmount(value: number) {
  return Number(value || 0).toLocaleString()
}

async function submitProject() {
  if (!form.value.title.trim()) {
    uni.showToast({ title: '请填写项目标题', icon: 'none' })
    return
  }

  if (!form.value.description.trim()) {
    uni.showToast({ title: '请填写项目说明', icon: 'none' })
    return
  }

  if (!validateCrowdfundingPhone(form.value.contactPhone)) {
    uni.showToast({ title: '请输入正确手机号', icon: 'none' })
    return
  }

  if (!agree.value) {
    uni.showToast({ title: '请先勾选风险提示', icon: 'none' })
    return
  }

  submitting.value = true
  try {
    const payload = buildCrowdfundingProjectPayload({
      modelId: modelId.value,
      title: form.value.title,
      description: form.value.description,
      totalShares: Number(form.value.totalShares || 0),
      pricePerShare: Number(form.value.pricePerShare || 0),
      durationDays: Number(form.value.durationDays || 0),
      contactName: form.value.contactName,
      contactPhone: form.value.contactPhone
    })

    const response = await createCrowdfundingProject(payload)
    uni.showToast({
      title: '提交成功',
      icon: 'success'
    })
    setTimeout(() => {
      uni.redirectTo({
        url: `/pages/hosting-sub/crowdfunding/project-detail?id=${response.data.id}`
      })
    }, 300)
  } catch (error) {
    logger.error('提交众筹项目失败', error)
    uni.showToast({
      title: error instanceof Error ? error.message : '提交失败',
      icon: 'none'
    })
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped lang="scss">
.page {
  min-height: 100vh;
  padding: 24rpx 24rpx 160rpx;
  background: var(--dd-bg);
}

.section {
  margin-bottom: 20rpx;
  padding: 28rpx;
  background: var(--dd-surface);
  border-radius: 24rpx;
}

.section-title {
  display: block;
  font-size: 32rpx;
  font-weight: 700;
  color: var(--dd-ink);
}

.section-desc {
  display: block;
  margin-top: 12rpx;
  color: var(--dd-text-secondary);
  font-size: 24rpx;
}

.model-summary {
  display: flex;
  gap: 20rpx;
}

.model-image {
  width: 180rpx;
  height: 140rpx;
  border-radius: 18rpx;
  background: var(--dd-line);
}

.model-info {
  flex: 1;
  display: grid;
  align-content: center;
  gap: 10rpx;
}

.model-name {
  font-size: 30rpx;
  font-weight: 700;
  color: var(--dd-ink);
}

.model-brand,
.model-meta {
  color: var(--dd-text-secondary);
  font-size: 24rpx;
}

.form-grid {
  display: grid;
  gap: 22rpx;
}

.form-label {
  display: block;
  margin-bottom: 12rpx;
  color: var(--dd-ink);
  font-size: 26rpx;
  font-weight: 600;
}

.form-input,
.form-textarea {
  display: block;
  width: auto;
  background: var(--dd-line-soft);
  border-radius: 18rpx;
  padding: 22rpx 20rpx;
  font-size: 26rpx;
}

.form-textarea {
  min-height: 180rpx;
}

.preview-card {
  display: grid;
  gap: 14rpx;
}

.preview-title {
  font-size: 28rpx;
  font-weight: 700;
  color: var(--dd-ink);
}

.preview-row {
  display: flex;
  justify-content: space-between;
  font-size: 24rpx;
  color: var(--dd-text-secondary);
}

.highlight {
  color: var(--dd-orange-600);
  font-weight: 700;
}

.agreement-row {
  display: flex;
  gap: 18rpx;
  align-items: center;
  color: var(--dd-text-secondary);
  font-size: 24rpx;
  line-height: 1.6;
}

.bottom-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 20rpx 24rpx 36rpx;
  background: rgba(255, 255, 255, 0.96);
}

.primary-button {
  border-radius: var(--dd-radius);
  background: var(--dd-action-primary);
  color: var(--dd-surface);
  min-height: 88rpx;
}
</style>

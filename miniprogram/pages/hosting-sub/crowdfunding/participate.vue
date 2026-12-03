<template>
  <view class="page">
    <view class="section project-card">
      <image :src="project.model.thumbnail" class="project-image" mode="aspectFill"></image>
      <view class="project-info">
        <text class="project-title">{{ project.title }}</text>
        <text class="project-subtitle">{{ project.model.brand }} {{ project.model.name }}</text>
        <text class="project-meta">剩余 {{ project.remainingShares }} 份 / 单份 ¥{{ formatAmount(project.pricePerShare) }}</text>
      </view>
    </view>

    <view class="section">
      <view class="form-item">
        <text class="form-label">认购份数</text>
        <input v-model="form.shareCount" class="form-input" type="number" placeholder="请输入认购份数" />
      </view>
      <view class="form-item">
        <text class="form-label">联系人</text>
        <input v-model="form.contactName" class="form-input" maxlength="30" placeholder="请输入联系人姓名" />
      </view>
      <view class="form-item">
        <text class="form-label">联系电话</text>
        <input v-model="form.contactPhone" class="form-input" type="number" maxlength="11" placeholder="请输入手机号" />
      </view>
      <view class="form-item">
        <text class="form-label">备注</text>
        <textarea v-model="form.remark" class="form-textarea" maxlength="200" placeholder="可选，补充您的认购说明"></textarea>
      </view>
    </view>

    <view class="section preview-card">
      <view class="preview-row">
        <text>预计支付</text>
        <text class="highlight">¥{{ formatAmount(totalAmount) }}</text>
      </view>
      <view class="preview-row">
        <text>预计持有占比</text>
        <text>{{ shareRatio }}%</text>
      </view>
      <view class="preview-row">
        <text>预估月收益</text>
        <text>¥{{ formatAmount(estimatedMonthlyIncome) }}</text>
      </view>
    </view>

    <view v-if="project.riskDisclosure.version" class="section risk-card">
      <view class="risk-header">
        <text class="risk-title">{{ project.riskDisclosure.title || '众筹风险揭示' }}</text>
        <text class="risk-version">{{ project.riskDisclosure.version }}</text>
      </view>
      <text class="risk-summary">{{ project.riskDisclosure.summary }}</text>
      <view class="risk-list">
        <view v-for="item in project.riskDisclosure.items" :key="item" class="risk-item">
          <text class="risk-dot"></text>
          <text>{{ item }}</text>
        </view>
      </view>
      <view class="suitability-list">
        <view
          v-for="question in project.riskDisclosure.suitabilityQuestions"
          :key="question.id"
          class="agreement-row"
          @click="toggleSuitability(question.id)"
        >
          <checkbox :checked="Boolean(suitabilityAnswers[question.id])" />
          <text>{{ question.question }}</text>
        </view>
      </view>
      <view class="agreement-row final-confirm" @click="riskConfirmed = !riskConfirmed">
        <checkbox :checked="riskConfirmed" />
        <text>{{ project.riskDisclosure.requiredConfirmText || '我已阅读并理解众筹风险揭示' }}</text>
      </view>
    </view>

    <view v-else class="section risk-card">
      <text class="risk-title">众筹风险揭示</text>
      <text class="risk-summary">风险揭示材料暂未加载，请刷新项目后再认购。</text>
    </view>

    <view class="bottom-bar">
      <button class="primary-button" :disabled="submitting" @click="submitParticipation">
        {{ submitting ? '提交中...' : '确认认购' }}
      </button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { getCrowdfundingProjectDetail, participateCrowdfunding } from '@/api/crowdfunding'
import { isLoggedIn } from '@/utils/auth'
import { logger } from '@/utils/logger'
import {
  buildCrowdfundingParticipationPayload,
  createEmptyCrowdfundingProject,
  normalizeCrowdfundingProject,
  validateCrowdfundingPhone
} from '@/utils/crowdfunding'
import type { CrowdfundingProject } from '@/types/crowdfunding'

const projectId = ref('')
const submitting = ref(false)
const clientRequestId = ref('')
const riskConfirmed = ref(false)
const suitabilityAnswers = ref<Record<string, boolean>>({})
const project = ref<CrowdfundingProject>(createEmptyCrowdfundingProject())
const form = ref({
  shareCount: '1',
  contactName: '',
  contactPhone: '',
  remark: ''
})

const totalAmount = computed(() => Number(form.value.shareCount || 0) * project.value.pricePerShare)
const shareRatio = computed(() => {
  if (!project.value.totalShares) {
    return '0.00'
  }
  return ((Number(form.value.shareCount || 0) / project.value.totalShares) * 100).toFixed(2)
})
const estimatedMonthlyIncome = computed(() => {
  if (!project.value.totalShares) {
    return 0
  }
  return Math.round((project.value.estimatedMonthlyIncome * Number(form.value.shareCount || 0)) / project.value.totalShares)
})

onLoad((options) => {
  if (!isLoggedIn()) {
    uni.showToast({
      title: '请先登录',
      icon: 'none'
    })
    setTimeout(() => {
      uni.navigateTo({ url: '/pages/auth/login' })
    }, 300)
    return
  }

  if (options?.projectId) {
    projectId.value = String(options.projectId)
    void loadProject()
  }
})

async function loadProject() {
  try {
    const payload = await getCrowdfundingProjectDetail(projectId.value)
    project.value = normalizeCrowdfundingProject(payload.data)
    suitabilityAnswers.value = {}
    for (const question of project.value.riskDisclosure.suitabilityQuestions) {
      suitabilityAnswers.value[question.id] = false
    }
  } catch (error) {
    logger.error('加载众筹项目失败', error)
    uni.showToast({
      title: '加载失败',
      icon: 'none'
    })
  }
}

function formatAmount(value: number) {
  return Number(value || 0).toLocaleString()
}

function toggleSuitability(questionId: string) {
  suitabilityAnswers.value = {
    ...suitabilityAnswers.value,
    [questionId]: !suitabilityAnswers.value[questionId]
  }
}

async function submitParticipation() {
  const shareCount = Number(form.value.shareCount || 0)

  if (shareCount <= 0) {
    uni.showToast({ title: '请填写认购份数', icon: 'none' })
    return
  }

  if (shareCount > project.value.remainingShares) {
    uni.showToast({ title: '认购份数超过剩余份额', icon: 'none' })
    return
  }

  if (!form.value.contactName.trim()) {
    uni.showToast({ title: '请填写联系人', icon: 'none' })
    return
  }

  if (!validateCrowdfundingPhone(form.value.contactPhone)) {
    uni.showToast({ title: '请输入正确手机号', icon: 'none' })
    return
  }

  if (!project.value.riskDisclosure.version) {
    uni.showToast({ title: '风险揭示材料未加载', icon: 'none' })
    return
  }

  const unfinishedQuestion = project.value.riskDisclosure.suitabilityQuestions.find(
    (question) => suitabilityAnswers.value[question.id] !== question.requiredAnswer
  )
  if (unfinishedQuestion) {
    uni.showToast({ title: '请完成适当性确认', icon: 'none' })
    return
  }

  if (!riskConfirmed.value) {
    uni.showToast({ title: '请确认风险揭示', icon: 'none' })
    return
  }

  submitting.value = true
  try {
    if (!clientRequestId.value) {
      clientRequestId.value = `crowdfunding-${projectId.value}-${Date.now()}`
    }
    const payload = buildCrowdfundingParticipationPayload({
      projectId: projectId.value,
      shareCount,
      contactName: form.value.contactName,
      contactPhone: form.value.contactPhone,
      remark: form.value.remark,
      riskDisclosureVersion: project.value.riskDisclosure.version,
      riskConfirmed: true,
      riskConfirmText: project.value.riskDisclosure.requiredConfirmText,
      clientRequestId: clientRequestId.value,
      suitabilityAnswers: project.value.riskDisclosure.suitabilityQuestions.map((question) => ({
        questionId: question.id,
        answer: suitabilityAnswers.value[question.id] === true
      }))
    })

    await participateCrowdfunding(payload)
    uni.showToast({
      title: '认购成功',
      icon: 'success'
    })
    setTimeout(() => {
      uni.redirectTo({ url: '/pages/hosting-sub/crowdfunding/my-crowdfunding' })
    }, 300)
  } catch (error) {
    logger.error('提交认购失败', error)
    uni.showToast({
      title: error instanceof Error ? error.message : '认购失败',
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

.project-card {
  display: flex;
  gap: 20rpx;
}

.project-image {
  width: 180rpx;
  height: 140rpx;
  border-radius: 18rpx;
  background: var(--dd-line);
}

.project-info {
  flex: 1;
  display: grid;
  gap: 10rpx;
  align-content: center;
}

.project-title {
  font-size: 30rpx;
  font-weight: 700;
  color: var(--dd-ink);
}

.project-subtitle,
.project-meta {
  color: var(--dd-text-secondary);
  font-size: 24rpx;
}

.form-item + .form-item {
  margin-top: 20rpx;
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
  min-height: 160rpx;
}

.preview-card {
  display: grid;
  gap: 14rpx;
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

.risk-card {
  display: grid;
  gap: 18rpx;
}

.risk-header {
  display: flex;
  justify-content: space-between;
  gap: 16rpx;
  align-items: center;
}

.risk-title {
  color: var(--dd-ink);
  font-size: 28rpx;
  font-weight: 700;
}

.risk-version {
  color: var(--dd-text-muted);
  font-size: 22rpx;
}

.risk-summary {
  color: var(--dd-text-secondary);
  font-size: 24rpx;
  line-height: 1.6;
}

.risk-list,
.suitability-list {
  display: grid;
  gap: 14rpx;
}

.risk-item {
  display: flex;
  gap: 12rpx;
  color: var(--dd-text-secondary);
  font-size: 24rpx;
  line-height: 1.55;
}

.risk-dot {
  flex: 0 0 10rpx;
  width: 10rpx;
  height: 10rpx;
  margin-top: 14rpx;
  border-radius: 50%;
  background: var(--dd-warning);
}

.agreement-row {
  display: flex;
  gap: 18rpx;
  align-items: center;
  color: var(--dd-text-secondary);
  font-size: 24rpx;
  line-height: 1.6;
}

.final-confirm {
  padding-top: 12rpx;
  border-top: 1rpx solid var(--dd-line-soft);
  color: var(--dd-ink);
  font-weight: 600;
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

<template>
  <view class="password-page">
    <view class="tips">支付密码用于余额支付、提现等敏感操作，请设置6位数字密码。</view>
    <view class="reset-box">
      <text class="reset-title">忘记支付密码？短信重置</text>
      <u-input v-model="resetForm.phone" placeholder="手机号" type="number" />
      <view class="code-row"><u-input v-model="resetForm.code" placeholder="验证码" type="number" /><button size="mini" :disabled="resetSending" @tap="sendResetCode">获取验证码</button></view>
      <u-input v-model="resetForm.newPassword" placeholder="新的6位数字密码" type="password" maxlength="6" />
      <button class="reset-btn" :loading="resetting" @tap="handleReset">短信重置支付密码</button>
    </view>
    <view class="form-box">
      <u-form ref="formRef" :model="formData" :rules="rules">
        <u-form-item label="当前密码" prop="oldPassword" required>
          <u-input v-model="formData.oldPassword" type="password" placeholder="未设置可留空" />
        </u-form-item>
        <u-form-item label="新支付密码" prop="newPassword" required>
          <u-input v-model="formData.newPassword" type="password" placeholder="6位数字" maxlength="6" />
        </u-form-item>
        <u-form-item label="确认密码" prop="confirmPassword" required>
          <u-input v-model="formData.confirmPassword" type="password" placeholder="再次输入6位数字" maxlength="6" />
        </u-form-item>
      </u-form>
    </view>

    <view class="btn-box">
      <button class="submit-btn" :loading="submitting" @tap="handleSubmit">确认设置</button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { resetPaymentPassword, sendCode, setPaymentPassword } from '@/api/auth'
import { logger } from '@/utils/logger'

const formRef = ref<any>(null)
const submitting = ref(false)
const resetSending = ref(false)
const resetting = ref(false)
const resetForm = ref({ phone: '', code: '', newPassword: '' })
const formData = ref({
  oldPassword: '',
  newPassword: '',
  confirmPassword: ''
})

const numberPattern = /^\d{6}$/

const validateConfirm = (_rule: unknown, value: string, callback: (error?: string) => void) => {
  if (value !== formData.value.newPassword) {
    callback('两次密码输入不一致')
  } else {
    callback()
  }
}

const rules = {
  newPassword: {
    rules: [
      { required: true, errorMessage: '请输入6位数字密码' },
      { pattern: numberPattern, errorMessage: '支付密码必须为6位数字' }
    ]
  },
  confirmPassword: {
    rules: [
      { required: true, errorMessage: '请确认支付密码' },
      { validator: validateConfirm }
    ]
  }
}

const handleSubmit = () => {
  formRef.value.validate().then(() => {
    submitting.value = true
    return setPaymentPassword({ oldPassword: formData.value.oldPassword || undefined, newPassword: formData.value.newPassword }).then(() => {
      submitting.value = false
      uni.showToast({ title: '设置成功', icon: 'success' })
      setTimeout(() => uni.navigateBack(), 1500)
    }).catch((error) => {
      logger.error('设置支付密码失败', error)
      uni.showToast({ title: error instanceof Error ? error.message : '设置失败', icon: 'none' })
    }).finally(() => { submitting.value = false })
  }).catch(() => {
    uni.showToast({ title: '请完善信息', icon: 'none' })
  })
}
const sendResetCode = async () => {
  if (!/^1[3-9]\d{9}$/.test(resetForm.value.phone)) return uni.showToast({ title: '请输入正确手机号', icon: 'none' })
  resetSending.value = true
  try { await sendCode(resetForm.value.phone, 'payment-password-reset'); uni.showToast({ title: '验证码已发送', icon: 'success' }) } catch (error) { uni.showToast({ title: error instanceof Error ? error.message : '发送失败', icon: 'none' }) } finally { resetSending.value = false }
}
const handleReset = async () => {
  if (!/^1[3-9]\d{9}$/.test(resetForm.value.phone) || !resetForm.value.code || !numberPattern.test(resetForm.value.newPassword)) return uni.showToast({ title: '请填写手机号、验证码和6位新密码', icon: 'none' })
  resetting.value = true
  try { await resetPaymentPassword(resetForm.value); uni.showToast({ title: '重置成功，请使用新密码', icon: 'success' }); resetForm.value = { phone: '', code: '', newPassword: '' } } catch (error) { uni.showToast({ title: error instanceof Error ? error.message : '重置失败', icon: 'none' }) } finally { resetting.value = false }
}
</script>

<style scoped lang="scss">
.password-page {
  min-height: 100vh;
  background-color: $uni-bg-color;
  padding: $uni-spacing-xl;
}

.tips {
  background-color: rgba($uni-color-success, 0.1);
  color: $uni-color-success;
  padding: $uni-spacing-lg $uni-spacing-xl;
  border-radius: $uni-radius-md;
  font-size: $uni-font-size-sm;
  line-height: 1.6;
}

.form-box {
  margin-top: $uni-spacing-xl;
  background-color: $uni-bg-color-card;
  border-radius: $uni-radius-lg;
  padding: $uni-spacing-xl;
  box-shadow: $uni-shadow-card;
}

.btn-box {
  margin: 60rpx $uni-spacing-xl;
}

.submit-btn {
  background: $uni-color-primary-gradient;
  color: $uni-text-color-inverse;
  font-size: $uni-font-size-lg;
  border-radius: $uni-radius-btn;
  height: 88rpx;
  line-height: 88rpx;
  box-shadow: $uni-shadow-glow;
  transition: all 0.2s ease;

  &:active {
    transform: scale(0.98);
    opacity: 0.9;
  }

  &::after {
    border: none;
  }
}
</style>

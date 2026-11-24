<template>
  <view class="password-page">
    <view class="tips">支付密码用于余额支付、提现等敏感操作，请设置6位数字密码。</view>
    <view v-if="configured !== false" class="reset-box">
      <text class="reset-title">忘记支付密码？短信重置</text>
      <u-input v-model="resetForm.phone" placeholder="手机号" type="number" />
      <view class="code-row"><u-input v-model="resetForm.code" placeholder="验证码" type="number" /><button size="mini" :disabled="resetSending" @tap="sendResetCode">获取验证码</button></view>
      <u-input v-model="resetForm.newPassword" placeholder="新的6位数字密码" type="password" maxlength="6" />
      <button class="reset-btn" :loading="resetting" @tap="handleReset">短信重置支付密码</button>
    </view>
    <view class="form-box">
      <u-form ref="formRef" :model="formData" :rules="rules">
        <u-form-item v-if="configured !== false" label="当前密码" prop="oldPassword" :required="configured === true">
          <u-input v-model="formData.oldPassword" type="password" placeholder="请输入当前支付密码" />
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
import { onShow } from '@dcloudio/uni-app'
import { getPaymentPasswordStatus, resetPaymentPassword, sendCode, setPaymentPassword } from '@/api/auth'

const formRef = ref<any>(null)
const configured = ref<boolean | null>(null)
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

onShow(() => {
  void getPaymentPasswordStatus().then(value => { configured.value = value }).catch(() => { configured.value = null })
})

const handleSubmit = async () => {
  if (submitting.value) return
  submitting.value = true
  try {
    await formRef.value.validate()
    if (configured.value === true && !numberPattern.test(formData.value.oldPassword)) {
      uni.showToast({ title: '请输入当前6位支付密码', icon: 'none' })
      return
    }
    await setPaymentPassword({ oldPassword: formData.value.oldPassword || undefined, newPassword: formData.value.newPassword })
    formData.value = { oldPassword: '', newPassword: '', confirmPassword: '' }
    uni.navigateBack({ success: () => uni.showToast({ title: '设置成功', icon: 'success' }) })
  } catch (error) {
    uni.showToast({ title: error instanceof Error ? error.message : '请检查支付密码后重试', icon: 'none' })
  } finally {
    submitting.value = false
  }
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

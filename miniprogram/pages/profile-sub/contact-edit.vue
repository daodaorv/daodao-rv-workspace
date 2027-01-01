<template>
  <view class="contact-edit-page">
    <view class="form-container">
      <u-form ref="form" :model="formData" :rules="rules" label-width="160">
        <u-form-item label="姓名" prop="name" required>
          <u-input v-model="formData.name" placeholder="请输入真实姓名" border="none" />
        </u-form-item>
        <u-form-item label="手机号" prop="phone" required>
          <u-input v-model="formData.phone" placeholder="请输入手机号" type="number" maxlength="11" border="none" />
        </u-form-item>
        <u-form-item label="身份证" prop="idCard" required>
          <u-input v-model="formData.idCard" placeholder="请输入身份证号码" maxlength="18" border="none" />
        </u-form-item>
        <u-form-item label="设为默认" prop="isDefault">
          <switch :checked="formData.isDefault" @change="handleSwitchChange" color="#FF8A1F" style="transform: scale(0.8)" />
        </u-form-item>
      </u-form>
    </view>

    <view class="footer-btn">
      <button class="submit-btn" @tap="handleSubmit" :loading="submitting">保存</button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { logger } from '@/utils/logger';
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { useContactStore } from '@/stores/contact'

const contactStore = useContactStore()
const form = ref<any>(null)
const submitting = ref(false)
const isEdit = ref(false)
const contactId = ref('')

const formData = ref({
  name: '',
  phone: '',
  idCard: '',
  isDefault: false
})

const rules = {
  name: {
    rules: [{ required: true, errorMessage: '请输入姓名' }]
  },
  phone: {
    rules: [
      { required: true, errorMessage: '请输入手机号' },
      { pattern: /^1[3-9]\d{9}$/, errorMessage: '手机号格式不正确' }
    ]
  },
  idCard: {
    rules: [
      { required: true, errorMessage: '请输入身份证号' },
      { pattern: /(^\d{15}$)|(^\d{18}$)|(^\d{17}(\d|X|x)$)/, errorMessage: '身份证号格式不正确' }
    ]
  }
}

onLoad(async (options: any) => {
  if (options.id) {
    isEdit.value = true
    contactId.value = options.id
    uni.setNavigationBarTitle({ title: '编辑联系人' })

    if (!contactStore.contactList.length) {
      await contactStore.fetchContacts()
    }

    // ID 类型转换：确保比较时类型一致
    const contact = contactStore.contactList.find((c: any) => String(c.id) === String(options.id))
    if (contact) {
      formData.value = {
        name: contact.name || '',
        phone: contact.phone || '',
        idCard: contact.idCard || '',
        isDefault: !!contact.isDefault
      }
    } else {
      uni.showToast({ title: '联系人不存在', icon: 'none' })
      setTimeout(() => uni.navigateBack(), 1500)
    }
  } else {
    uni.setNavigationBarTitle({ title: '添加联系人' })
    formData.value = {
      name: '',
      phone: '',
      idCard: '',
      isDefault: false
    }
  }
})

const handleSwitchChange = (e: any) => {
  formData.value.isDefault = e.detail.value
}

const handleSubmit = () => {
  form.value.validate().then(async () => {
    submitting.value = true
    let success = false

    if (isEdit.value) {
      success = await contactStore.editContact(contactId.value, formData.value)
    } else {
      success = await contactStore.addContact(formData.value)
    }

    submitting.value = false

    if (success) {
      uni.showToast({
        title: '保存成功',
        icon: 'success'
      })
      setTimeout(() => {
        uni.navigateBack()
      }, 1500)
    } else {
      uni.showToast({
        title: '保存失败',
        icon: 'none'
      })
    }
  }).catch((err: any) => {
    logger.debug('表单校验失败', err)
  })
}
</script>

<style scoped lang="scss">
.contact-edit-page {
  min-height: 100vh;
  background-color: var(--dd-bg);
  padding: $uni-spacing-xl;
}

.form-container {
  background-color: var(--dd-surface);
  border-radius: $uni-radius-lg;
  padding: $uni-spacing-xl;
  box-shadow: var(--dd-shadow-card);
}

.upload-wrapper {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: flex-start;
}

.footer-btn {
  margin-top: 60rpx;
}

.submit-btn {
  background: var(--dd-action-primary);
  color: var(--dd-action-primary-text);
  font-size: $uni-font-size-lg;
  border-radius: $uni-radius-btn;
  height: 88rpx;
  line-height: 88rpx;
  box-shadow: var(--dd-shadow-card);
  transition: all 0.2s ease;

  &:active {
    transform: scale(0.98);
    opacity: 0.9;
  }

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

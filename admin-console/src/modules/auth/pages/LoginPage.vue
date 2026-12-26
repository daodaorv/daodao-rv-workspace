<template>
  <div class="login">
    <section class="hero">
      <p class="hero__eyebrow">PC 管理端登录</p>
      <h1>让审核、履约和配置回到同一张工作台</h1>
      <p class="hero__copy">
        当前首期只先打通跨端闭环最关键的后台能力：登录、工作台、城市门店与后续模块扩展入口。
      </p>
    </section>

    <section class="panel">
      <h2>登录管理端</h2>
      <router-link v-if="cooperationServiceEnabled && !handoffServicesEnabled" :to="{ name: 'partner-service-applications' }" @click="intent.clear">合作商服务申请</router-link>
      <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />
      <el-alert v-if="successMessage" type="success" :closable="false" :title="successMessage" />
      <el-form @submit.prevent="handleSubmit">
        <el-form-item label="手机号">
          <el-input v-model="form.phone" placeholder="请输入手机号" />
        </el-form-item>
        <el-form-item label="密码">
          <el-input v-model="form.password" type="password" placeholder="请输入密码" show-password />
        </el-form-item>
        <el-button type="primary" size="large" class="submit" :loading="loading" @click="handleSubmit">
          进入工作台
        </el-button>
      </el-form>
      <ConsentPanel ref="consentPanel" :account="consentAccount" :locked="loading" />
    </section>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElAlert, ElButton, ElForm, ElFormItem, ElInput, ElMessageBox } from 'element-plus'
import ConsentPanel from '@/shared/components/ConsentPanel.vue'
import { useAuthStore } from '@/stores/auth'
import { cooperationServiceEnabled, handoffServicesEnabled } from '@/config/business-features'
import { createLoginConsentIntent } from '../../../../../shared/ui/consent-panel'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const loading = ref(false)
const errorMessage = ref('')
const successMessage = ref('')
const consentPanel = ref<InstanceType<typeof ConsentPanel> | null>(null)
const consentAccount = () => authStore.profile?.id ?? ''

const form = reactive({
  phone: '',
  password: '',
})
const intent = createLoginConsentIntent(() => consentPanel.value)
watch(() => form.phone, intent.clear, { flush: 'sync' })

async function handleSubmit() {
  if (loading.value) return
  errorMessage.value = ''
  successMessage.value = ''
  if (!form.phone.trim() || !form.password) {
    errorMessage.value = !form.phone.trim() ? '请输入手机号' : '请输入密码'
    return
  }
  const attempt = intent.capture()
  loading.value = true

  try {
    await authStore.login({
      phone: form.phone,
      password: form.password
    })

    const account = consentAccount()
    const notice = attempt.current() && await consentPanel.value?.confirmAfterLogin(attempt.selected, account, attempt.current)
    if (notice && attempt.current() && account === consentAccount()) {
      await ElMessageBox.alert(notice, '协议确认提示', { confirmButtonText: '知道了', showClose: false })
        .catch(() => undefined)
    }
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/'
    router.push(authStore.permissionSet.has('handoff.orders.self') ? '/cooperation-services/orders' : redirect)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '登录失败'
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.login {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(320px, 420px);
  gap: 24px;
  min-height: 100vh;
  padding: 28px;
}

.hero,
.panel {
  border-radius: 28px;
  border: 1px solid var(--dd-line);
  background: var(--dd-card);
  backdrop-filter: blur(16px);
}

.hero {
  padding: 36px;
  display: flex;
  flex-direction: column;
  justify-content: end;
  background: var(--dd-nav);
  color: var(--dd-bg);
}

.hero__eyebrow {
  margin: 0 0 16px;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  font-size: 12px;
}

.hero h1 {
  margin: 0;
  max-width: 11ch;
  font-size: clamp(34px, 5vw, 64px);
  line-height: 1.02;
}

.hero__copy {
  margin: 20px 0 0;
  max-width: 34rem;
  line-height: 1.7;
}

.panel {
  display: grid;
  gap: 16px;
  padding: 32px 28px;
  align-self: center;
}

.panel h2 {
  margin: 0;
  font-size: 28px;
}

.submit {
  width: 100%;
}

@media (max-width: 900px) {
  .login {
    grid-template-columns: 1fr;
    padding: 16px;
  }
}
</style>

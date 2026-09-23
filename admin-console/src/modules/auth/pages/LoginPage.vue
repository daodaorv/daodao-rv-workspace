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
      <h2>{{ mode === 'login' ? '登录管理端' : '申请管理端账号' }}</h2>
      <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />
      <el-alert v-if="successMessage" type="success" :closable="false" :title="successMessage" />
      <div class="mode-switch">
        <el-button text :type="mode === 'login' ? 'primary' : 'info'" @click="mode = 'login'">账号登录</el-button>
        <el-button text :type="mode === 'register' ? 'primary' : 'info'" @click="mode = 'register'">申请注册</el-button>
      </div>
      <el-form @submit.prevent="handleSubmit">
        <el-form-item v-if="mode === 'register'" label="姓名 / 昵称">
          <el-input v-model="form.applicantName" placeholder="请输入姓名或昵称" />
        </el-form-item>
        <el-form-item label="手机号">
          <el-input v-model="form.phone" placeholder="13900000000" />
        </el-form-item>
        <el-form-item label="密码">
          <el-input v-model="form.password" type="password" placeholder="请输入密码" show-password />
        </el-form-item>
        <el-form-item v-if="mode === 'register'" label="申请说明">
          <el-input v-model="form.reason" type="textarea" placeholder="请说明申请原因，岗位由后台审核时分配" />
        </el-form-item>
        <el-button type="primary" size="large" class="submit" :loading="loading" @click="handleSubmit">
          {{ mode === 'login' ? '进入工作台' : '提交注册申请' }}
        </el-button>
      </el-form>
    </section>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElAlert, ElButton, ElForm, ElFormItem, ElInput } from 'element-plus'
import { useAuthStore } from '@/stores/auth'
import { registerPcAdminApplication } from '@/api/auth'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const loading = ref(false)
const errorMessage = ref('')
const successMessage = ref('')
const mode = ref<'login' | 'register'>('login')

const form = reactive({
  phone: '13900000000',
  password: 'Passw0rd!',
  applicantName: '',
  reason: ''
})

async function handleSubmit() {
  loading.value = true
  errorMessage.value = ''
  successMessage.value = ''

  try {
    if (mode.value === 'register') {
      const result = await registerPcAdminApplication(form)
      successMessage.value = `${result.message}，申请单号：${result.applicationNo}`
      mode.value = 'login'
      return
    }
    await authStore.login({
      phone: form.phone,
      password: form.password
    })

    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/'
    router.push(redirect)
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
  background:
    radial-gradient(circle at top right, rgba(217, 111, 50, 0.24), transparent 30%),
    linear-gradient(135deg, #18304d, #223854 58%, #d96f32 140%);
  color: #fff8ee;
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
  color: rgba(255, 248, 238, 0.86);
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

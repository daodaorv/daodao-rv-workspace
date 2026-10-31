<template>
  <main class="login-page">
    <section class="login-card">
      <p class="login-kicker">PC 管理端</p>
      <h1>登录运营控制台</h1>
      <p class="login-subtitle">使用平台账号登录运营控制台。</p>

      <p v-if="errorMessage" class="login-error" role="alert">{{ errorMessage }}</p>

      <form class="login-form" @submit.prevent="handleSubmit">
        <label>
          <span>手机号</span>
          <input v-model="phone" type="text" placeholder="13800138000" />
        </label>
        <label>
          <span>密码</span>
          <input v-model="password" type="password" placeholder="请输入密码" />
        </label>
        <button type="submit">进入控制台</button>
      </form>
    </section>
  </main>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const phone = ref('13800138000')
const password = ref('Passw0rd!')
const errorMessage = ref('')

async function handleSubmit() {
  errorMessage.value = ''
  try {
    await authStore.login({ phone: phone.value, password: password.value })
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/dashboard'
    await router.push(redirect)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '登录失败，请稍后重试'
  }
}
</script>

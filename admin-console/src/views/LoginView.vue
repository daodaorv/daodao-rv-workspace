<template>
  <main class="login-page">
    <section class="login-card">
      <p class="login-kicker">PC 管理端</p>
      <h1>登录运营控制台</h1>
      <p class="login-subtitle">当前为首期骨架，后续将接入真实 RBAC 与后端认证。</p>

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
import { useSessionStore } from '../stores/session'

const route = useRoute()
const router = useRouter()
const session = useSessionStore()

const phone = ref('13800138000')
const password = ref('Passw0rd!')

function handleSubmit() {
  session.signIn(`stub-token-${phone.value}`, '平台管理员')
  const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/dashboard'
  router.push(redirect)
}
</script>

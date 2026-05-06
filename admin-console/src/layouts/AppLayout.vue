<template>
  <div class="app-shell">
    <aside class="nav-panel">
      <div class="brand">
        <span class="brand-kicker">DAODAO RV</span>
        <strong>运营控制台</strong>
      </div>
      <nav class="menu">
        <RouterLink v-for="item in menuItems" :key="item.to" :to="item.to" class="menu-item">
          {{ item.label }}
        </RouterLink>
      </nav>
    </aside>

    <main class="content-panel">
      <header class="toolbar">
        <div>
          <p class="toolbar-kicker">跨端运营闭环</p>
          <h1>{{ currentTitle }}</h1>
        </div>
        <button class="ghost-button" type="button" @click="signOut">退出</button>
      </header>

      <section class="page-slot">
        <router-view />
      </section>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useSessionStore } from '../stores/session'

const route = useRoute()
const router = useRouter()
const session = useSessionStore()

const menuItems = [
  { to: '/dashboard', label: '工作台' },
  { to: '/users', label: '用户与账号' },
  { to: '/orders', label: '订单与履约' },
  { to: '/vehicles', label: '车辆与资源' }
]

const titleMap: Record<string, string> = {
  dashboard: '工作台',
  users: '用户与账号',
  orders: '订单与履约',
  vehicles: '车辆与资源'
}

const currentTitle = computed(() => titleMap[String(route.name)] ?? '运营控制台')

function signOut() {
  session.signOut()
  router.push('/login')
}
</script>

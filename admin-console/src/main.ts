import { createApp } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import '../../shared/ui/direction-b.css'
import './styles/main.css'
import App from './App.vue'
import { router } from './router'
import { useAuthStore } from './stores/auth'

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.use(ElementPlus)

const authStore = useAuthStore(pinia)
void authStore.restoreSession().then(() => {
  app.use(router)
  app.mount('#app')
})

window.addEventListener('daodao-admin-auth-expired', () => {
  const currentRoute = router.currentRoute.value
  if (!currentRoute.meta.requiresAuth) return
  router.replace({ name: 'login', query: { redirect: currentRoute.fullPath } }).catch(() => undefined)
})

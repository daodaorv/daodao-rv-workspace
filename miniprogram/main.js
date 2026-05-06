import App from './App'
import pinia from './stores'
import { patchSocketCloseForMiniProgram } from './utils/socket-close'

// WeChat rejects actively closing a socket with reserved status codes like 1006.
// In development, the uni runtime log socket can still attempt that, so normalize
// close codes before any socket task is used.
// #ifdef MP-WEIXIN
patchSocketCloseForMiniProgram()
// #endif

// #ifndef VUE3
import Vue from 'vue'
Vue.config.productionTip = false
App.mpType = 'app'
const app = new Vue({
  ...App
})
app.$mount()
// #endif

// #ifdef VUE3
import { createSSRApp } from 'vue'
import uviewPlus from 'uview-plus'
export function createApp() {
  const app = createSSRApp(App)
  app.use(pinia)
  app.use(uviewPlus)
  return {
    app
  }
}
// #endif

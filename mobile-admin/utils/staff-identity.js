import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { request, requireSession } from './api.js'

export function useStaffIdentity({ loadOnShow = true } = {}) {
  const identity = ref(null)
  const identityError = ref('')
  let version = 0

  async function loadIdentity() {
    const current = ++version
    identity.value = null
    identityError.value = ''
    if (!requireSession()) return
    try {
      const profile = await request('/v1/users/profile')
      if (current !== version) return
      identity.value = {
        nickname: profile.nickname || '员工账号',
        roles: profile.roles.map(role => role.name).join('、') || '未配置角色',
        permissions: profile.permissions || [],
        hasStore: Boolean(profile.adminStoreId),
        isPlatformStaff: !profile.adminStoreId && !profile.roles.some(role => role.code === 'store_operator'),
        isPlatform: profile.roles.some(role => role.code === 'pc_admin'),
        store: profile.adminStoreId ? '正在读取' : '未绑定门店',
      }
      if (profile.adminStoreId) {
        const store = await request('/v1/stores/' + encodeURIComponent(profile.adminStoreId))
        if (current === version) identity.value.store = store.name
      }
      return current === version
    } catch (cause) {
      if (current !== version) return
      if (identity.value) identity.value.store = '门店资料暂不可用'
      identityError.value = cause.message
      return Boolean(identity.value)
    }
  }

  if (loadOnShow) onShow(loadIdentity)
  return { identity, identityError, loadIdentity }
}

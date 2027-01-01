import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { request, requireSession } from './api.js'

export function canAccessParkingCustody(identity) {
  return Boolean((identity?.isPlatform || identity?.hasStore) && identity.permissions?.includes('hosting.parking.intake'))
}

export function useStaffIdentity({ loadOnShow = true } = {}) {
  const identity = ref(null)
  const identityError = ref('')
  let version = 0

  async function loadIdentity(knownWorkspace) {
    const current = ++version
    identity.value = null
    identityError.value = ''
    if (!requireSession()) return
    try {
      const [profile, workspace] = await Promise.all([request('/v1/users/profile'), knownWorkspace?.scope ? knownWorkspace : request('/v1/auth/workspace')])
      if (current !== version) return
      const store = workspace.stores.find(item => item.id === workspace.currentStoreId)
      identity.value = {
        accountId: profile.id,
        salesHeadquarters: workspace.scope === 'headquarters' && !workspace.currentStoreId,
        nickname: profile.nickname || '员工账号',
        roles: profile.roles.map(role => role.name).join('、') || '未配置角色',
        permissions: profile.permissions || [],
        canExecuteServiceWorkOrders: profile.canExecuteServiceWorkOrders === true,
        hasStore: workspace.scope === 'store' && Boolean(store),
        isPlatformStaff: workspace.scope === 'headquarters',
        isPlatform: workspace.scope === 'headquarters',
        store: store?.name || (workspace.scope === 'headquarters' ? '总部' : '请选择工作门店'),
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

import { salesAccess, salesCodes } from './sales-access'
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { accessToken, bindSessionAccount, endSession, restoreAccess, setAccessToken } from '@/api/session'
import { fetchProfile, fetchWorkspace, loginWithPassword } from '@/api/auth'
import type { LoginParams, UserProfile } from '@/api/types/auth'

export const AUTH_STORAGE_KEY = 'daodao-admin-auth'

export const useAuthStore = defineStore('auth', () => {
  const token = accessToken
  const profile = ref<UserProfile | null>(null)

  const isAuthenticated = computed(() => token.value.length > 0)
  const displayName = computed(() => profile.value?.realName || profile.value?.nickname || '运营主管')
  const salesHeadquarters = ref(false)
  const permissionSet = computed(() => new Set(profile.value?.permissions.filter(code => salesHeadquarters.value || !salesCodes.includes(code)) ?? []))
  const sales = computed(() => salesAccess(permissionSet.value, salesHeadquarters.value))

  async function refreshProfile() {
    salesHeadquarters.value = false
    const next = await fetchProfile()
    if (next.permissions.some(code => salesCodes.includes(code))) {
      const workspace = await fetchWorkspace().catch(() => null)
      salesHeadquarters.value = workspace?.scope === 'headquarters' && !workspace.currentStoreId
    }
    profile.value = next
    bindSessionAccount(profile.value.id)
    return profile.value
  }

  async function login(params: LoginParams) {
    const payload = await loginWithPassword(params)
    setAccessToken(payload.token)
    bindSessionAccount(payload.user.id)
    await refreshProfile()
    return true
  }

  async function restoreSession() {
    try {
      localStorage.removeItem(AUTH_STORAGE_KEY)
      if (!await restoreAccess()) return false
      await refreshProfile()
      return true
    } catch {
      setAccessToken('')
      profile.value = null
      return false
    }
  }

  async function logout() {
    profile.value = null
    await endSession()
  }

  function hasPermission(actionCode?: string | null) {
    if (!actionCode) {
      return true
    }
    return permissionSet.value.has(actionCode)
  }

  return {
    token,
    profile,
    permissionSet,
    sales,
    salesHeadquarters,
    displayName,
    isAuthenticated,
    hasPermission,
    refreshProfile,
    login,
    restoreSession,
    logout
  }
})

import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { assertProfilePayload, fetchProfile, loginWithPassword } from '@/api/auth'
import type { LoginParams, UserProfile } from '@/api/types/auth'

export const AUTH_STORAGE_KEY = 'daodao-admin-auth'

interface StoredSession {
  token: string
  refreshToken: string
  profile: UserProfile | null
}

function readStoredSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY)
    const stored = raw ? JSON.parse(raw) as StoredSession : null

    if (!stored || typeof stored.token !== 'string' || !stored.token.trim()) {
      localStorage.removeItem(AUTH_STORAGE_KEY)
      return null
    }

    if (typeof stored.refreshToken !== 'string') {
      localStorage.removeItem(AUTH_STORAGE_KEY)
      return null
    }

    if (stored.profile !== null) {
      assertProfilePayload(stored.profile)
    }

    return {
      token: stored.token.trim(),
      refreshToken: stored.refreshToken,
      profile: stored.profile
    }
  } catch {
    localStorage.removeItem(AUTH_STORAGE_KEY)
    return null
  }
}

export const useAuthStore = defineStore('auth', () => {
  const token = ref('')
  const refreshToken = ref('')
  const profile = ref<UserProfile | null>(null)

  const isAuthenticated = computed(() => token.value.length > 0)
  const displayName = computed(() => profile.value?.realName || profile.value?.nickname || '运营主管')
  const permissionSet = computed(() => new Set(profile.value?.permissions ?? []))

  function persistSession() {
    if (!token.value) {
      localStorage.removeItem(AUTH_STORAGE_KEY)
      return
    }

    localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({
        token: token.value,
        refreshToken: refreshToken.value,
        profile: profile.value
      } satisfies StoredSession)
    )
  }

  function hydrate() {
    const stored = readStoredSession()
    if (!stored) {
      return false
    }

    token.value = stored.token
    refreshToken.value = stored.refreshToken
    profile.value = stored.profile
    return true
  }

  async function refreshProfile() {
    const nextProfile = await fetchProfile()
    // The shared HTTP layer may rotate the refresh token while fetching the
    // profile. Re-read the persisted credentials before persisting the new
    // profile, otherwise this store can write the revoked token pair back.
    const rotatedSession = readStoredSession()
    if (rotatedSession) {
      token.value = rotatedSession.token
      refreshToken.value = rotatedSession.refreshToken
    }
    profile.value = nextProfile
    persistSession()
    return nextProfile
  }

  async function login(params: LoginParams) {
    const payload = await loginWithPassword(params)
    token.value = payload.token
    refreshToken.value = payload.refreshToken
    profile.value = payload.user
    persistSession()
    await refreshProfile()
    return true
  }

  async function restoreSession() {
    const restored = hydrate()
    if (!restored || !token.value) {
      return false
    }

    try {
      await refreshProfile()
      return true
    } catch {
      logout()
      return false
    }
  }

  function logout() {
    token.value = ''
    refreshToken.value = ''
    profile.value = null
    localStorage.removeItem(AUTH_STORAGE_KEY)
  }

  function hasPermission(actionCode?: string | null) {
    if (!actionCode) {
      return true
    }
    return permissionSet.value.has(actionCode)
  }

  return {
    token,
    refreshToken,
    profile,
    permissionSet,
    displayName,
    isAuthenticated,
    hasPermission,
    hydrate,
    refreshProfile,
    login,
    restoreSession,
    logout
  }
})

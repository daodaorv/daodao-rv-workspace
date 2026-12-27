import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore, AUTH_STORAGE_KEY } from '@/stores/auth'
import * as authApi from '@/api/auth'

vi.mock('@/api/auth', () => ({
  loginWithPassword: vi.fn(),
  fetchProfile: vi.fn(),
  assertProfilePayload: vi.fn((input: any) => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new Error('profile response malformed')
    }
  })
}))

const loginWithPasswordMock = vi.mocked(authApi.loginWithPassword)
const fetchProfileMock = vi.mocked(authApi.fetchProfile)

describe('auth store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    loginWithPasswordMock.mockReset()
    fetchProfileMock.mockReset()
  })

  it('logs in, refreshes profile, without persisting credentials', async () => {
    loginWithPasswordMock.mockResolvedValue({
      token: 'token-1',
      user: {
        id: 'user-1',
        nickname: '平台管理员',
        avatar: '',
        phone: '13900000000',
        gender: 0,
        roles: [{ id: 1, code: 'pc_admin', name: '平台管理员', type: 'admin' }],
        permissions: ['dashboard.view', 'system.roles.manage']
      },
      isNewUser: false
    })
    fetchProfileMock.mockResolvedValue({
      id: 'user-1',
      nickname: '门店运营',
      avatar: '',
      phone: '13900000000',
      gender: 0,
      realName: '张三',
      idCard: null,
      roles: [{ id: 1, code: 'pc_admin', name: '平台管理员', type: 'admin' }],
      permissions: ['dashboard.view', 'system.roles.manage']
    })

    const store = useAuthStore()

    await store.login({
      phone: '13900000000',
      password: 'Passw0rd!'
    })

    expect(loginWithPasswordMock).toHaveBeenCalledWith({
      phone: '13900000000',
      password: 'Passw0rd!'
    })
    expect(fetchProfileMock).toHaveBeenCalledTimes(1)
    expect(store.isAuthenticated).toBe(true)
    expect(store.displayName).toBe('张三')
    expect(store.permissionSet.has('dashboard.view')).toBe(true)
    expect(store.hasPermission('system.roles.manage')).toBe(true)
    expect(store.hasPermission('finance.view')).toBe(false)

    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull()
  })

  it('清理旧凭据并通过 Cookie 恢复会话', async () => {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ token: 'old' }))
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ code: 0, data: { token: 'fresh' } }) })
    vi.stubGlobal('fetch', fetch)
    try {
      const store = useAuthStore()
      fetchProfileMock.mockResolvedValue({ id: 'a', permissions: [] } as any)
      expect(await store.restoreSession()).toBe(true)
      expect(store.token).toBe('fresh')
      expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull()
      fetchProfileMock.mockRejectedValue(new Error('失效'))
      expect(await store.restoreSession()).toBe(false)
      expect(store.isAuthenticated).toBe(false)
      expect(store.profile).toBeNull()
    } finally { vi.unstubAllGlobals() }
  })
})

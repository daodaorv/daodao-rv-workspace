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

  it('logs in, refreshes profile, and persists the session', async () => {
    loginWithPasswordMock.mockResolvedValue({
      token: 'token-1',
      refreshToken: 'refresh-1',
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
      driverLicenseNo: null,
      driverLicenseFront: null,
      driverLicenseBack: null,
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

    expect(JSON.parse(localStorage.getItem(AUTH_STORAGE_KEY) ?? '{}')).toMatchObject({
      token: 'token-1',
      refreshToken: 'refresh-1',
      profile: {
        id: 'user-1',
        phone: '13900000000',
        realName: '张三',
        permissions: ['dashboard.view', 'system.roles.manage']
      }
    })
  })

  it('clears the session when restoring profile fails', async () => {
    localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({
        token: 'stale-token',
        refreshToken: 'stale-refresh',
        profile: null
      })
    )
    fetchProfileMock.mockRejectedValue(new Error('unauthorized'))

    const store = useAuthStore()

    await expect(store.restoreSession()).resolves.toBe(false)
    expect(store.isAuthenticated).toBe(false)
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull()
  })

  it('keeps credentials rotated by the HTTP layer during session restore', async () => {
    localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({ token: 'expired-token', refreshToken: 'refresh-1', profile: null })
    )
    fetchProfileMock.mockImplementation(async () => {
      localStorage.setItem(
        AUTH_STORAGE_KEY,
        JSON.stringify({ token: 'fresh-token', refreshToken: 'refresh-2', profile: null })
      )
      return {
        id: 'user-1',
        nickname: '门店运营',
        avatar: '',
        phone: '13900000000',
        gender: 0,
        realName: '张三',
        idCard: null,
        driverLicenseNo: null,
        driverLicenseFront: null,
        driverLicenseBack: null,
        roles: [{ id: 1, code: 'pc_admin', name: '平台管理员', type: 'admin' }],
        permissions: []
      }
    })

    const store = useAuthStore()
    await expect(store.restoreSession()).resolves.toBe(true)

    expect(store.token).toBe('fresh-token')
    expect(store.refreshToken).toBe('refresh-2')
    expect(JSON.parse(localStorage.getItem(AUTH_STORAGE_KEY) || '{}')).toMatchObject({
      token: 'fresh-token',
      refreshToken: 'refresh-2'
    })
  })

  it('hydrates valid stored profile sessions', () => {
    localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({
        token: ' token-1 ',
        refreshToken: 'refresh-1',
        profile: {
          id: 'user-1',
          nickname: '门店运营',
          avatar: '',
          phone: '13900000000',
          gender: 0,
          roles: [{ id: 1, code: 'pc_admin', name: '平台管理员', type: 'admin' }],
          permissions: ['dashboard.view', 'users.manage']
        }
      })
    )

    const store = useAuthStore()

    expect(store.hydrate()).toBe(true)
    expect(store.token).toBe('token-1')
    expect(store.refreshToken).toBe('refresh-1')
    expect(store.profile?.phone).toBe('13900000000')
    expect(store.hasPermission('users.manage')).toBe(true)
    expect(store.hasPermission('finance.view')).toBe(false)
  })

  it('does not hydrate malformed stored sessions', () => {
    const samples = [
      {
        token: '   ',
        refreshToken: 'refresh-1',
        profile: null
      },
      {
        token: 'token-1',
        refreshToken: 'refresh-1',
        profile: 'not-a-profile'
      },
      {
        token: 'token-1',
        refreshToken: 'refresh-1',
        profile: [{ phone: '13900000000' }]
      }
    ]

    for (const sample of samples) {
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(sample))
      const store = useAuthStore()

      expect(store.hydrate()).toBe(false)
      expect(store.isAuthenticated).toBe(false)
      expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull()

      setActivePinia(createPinia())
    }
  })
})

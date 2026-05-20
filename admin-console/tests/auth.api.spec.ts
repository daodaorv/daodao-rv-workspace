import { beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.fn<typeof fetch>()

vi.stubGlobal('fetch', fetchMock)

function createSuccessPayload<T>(data: T) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      code: 0,
      message: 'success',
      data
    })
  } as Response
}

describe('auth api', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem(
      'daodao-admin-auth',
      JSON.stringify({
        token: 'token-admin'
      })
    )
  })

  it('rejects malformed profile payloads before returning the current profile', async () => {
    const { fetchProfile } = await import('@/api/auth')

    fetchMock.mockResolvedValueOnce(createSuccessPayload('not-a-profile'))

    await expect(fetchProfile()).rejects.toThrow('profile response malformed')
  })

  it('rejects malformed login user payloads before returning a login session', async () => {
    const { loginWithPassword } = await import('@/api/auth')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        token: 'token-1',
        refreshToken: 'refresh-1',
        user: ['not-a-profile'],
        isNewUser: false
      })
    )

    await expect(
      loginWithPassword({
        phone: '13900000000',
        password: 'Passw0rd!'
      })
    ).rejects.toThrow('profile response malformed')
  })

  it('normalizes login credentials before request', async () => {
    const { loginWithPassword } = await import('@/api/auth')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        token: 'token-1',
        refreshToken: 'refresh-1',
        user: {
          id: 'user-1',
          nickname: 'admin',
          phone: '13900000000',
          avatar: '',
          permissions: [' dashboard.view ', 'system.roles.manage', '', 'dashboard.view']
        },
        isNewUser: false
      })
    )

    const payload = await loginWithPassword({
      phone: ' 13900000000 ',
      password: ' Passw0rd! '
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const init = fetchMock.mock.calls[0]?.[1]
    expect(JSON.parse(String(init?.body))).toEqual({
      phone: '13900000000',
      password: 'Passw0rd!'
    })
    expect(payload.user.permissions).toEqual(['dashboard.view', 'system.roles.manage'])
  })

  it('rejects malformed login credentials before request', async () => {
    const { loginWithPassword } = await import('@/api/auth')

    await expect(loginWithPassword({ phone: '   ', password: 'Passw0rd!' } as any)).rejects.toThrow(
      'phone is required'
    )
    await expect(loginWithPassword({ password: 'Passw0rd!' } as any)).rejects.toThrow('phone is required')
    await expect(loginWithPassword({ phone: 13900000000, password: 'Passw0rd!' } as any)).rejects.toThrow(
      'phone is required'
    )
    await expect(loginWithPassword({ phone: '13900000000', password: '   ' } as any)).rejects.toThrow(
      'password is required'
    )
    await expect(loginWithPassword({ phone: '13900000000' } as any)).rejects.toThrow('password is required')
    await expect(loginWithPassword({ phone: '13900000000', password: [] } as any)).rejects.toThrow(
      'password is required'
    )

    expect(fetchMock).not.toHaveBeenCalled()
  })
})

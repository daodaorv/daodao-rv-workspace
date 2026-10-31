import { beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.fn<typeof fetch>()

vi.stubGlobal('fetch', fetchMock)

function createResponse<T>(payload: T, options?: { ok?: boolean; status?: number }) {
  return {
    ok: options?.ok ?? true,
    status: options?.status ?? 200,
    json: async () => payload
  } as Response
}

function storeToken(token: unknown) {
  localStorage.setItem(
    'daodao-admin-auth',
    JSON.stringify({
      token
    })
  )
}

describe('http request', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
  })

  it('trims stored auth token before attaching the authorization header', async () => {
    const { request } = await import('@/api/http')

    storeToken('  token-1  ')
    fetchMock.mockResolvedValueOnce(
      createResponse({
        code: 0,
        message: 'success',
        data: {
          ok: true
        }
      })
    )

    await request('/v1/stores/cities')

    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers)
    expect(headers.get('authorization')).toBe('Bearer token-1')
  })

  it('omits authorization header when stored auth token is blank', async () => {
    const { request } = await import('@/api/http')

    storeToken('   ')
    fetchMock.mockResolvedValueOnce(
      createResponse({
        code: 0,
        message: 'success',
        data: {
          ok: true
        }
      })
    )

    await request('/v1/stores/cities')

    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers)
    expect(headers.has('authorization')).toBe(false)
  })

  it('omits authorization header when stored auth token is not a string', async () => {
    const { request } = await import('@/api/http')

    for (const token of [{ value: 'token-1' }, ['token-1'], 123]) {
      storeToken(token)
      fetchMock.mockResolvedValueOnce(
        createResponse({
          code: 0,
          message: 'success',
          data: {
            ok: true
          }
        })
      )

      await request('/v1/stores/cities')

      const headers = new Headers(fetchMock.mock.calls.at(-1)?.[1]?.headers)
      expect(headers.has('authorization')).toBe(false)
    }
  })

  it('keeps json content type for request bodies', async () => {
    const { request } = await import('@/api/http')

    storeToken('token-1')
    fetchMock.mockResolvedValueOnce(
      createResponse({
        code: 0,
        message: 'success',
        data: {
          ok: true
        }
      })
    )

    await request('/admin/v1/payments/review', {
      method: 'POST',
      body: JSON.stringify({
        orderNo: 'DD202604290001',
        action: 'approve'
      })
    })

    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers)
    expect(headers.get('authorization')).toBe('Bearer token-1')
    expect(headers.get('content-type')).toBe('application/json')
  })

  it('rejects backend error payloads without changing error semantics', async () => {
    const { request } = await import('@/api/http')

    fetchMock.mockResolvedValueOnce(
      createResponse(
        {
          code: 1001,
          message: 'invalid status',
          data: null
        },
        {
          ok: false,
          status: 422
        }
      )
    )

    await expect(request('/v1/orders/order-1')).rejects.toThrow('invalid status')
  })

  it('does not treat a failed login request as an expired authenticated session', async () => {
    const { request } = await import('@/api/http')
    localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: 'expired', refreshToken: 'refresh-1', profile: null }))
    fetchMock.mockResolvedValueOnce(createResponse({ code: 401, message: 'phone or password invalid', data: null }, { ok: false, status: 401 }))

    await expect(request('/v1/auth/login', { method: 'POST', body: JSON.stringify({ phone: '13900000000', password: 'wrong' }) })).rejects.toThrow('phone or password invalid')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem('daodao-admin-auth')).not.toBeNull()
  })

  it('refreshes an expired access token and retries the original request', async () => {
    const { request } = await import('@/api/http')
    localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: 'expired', refreshToken: 'refresh-1', profile: null }))
    fetchMock
      .mockResolvedValueOnce(createResponse({ code: 401, message: 'Authorization token expired', data: null }, { ok: false, status: 401 }))
      .mockResolvedValueOnce(createResponse({ code: 0, message: 'success', data: { token: 'fresh', refreshToken: 'refresh-2' } }))
      .mockResolvedValueOnce(createResponse({ code: 0, message: 'success', data: { ok: true } }))

    await expect(request('/v1/stores/cities')).resolves.toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(new Headers(fetchMock.mock.calls[2]?.[1]?.headers).get('authorization')).toBe('Bearer fresh')
    expect(JSON.parse(localStorage.getItem('daodao-admin-auth') || '{}').refreshToken).toBe('refresh-2')
  })

  it('clears an expired session and returns a Chinese re-login error when refresh is unavailable', async () => {
    const { request } = await import('@/api/http')
    localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: 'expired', profile: null }))
    fetchMock.mockResolvedValueOnce(createResponse({ code: 401, message: 'No Authorization was found in request.headers', data: null }, { ok: false, status: 401 }))

    await expect(request('/admin/v1/system/settings')).rejects.toThrow('登录状态已失效，请重新登录')
    expect(localStorage.getItem('daodao-admin-auth')).toBeNull()
  })
})

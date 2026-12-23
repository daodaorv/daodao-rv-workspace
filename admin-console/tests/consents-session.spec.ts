import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { confirmMyConsent, getMyConsents } from '@/api/consents'

const key = 'daodao-admin-auth'
const fetchMock = vi.fn<typeof fetch>()
const input = { businessType: 'user_agreement', version: 1, confirmed: true } as const
const credentials = (id: string) => ({ token: id, refreshToken: `refresh-${id}`, profile: { id } })
const login = (id: string) => localStorage.setItem(key, JSON.stringify(credentials(id)))
const response = (status: number, data: unknown = {}) => new Response(JSON.stringify({ code: status === 200 ? 0 : status, data }), { status })
function pendingResponse() {
  let resolve!: (value: Response) => void
  const promise = new Promise<Response>(done => { resolve = done })
  return { promise, resolve }
}
beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock.mockReset())
  login('A')
})
afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
})
it('A 确认后切换 B，迟到的 401 不能刷新或重发', async () => {
  const original = pendingResponse()
  fetchMock.mockReturnValueOnce(original.promise)
  const result = confirmMyConsent(input)
  login('B')
  original.resolve(response(401))
  await expect(result).rejects.toThrow('登录会话已切换')
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual(credentials('B'))
})
it.each([200, 401])('A 刷新期间换号，迟到的 %i 不能覆盖或清除 B，B 独立续期', async status => {
  const refresh = pendingResponse()
  fetchMock.mockResolvedValueOnce(response(401)).mockReturnValueOnce(refresh.promise)
  const result = confirmMyConsent(input)
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
  login('B')
  fetchMock.mockResolvedValueOnce(response(401)).mockResolvedValueOnce(response(200, credentials('B2'))).mockResolvedValueOnce(response(200, { records: [] }))
  await expect(getMyConsents()).resolves.toEqual({ records: [] })
  refresh.resolve(response(status, credentials('A2')))
  await expect(result).rejects.toThrow('登录会话已切换')
  expect(fetchMock).toHaveBeenCalledTimes(5)
  expect(fetchMock.mock.calls.map(([, options]) => options?.body).filter(body => body === JSON.stringify(input))).toHaveLength(1)
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ ...credentials('B2'), profile: { id: 'B' } })
})
it('同会话并发确认共用一次刷新，重试仍绑定原会话', async () => {
  fetchMock.mockResolvedValueOnce(response(401)).mockResolvedValueOnce(response(401))
    .mockResolvedValueOnce(response(200, credentials('A2'))).mockImplementation(async () => response(200, { records: [] }))
  await Promise.all([confirmMyConsent(input), confirmMyConsent(input)])
  expect(fetchMock).toHaveBeenCalledTimes(5)
  expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/refresh-token'))).toHaveLength(1)
  for (const [, options] of fetchMock.mock.calls.slice(-2)) {
    expect(new Headers(options?.headers).get('authorization')).toBe('Bearer A2')
    expect(options?.body).toBe(JSON.stringify(input))
  }
})
it('换号后丢弃原会话的本人记录', async () => {
  const original = pendingResponse()
  fetchMock.mockReturnValueOnce(original.promise)
  const result = getMyConsents()
  login('B')
  original.resolve(response(200, { records: [{}] }))
  await expect(result).rejects.toThrow('登录会话已切换')
})

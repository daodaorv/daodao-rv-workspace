import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

describe('君子签管理端检查权限与响应', () => {
  it('匿名与客户禁止检查，管理员可检查且不回传凭证；短期重复请求合并', async () => {
    vi.stubEnv('JUNZIQIAN_APP_KEY', 'test-key')
    vi.stubEnv('JUNZIQIAN_APP_SECRET', 'test-secret')
    vi.stubEnv('JUNZIQIAN_ORGANIZATION_EMAIL', 'test@example.test')
    const transport = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('{"success":true}'))
      .mockResolvedValueOnce(new Response('{"success":true,"data":{"status":0}}'))
    vi.stubGlobal('fetch', transport)
    const app = await createApp()
    const url = '/api/admin/v1/system/settings/contract/junziqian-check'
    try {
      expect((await app.inject({ method: 'POST', url })).statusCode).toBe(401)
      for (const phone of ['13800000000', '13900000000']) {
        const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
        const token = login.json().data.token
        const response = await app.inject({ method: 'POST', url, headers: { authorization: `Bearer ${token}` } })
        if (phone === '13800000000') {
          expect(response.statusCode).toBe(403)
          expect(transport).not.toHaveBeenCalled()
        } else {
          expect(response.statusCode).toBe(200)
          expect(response.json().data).toMatchObject({ connectivity: 'passed', organization: 'pending', signingEnabled: false })
          expect(response.body).not.toContain('test-secret')
          expect(response.body).not.toContain('test@example.test')
          await app.inject({ method: 'POST', url, headers: { authorization: `Bearer ${token}` } })
          expect(transport).toHaveBeenCalledTimes(2)
        }
      }
    } finally { await app.close() }
  })
})

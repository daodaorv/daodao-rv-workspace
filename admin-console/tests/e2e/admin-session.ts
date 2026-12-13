import { test as base, expect, type APIRequestContext } from '@playwright/test'

type AdminSession = { token: string; refreshToken: string; user: Record<string, unknown> }

export async function loginSession(client: APIRequestContext, phone: string): Promise<AdminSession> {
  const login = () => client.post(`${process.env.ADMIN_CONSOLE_E2E_API_BASE_URL}/v1/auth/login`, {
    data: { phone, password: 'Passw0rd!' }
  })
  let response = await login()
  if (response.status() === 429) {
    const retrySeconds = Number(response.headers()['retry-after'] ?? 60)
    if (Number.isFinite(retrySeconds) && retrySeconds >= 0 && retrySeconds <= 60) {
      await new Promise(resolve => setTimeout(resolve, (retrySeconds + 1) * 1000))
      response = await login()
    }
  }
  await expect(response).toBeOK()
  return (await response.json()).data
}

// Independent browser contexts can share a login for read-only identity setup.
// Never relax the real login endpoint's IP rate limit for the test runner.
export const test = base.extend<{}, { adminSession: AdminSession }>({
  adminSession: [async ({ playwright }, use) => {
    const client = await playwright.request.newContext()
    try {
      await use(await loginSession(client, '13900000000'))
    } finally {
      await client.dispose()
    }
  }, { scope: 'worker', timeout: 90_000 }]
})

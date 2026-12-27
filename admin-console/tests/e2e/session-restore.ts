import type { BrowserContext, Page } from '@playwright/test'

// Business fixtures share an existing bearer with their API setup. Rotating it would revoke that setup session.
export async function mockSessionRestore(target: Page | BrowserContext, token: string) {
  await target.route('**/api/v1/auth/refresh-token', route => route.fulfill({ json: { code: 0, data: { token } } }))
}

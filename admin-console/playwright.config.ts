import { defineConfig, devices } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { resolveAdminE2ETarget } from '../scripts/admin-e2e-target.mjs'

const adminConsoleDir = fileURLToPath(new URL('.', import.meta.url))
const e2eTarget = resolveAdminE2ETarget(process.env)
const frontendPort = Number(process.env.ADMIN_CONSOLE_E2E_FRONTEND_PORT ?? 5173)
const backendApiBaseUrl = e2eTarget.apiBaseUrl
// Local runs use installed Chrome; CI installs Playwright Chromium explicitly.
const browserChannel = process.env.ADMIN_CONSOLE_E2E_BROWSER_CHANNEL || (process.env.CI ? undefined : 'chrome')

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  retries: 0,
  workers: 1,
  use: {
    baseURL: `http://127.0.0.1:${frontendPort}`,
    trace: 'retain-on-failure'
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        channel: browserChannel
      }
    }
  ],
  webServer: [
    {
      command: `npm run dev -- --host 0.0.0.0 --port ${frontendPort} --strictPort`,
      cwd: adminConsoleDir,
      port: frontendPort,
      reuseExistingServer: false,
      env: {
        ...process.env,
        VITE_API_BASE_URL: backendApiBaseUrl,
        VITE_UNIFIED_ACCEPTANCE_ENABLED: 'true'
      },
      timeout: 120_000
    }
  ]
})

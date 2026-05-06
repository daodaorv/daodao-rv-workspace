import { defineConfig, devices } from '@playwright/test'
import { fileURLToPath } from 'node:url'

const adminConsoleDir = fileURLToPath(new URL('.', import.meta.url))
const backendDir = fileURLToPath(new URL('../backend', import.meta.url))
const backendPort = Number(process.env.ADMIN_CONSOLE_E2E_BACKEND_PORT ?? process.env.PORT ?? 3001)
const frontendPort = Number(process.env.ADMIN_CONSOLE_E2E_FRONTEND_PORT ?? 5173)

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  retries: 0,
  use: {
    baseURL: `http://127.0.0.1:${frontendPort}`,
    trace: 'on-first-retry'
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] }
    }
  ],
  webServer: [
    {
      command: 'npm run build && node dist/src/index.js',
      cwd: backendDir,
      port: backendPort,
      reuseExistingServer: true,
      env: {
        PORT: String(backendPort)
      },
      timeout: 120_000
    },
    {
      command: `npm run dev -- --host 0.0.0.0 --port ${frontendPort} --strictPort`,
      cwd: adminConsoleDir,
      port: frontendPort,
      reuseExistingServer: true,
      timeout: 120_000
    }
  ]
})

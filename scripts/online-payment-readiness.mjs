import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../', import.meta.url))
process.loadEnvFile(fileURLToPath(new URL('../backend/.env', import.meta.url)))
try { process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url))) } catch (error) {
  if (error.code !== 'ENOENT') throw error
}
if (process.env.NODE_ENV === 'test' && process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
const result = spawnSync(process.execPath, [
  fileURLToPath(new URL('../backend/node_modules/tsx/dist/cli.mjs', import.meta.url)),
  fileURLToPath(new URL('../backend/scripts/online-payment-readiness.ts', import.meta.url))
], { cwd: root, stdio: 'inherit', env: process.env })
process.exitCode = result.status ?? 1

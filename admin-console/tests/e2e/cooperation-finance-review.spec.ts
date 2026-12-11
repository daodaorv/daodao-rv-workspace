import { execFile } from 'node:child_process'
import path from 'node:path'
import { promisify } from 'node:util'
import { test } from '@playwright/test'

test('合作财务浏览器双人复核', async () => {
  test.skip(process.env.ADMIN_CONSOLE_E2E_ISOLATED !== '1', '仅运行于隔离测试库')
  test.setTimeout(240_000)
  await promisify(execFile)(process.execPath, [path.resolve('../scripts/verify-cooperation-finance.mts')], {
    timeout: 220_000,
    env: { ...process.env, COOPERATION_TEST_PASSWORD: 'Passw0rd!' }
  })
})

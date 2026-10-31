import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { test, expect } from 'vitest'

const source = readFileSync(resolve(process.cwd(), 'src/modules/auth/pages/LoginPage.vue'), 'utf8')

test('实际路由登录页使用真实认证 Store，不写入占位 Token', () => {
  expect(source).toContain("import { useAuthStore } from '@/stores/auth'")
  expect(source).toContain('await authStore.login({')
  expect(source).not.toContain('stub-token-')
  expect(source).not.toContain("useSessionStore")
})

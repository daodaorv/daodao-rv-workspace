import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const loginPageSource = fs.readFileSync(
  path.resolve(import.meta.dirname, '../src/modules/auth/pages/LoginPage.vue'),
  'utf8'
)

describe('admin-console baseline', () => {
  it('keeps the baseline smoke assertion green', () => {
    expect(true).toBe(true)
  })

  it('keeps the login page in a two-column desktop layout until narrow screens', () => {
    expect(loginPageSource).toContain('grid-template-columns: minmax(0, 1.2fr) minmax(320px, 420px);')
    expect(loginPageSource).toContain('@media (max-width: 900px)')
    expect(loginPageSource).not.toContain('@media (max-width: 960px)')
  })
})

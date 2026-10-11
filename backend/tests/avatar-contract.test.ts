import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { matchesMediaObjectKey } from '../src/lib/media-key.js'

describe('account avatar asset contract', () => {
  it('accepts only the current user public avatar object prefix', () => {
    const descriptor = { domain: 'users' as const, entityId: 'user_1', purpose: 'avatar' as const, visibility: 'public' as const }
    expect(matchesMediaObjectKey('public/users/user_1/avatar/avatar.png', descriptor)).toBe(true)
    expect(matchesMediaObjectKey('media/public/users/user_1/avatar/avatar.png', descriptor, 'media')).toBe(true)
    expect(matchesMediaObjectKey('public/users/user_2/avatar/avatar.png', descriptor)).toBe(false)
    expect(matchesMediaObjectKey('public/users/user_1/identity/avatar.png', descriptor)).toBe(false)
    expect(matchesMediaObjectKey('public/users/user_1/avatar/nested/avatar.png', descriptor)).toBe(false)
  })

  it('does not retain a scalar Account avatar column or default URL writes', () => {
    const schema = readFileSync(resolve(process.cwd(), 'prisma/schema.prisma'), 'utf8')
    expect(schema).toContain('avatarAssetId')
    expect(schema).not.toMatch(/^\s+avatar\s+String/m)
    const auth = readFileSync(resolve(process.cwd(), 'src/routes/v1/auth.ts'), 'utf8')
    expect(auth).not.toContain('example.com/avatar/default')
  })
})

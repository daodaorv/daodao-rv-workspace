import { describe, expect, it } from 'vitest'

import { canExposeIsolatedDatabaseIdentity } from '../src/routes/health-identity.js'

describe('isolated database identity probe', () => {
  it('only authorizes the configured test token in test mode', () => {
    expect(canExposeIsolatedDatabaseIdentity({ nodeEnv: 'test', isolatedTestToken: 'token' }, 'token')).toBe(true)
    expect(canExposeIsolatedDatabaseIdentity({ nodeEnv: 'test', isolatedTestToken: 'token' }, 'wrong')).toBe(false)
    expect(canExposeIsolatedDatabaseIdentity({ nodeEnv: 'development', isolatedTestToken: 'token' }, 'token')).toBe(false)
    expect(canExposeIsolatedDatabaseIdentity({ nodeEnv: 'test', isolatedTestToken: '' }, 'token')).toBe(false)
  })
})

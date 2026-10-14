import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearManualVerificationData,
  seedManualVerificationTestData
} from '../src/services/test-data-service.js'
import { seedManualVerificationData } from '../prisma/manual-verification-seed.js'

const originalEnv = {
  NODE_ENV: process.env.NODE_ENV,
  DATABASE_URL: process.env.DATABASE_URL,
  ALLOW_TEST_DATA_MUTATION: process.env.ALLOW_TEST_DATA_MUTATION
}

function restoreEnv(name: keyof typeof originalEnv) {
  const value = originalEnv[name]
  if (value === undefined) {
    delete process.env[name]
  } else {
    process.env[name] = value
  }
}

describe('test data mutation entry guards', () => {
  beforeEach(() => {
    process.env.NODE_ENV = 'test'
    process.env.DATABASE_URL = 'postgresql://tester:secret@127.0.0.1:5432/daodao_dev?schema=public'
    process.env.ALLOW_TEST_DATA_MUTATION = 'true'
  })

  afterEach(() => {
    restoreEnv('NODE_ENV')
    restoreEnv('DATABASE_URL')
    restoreEnv('ALLOW_TEST_DATA_MUTATION')
    vi.restoreAllMocks()
  })

  it('rejects manual verification seed before the first database read', async () => {
    const findMany = vi.fn()
    const client = {
      account: { findMany }
    }

    await expect(seedManualVerificationTestData(client as never)).rejects.toThrow(/uniquely named \*_test_run_\* database/)
    expect(findMany).not.toHaveBeenCalled()
  })

  it('rejects manual verification clear before the first raw delete', async () => {
    const executeRawUnsafe = vi.fn()
    const client = {
      $executeRawUnsafe: executeRawUnsafe
    }

    await expect(clearManualVerificationData(client as never)).rejects.toThrow(/uniquely named \*_test_run_\* database/)
    expect(executeRawUnsafe).not.toHaveBeenCalled()
  })

  it('rejects the exported manual seed mutator before its first database write', async () => {
    const upsert = vi.fn()
    const client = {
      account: { upsert }
    }

    await expect(seedManualVerificationData(client as never, {
      customerId: 'customer',
      communityAuthorId: 'author',
      pcAdminId: 'admin',
      mobileAdminId: 'mobile'
    })).rejects.toThrow(/uniquely named \*_test_run_\* database/)
    expect(upsert).not.toHaveBeenCalled()
  })
})

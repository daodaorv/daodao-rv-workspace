import { PrismaClient } from '@prisma/client'
import { assertTestDataMutationAllowed } from './test-data-mutation-guard.js'

if (process.env.VITEST || process.env.NODE_ENV === 'test') {
  assertTestDataMutationAllowed()
}

// Preserve PostgreSQL's READ COMMITTED contract: a read after acquiring a
// transaction lock must observe the preceding holder's committed writes.
export const prisma = new PrismaClient({ transactionOptions: { isolationLevel: 'ReadCommitted' } })

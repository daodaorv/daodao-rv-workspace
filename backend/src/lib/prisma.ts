import { PrismaClient } from '@prisma/client'
import { assertTestDataMutationAllowed } from './test-data-mutation-guard.js'

if (process.env.VITEST || process.env.NODE_ENV === 'test') {
  assertTestDataMutationAllowed()
}

export const prisma = new PrismaClient()

import { createHash } from 'node:crypto'
import type { Prisma } from '@prisma/client'

/** InnoDB row locks are released by commit/rollback on this transaction's connection. */
export async function acquireTransactionLock(tx: Prisma.TransactionClient, resource: string | number) {
  const key = createHash('sha256').update(String(resource)).digest('hex')
  await tx.$executeRaw`INSERT INTO RuntimeLock (\`key\`) VALUES (${key}) ON DUPLICATE KEY UPDATE \`key\` = VALUES(\`key\`)`
}

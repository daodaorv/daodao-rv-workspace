import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

import { withTemporaryDatabase } from './isolated-http-test.lib.mjs'
import { verifyMysqlMigrationDrift } from './mysql-migration-drift.mjs'
import {
  buildBackendTestCommandPlan,
  buildTemporaryBackendTestEnvironment,
  readBackendTestSourceEnvironment,
  runBackendTestStep
} from './run-backend-tests.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const migrations = [
  '20261122000100_rental_cancellation_request',
  '20261123000100_reception_channels',
  '20261124000300_rental_additional_charge_cancelled',
  '20261124000400_rental_delivery_charge_snapshot',
  '20261124091500_special_offer_rental_contract',
  '20261126000200_tour_refund_receipts',
  '20261126000900_campsite_responsible_store',
  '20261126001000_membership_wallet_receipt',
  '20261126001100_campsite_refund_receipts',
  '20261126092000_hosting_charge_authorization',
  '20261127000100_hosting_order_completion_snapshot',
  '20261128000100_hosting_termination_time',
  '20261220000100_drop_account_address'
]
const columns = new Map([
  ['Order', ['cancellationRequestStatus', 'specialOfferId']],
  ['Conversation', ['channelAccountId']],
  ['ReceptionChannelAccount', ['id']],
  ['RentalAdditionalCharge', ['feeSnapshot', 'expiresAt']],
  ['SpecialOfferReturnStore', ['offerId', 'storeId']],
  ['TourBookingRefund', ['requestKey', 'channelRefundNo', 'settledAt']],
  ['Campsite', ['responsibleStoreId']],
  ['MembershipOrder', ['walletPaymentReceipt']],
  ['CampsiteBookingRefund', ['requestKey', 'channelRefundNo', 'settledAt']],
  ['HostingChargeAuthorization', ['id']],
  ['HostingCostCharge', ['authorizationId']],
  ['HostingOrderCompletionSnapshot', ['orderId']],
  ['HostingVehicleBinding', ['terminatedAt']]
])

async function verifySchema(client, databaseName) {
  const [identity] = await client.$queryRaw`
    SELECT DATABASE() AS databaseName, VERSION() AS mysqlVersion,
           @@lower_case_table_names AS lowerCaseTableNames
  `
  if (identity?.databaseName !== databaseName || !/^8\.4\./.test(identity.mysqlVersion)) {
    throw new Error('W0 migration verification requires the registered MySQL 8.4 database')
  }
  const rows = await client.$queryRaw`
    SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
  `
  const tableName = name => Number(identity.lowerCaseTableNames) === 0 ? name : name.toLowerCase()
  const actual = new Set(rows.map(row => `${tableName(row.tableName)}.${row.columnName}`))
  if (rows.some(row => row.tableName.toLowerCase() === 'accountaddress')) {
    throw new Error('retired AccountAddress table still exists')
  }
  for (const [table, expected] of columns) {
    for (const column of expected) {
      if (!actual.has(`${tableName(table)}.${column}`)) throw new Error(`missing schema marker ${table}.${column}`)
    }
  }
  const [definition] = await client.$queryRaw`SHOW CREATE TABLE RentalAdditionalCharge`
  const ddl = String(definition?.['Create Table'] ?? definition?.f1 ?? '')
  if (!/CONSTRAINT `RentalAdditionalCharge_status_valid` CHECK [^\n]*'cancelled'/i.test(ddl)) {
    throw new Error('additional charge check constraint does not include cancelled')
  }
}

async function readMigrationLedger(client) {
  const ledger = await client.$queryRaw`
    SELECT id, migration_name, checksum, finished_at, rolled_back_at
    FROM _prisma_migrations ORDER BY migration_name, id
  `
  for (const name of migrations) {
    const rows = ledger.filter(row => row.migration_name === name)
    if (rows.length !== 1 || !rows[0].finished_at || rows[0].rolled_back_at) {
      throw new Error(`expected one completed migration ledger row for ${name}`)
    }
    const file = path.join(root, 'backend/prisma/migrations', name, 'migration.sql')
    const checksum = createHash('sha256').update(readFileSync(file)).digest('hex')
    if (rows[0].checksum !== checksum) throw new Error(`migration checksum mismatch for ${name}`)
  }
  return ledger
}

async function main() {
  const runId = randomUUID().replaceAll('-', '').slice(0, 24)
  const { sourceEnv, dotenvKeys } = readBackendTestSourceEnvironment(root)
  const { databaseName, env } = buildTemporaryBackendTestEnvironment(sourceEnv, runId, dotenvKeys)
  const { PrismaClient } = await import('../backend/node_modules/@prisma/client/index.js')
  const [deploy] = buildBackendTestCommandPlan({ root, env })

  await withTemporaryDatabase(env.DATABASE_URL, databaseName, PrismaClient, async () => {
    const client = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } })
    try {
      await runBackendTestStep(deploy)
      await verifySchema(client, databaseName)
      const firstLedger = await readMigrationLedger(client)
      console.log(`[w0-migrations] MySQL 8.4 schema markers and ${migrations.length} migration checksums verified`)
      await runBackendTestStep({ ...deploy, label: 'repeat migrate deploy for the same test database' })
      const secondLedger = await readMigrationLedger(client)
      if (JSON.stringify(firstLedger) !== JSON.stringify(secondLedger)) {
        throw new Error('repeat deploy changed the migration ledger')
      }
      await verifySchema(client, databaseName)
      console.log('[w0-migrations] repeat deploy left the migration ledger and schema markers unchanged')
      await verifyMysqlMigrationDrift(deploy, client)
    } finally {
      await client.$disconnect()
    }
  })
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : 'W0 migration verification failed')
  process.exitCode = 1
})

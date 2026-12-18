import assert from 'node:assert/strict'
import test from 'node:test'
import { assertNoUnexpectedMysqlDrift } from './mysql-migration-drift.mjs'

const reflectedIndex = [
  'DROP INDEX `BusinessOnlinePayment_paymentNo_key` ON `businessonlinepayment`;',
  'CREATE UNIQUE INDEX `BusinessOnlinePayment_paymentNo_key` ON `BusinessOnlinePayment`(`paymentNo`);'
].join('\n')
const reflectedForeignKey = [
  'ALTER TABLE `handoffdiscountrequest` DROP FOREIGN KEY `handoffdiscountrequest_ibfk_1`;',
  'ALTER TABLE `HandoffDiscountRequest` ADD CONSTRAINT `HandoffDiscountRequest_lineId_fkey` FOREIGN KEY (`lineId`) REFERENCES `HandoffServiceLine`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;'
].join('\n')

test('accepts MySQL reflection only when native index and foreign key definitions match', async () => {
  const native = new Map([
    ['BusinessOnlinePayment', new Set(['unique key `businessonlinepayment_paymentno_key`(`paymentno`)'])],
    ['HandoffDiscountRequest', new Set([
      'constraint `handoffdiscountrequest_ibfk_1` foreign key(`lineid`)references `handoffserviceline`(`id`)on delete restrict on update cascade'
    ])]
  ])
  await assertNoUnexpectedMysqlDrift({
    status: 2,
    sql: `-- DropIndex\n${reflectedIndex}\n${reflectedForeignKey}`,
    readDdl: async table => native.get(table)
  })
  await assert.rejects(assertNoUnexpectedMysqlDrift({
    status: 2, sql: reflectedForeignKey, readDdl: async () => new Set()
  }), /unexpected MySQL schema drift/)
})

test('preserves Prisma errors and rejects column changes, unknown tables and index definitions', async () => {
  const readDdl = async () => new Set(['key `businessonlinepayment_paymentno_key`(`paymentno`)'])
  await assert.rejects(assertNoUnexpectedMysqlDrift({ status: 1 }), /exit code 1/)
  await assert.rejects(assertNoUnexpectedMysqlDrift({ status: 2, sql: '-- Empty migration' }), /without SQL/)
  for (const sql of [
    'ALTER TABLE `ordercancellationsettlement` MODIFY `reason` LONGTEXT NOT NULL;',
    'DROP TABLE `CrowdfundingUnexpected`;',
    reflectedIndex
  ]) {
    await assert.rejects(assertNoUnexpectedMysqlDrift({ status: 2, sql, readDdl }), /unexpected MySQL schema drift/)
  }
})

test('rejects standalone drops even when the live database still has the exact definitions', async () => {
  for (const [sql, native] of [
    [
      'DROP INDEX `BusinessOnlinePayment_businessType_businessId_createdAt_idx` ON `businessonlinepayment`;',
      'key `businessonlinepayment_businesstype_businessid_createdat_idx`(`businesstype`,`businessid`,`createdat`)'
    ],
    [
      reflectedForeignKey.split('\n')[0],
      'constraint `handoffdiscountrequest_ibfk_1` foreign key(`lineid`)references `handoffserviceline`(`id`)on delete restrict on update cascade'
    ]
  ]) {
    await assert.rejects(assertNoUnexpectedMysqlDrift({
      status: 2, sql, readDdl: async () => new Set([native])
    }), /unexpected MySQL schema drift/)
  }
})

test('accepts a target-only CREATE INDEX when the exact index already exists natively', async () => {
  await assertNoUnexpectedMysqlDrift({
    status: 2,
    sql: reflectedIndex.split('\n')[1],
    readDdl: async () => new Set(['unique key `businessonlinepayment_paymentno_key`(`paymentno`)'])
  })
})

test('permits only the listed retirement DDL and does not permit its drift without the table drop', async () => {
  const fk = 'ALTER TABLE `CrowdfundingIncomeRecord` DROP FOREIGN KEY `CrowdfundingIncomeRecord_accountId_fkey`;'
  const drop = 'DROP TABLE `crowdfundingincomerecord`;'
  await assertNoUnexpectedMysqlDrift({ status: 2, sql: `${fk}\n${drop}` })
  await assert.rejects(assertNoUnexpectedMysqlDrift({ status: 2, sql: fk }), /unexpected MySQL schema drift/)
})

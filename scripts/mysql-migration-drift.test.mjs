import assert from 'node:assert/strict'
import test from 'node:test'
import { assertNoUnexpectedMysqlDrift, assertMatchingMysqlIndexes } from './mysql-migration-drift.mjs'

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

test('preserves referenced-table case on case-sensitive MySQL', async () => {
  const sql = reflectedForeignKey
    .replace('handoffdiscountrequest` DROP', 'HandoffDiscountRequest` DROP')
    .replace('handoffdiscountrequest_ibfk_1', 'HandoffDiscountRequest_ibfk_1')
    .replace('REFERENCES `HandoffServiceLine`', 'REFERENCES `handoffserviceline`')
  await assert.rejects(assertNoUnexpectedMysqlDrift({
    status: 2, sql, lowerCaseTableNames: 0,
    readDdl: async () => ['CONSTRAINT `HandoffDiscountRequest_ibfk_1` FOREIGN KEY (`lineId`) REFERENCES `HandoffServiceLine` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE']
  }), /unexpected MySQL schema drift/)
})

test('ignores index and column casing on case-sensitive MySQL', async () => {
  const readDdl = async () => ['UNIQUE KEY `businessonlinepayment_paymentno_key` (`paymentno`)']
  const create = reflectedIndex.split('\n')[1]
  await assertNoUnexpectedMysqlDrift({ status: 2, sql: create, readDdl, lowerCaseTableNames: 0 })
  await assertMatchingMysqlIndexes({
    target: 'CREATE TABLE `BusinessOnlinePayment` (\n UNIQUE INDEX `BusinessOnlinePayment_paymentNo_key` (`paymentNo`)\n);',
    readDdl,
    lowerCaseTableNames: 0
  })
})

test('compares silent index changes in both directions and permits an aligned retirement', async () => {
  const table = 'BusinessOnlinePayment'
  const index = 'BusinessOnlinePayment_businessType_businessId_createdAt_idx'
  const definition = `\`${index}\` (\`businessType\`, \`businessId\`, \`createdAt\`)`
  const ddl = columns => `CREATE TABLE \`${table}\` (\n  ${columns}\n);`
  const native = [`KEY ${definition}`]
  const target = ddl(`INDEX ${definition}`)
  await assertMatchingMysqlIndexes({ target, readDdl: async () => native })
  await assertMatchingMysqlIndexes({ target: '', readDdl: async () => [] })
  for (const [targetDdl, nativeDdl] of [
    [target, []],
    ['', native],
    [target, [`KEY ${definition.replace('createdAt', 'paymentNo')}`]],
    [target, [`UNIQUE KEY ${definition}`]]
  ]) {
    await assert.rejects(assertMatchingMysqlIndexes({
      target: targetDdl, readDdl: async () => nativeDdl
    }), /unexpected MySQL schema drift/)
  }
})

test('permits only the listed retirement DDL and does not permit its drift without the table drop', async () => {
  const fk = 'ALTER TABLE `CrowdfundingIncomeRecord` DROP FOREIGN KEY `CrowdfundingIncomeRecord_accountId_fkey`;'
  const drop = 'DROP TABLE `crowdfundingincomerecord`;'
  await assertNoUnexpectedMysqlDrift({ status: 2, sql: `${fk}\n${drop}` })
  await assert.rejects(assertNoUnexpectedMysqlDrift({ status: 2, sql: fk }), /unexpected MySQL schema drift/)
})

const sample = 'CREATE TABLE `Sample` (\n  INDEX `pair` (`a`, `b`)\n);'
for (const extra of ['KEY `extra` (`b`)', 'KEY `expr` ((lower(`b`)))']) {
  test(`rejects extra native ${extra}`, async () => {
    await assert.rejects(assertMatchingMysqlIndexes({
      target: sample, readDdl: async table => table === 'Sample' ? ['KEY `pair` (`a`, `b`)', extra] : []
    }), /unexpected MySQL schema drift/)
  })
}

test('checks every target index and preserves order, prefix, type and uniqueness', async () => {
  for (const native of [[], ['KEY `pair` (`b`, `a`)'], ['KEY `pair` (`a`(8), `b`)'],
    ['FULLTEXT KEY `pair` (`a`, `b`)'], ['UNIQUE KEY `pair` (`a`, `b`)'], ['KEY `pair` (`a`, `b`) USING HASH']]) {
    await assert.rejects(assertMatchingMysqlIndexes({
      target: sample, readDdl: async table => table === 'Sample' ? native : []
    }), /unexpected MySQL schema drift/)
  }
})

test('accepts explicit default BTREE in both native comparison paths', async () => {
  const target = 'CREATE TABLE `BusinessOnlinePayment` (\n UNIQUE INDEX `BusinessOnlinePayment_paymentNo_key` (`paymentNo`)\n);'
  for (const columns of ['(`paymentNo`) USING BTREE', 'USING BTREE (`paymentNo`)']) {
    const readDdl = async () => [`UNIQUE KEY \`BusinessOnlinePayment_paymentNo_key\` ${columns}`]
    await assertMatchingMysqlIndexes({ target, readDdl })
    await assertNoUnexpectedMysqlDrift({ status: 2, sql: reflectedIndex, readDdl })
  }
})

test('requires exact MySQL-only definitions alongside target indexes', async () => {
  const extra = "UNIQUE KEY `active` ((if(`a` = 'Open', `b`, null)))"
  const supplemental = { Sample: [extra] }
  const check = indexes => assertMatchingMysqlIndexes({
    target: sample, supplemental,
    readDdl: async table => table === 'Sample' ? [...indexes, 'KEY `pair` (`a`, `b`) USING BTREE'] : []
  })
  await check([extra])
  await assert.rejects(check([]), /unexpected MySQL schema drift/)
  await assert.rejects(check([extra.replace('Open', 'open')]), /unexpected MySQL schema drift/)
})

test('compares primary keys with explicit BTREE before the columns', async () => {
  const target = 'CREATE TABLE `BusinessOnlinePayment` (\n PRIMARY KEY (`id`)\n);'
  const check = column => assertMatchingMysqlIndexes({
    target, readDdl: async () => [`PRIMARY KEY USING BTREE (\`${column}\`)`]
  })
  await check('id')
  await assert.rejects(check('paymentNo'), /unexpected MySQL schema drift/)
})

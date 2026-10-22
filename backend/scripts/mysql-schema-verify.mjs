import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';

const target = new URL(process.env.DATABASE_URL ?? '');
const database = target.pathname.slice(1);
assert.equal(target.protocol, 'mysql:', '验证仅支持 MySQL');
assert.match(database, /^daodao_test_run_[a-zA-Z0-9_]+$/, '仅允许按次隔离测试库');
const prisma = new PrismaClient();
const rollback = new Error('schema verification rollback');
try {
  const [identity] = await prisma.$queryRaw`SELECT DATABASE() AS databaseName, VERSION() AS version`;
  assert.equal(identity.databaseName, database);
  assert.match(identity.version, /^8\./);
  const [columns] = await prisma.$queryRaw`
    SELECT COUNT(*) AS total FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND DATA_TYPE = 'json'`;
  assert.ok(Number(columns.total) > 0);
  const [constraints] = await prisma.$queryRaw`SELECT COUNT(*) AS total FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_TYPE = 'CHECK'`;
  const [triggers] = await prisma.$queryRaw`SELECT COUNT(*) AS total FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE()`;
  assert.equal(Number(constraints.total), 36);
  assert.equal(Number(triggers.total), 8);
  try {
    await prisma.$transaction(async (tx) => {
      const nickname = '中文长文本'.repeat(1000);
      const account = await tx.account.create({ data: {
        phone: 'SchemaCaseCheck', passwordHash: 'test-only', nickname, userType: 'customer', roles: [],
      }});
      assert.equal(account.nickname, nickname);
      assert.deepEqual(account.riskTags, []);
      assert.ok(account.createdAt instanceof Date);
      // PostgreSQL unique strings were case-sensitive; MySQL baseline must preserve that.
      await tx.account.create({ data: {
        phone: 'schemacasecheck', passwordHash: 'test-only', nickname: '校验', userType: 'customer', roles: [],
      }});
      const address = { accountId: account.id, name: '测试', phone: '10000000000', province: '广东', city: '深圳', district: '南山', detail: '测试地址', isDefault: true };
      await tx.accountAddress.create({ data: address });
      await assert.rejects(tx.accountAddress.create({ data: address }));
      await tx.accountAddress.create({ data: { ...address, isDefault: false } });
      await assert.rejects(tx.$executeRaw`
        INSERT INTO CooperationBillRequest
          (id, billId, kind, status, amountCents, reason, assetIds, submittedById, createdAt)
        VALUES ('schema-invalid-check', 'missing-bill', 'waiver', 'pending', 0, 'test', JSON_ARRAY(), 'test', NOW())
      `, /CooperationBillRequest_fields_check/);
      const rule = await tx.vehicleRentalPriceRule.create({ data: {
        name: '迁移验证', kind: 'custom', amountCents: 100, startDate: '2026-10-21',
        endDate: '2026-10-22', vehicleIds: ['vehicle-a', 'vehicle-b'], reason: 'schema 验证', createdById: account.id,
      }});
      assert.deepEqual(rule.vehicleIds, ['vehicle-a', 'vehicle-b']);
      await assert.rejects(tx.vehicleRentalPriceRule.update({ where: { id: rule.id }, data: { kind: 'invalid' } }));
      await tx.runtimeLock.create({ data: { key: 'schema-check' } });
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
  assert.equal(await prisma.account.count({ where: { phone: 'SchemaCaseCheck' } }), 0);
  console.log(`MYSQL_SCHEMA_VERIFY_PASS database=${database} version=${identity.version} jsonColumns=${columns.total}`);
} finally {
  await prisma.$disconnect();
}

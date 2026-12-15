import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma.js'

it('旧套餐升级保留编号、金额及关联记录，无新交易时恢复备份条款', async () => {
  const sql = readFileSync(new URL('../prisma/migrations/20261214193000_special_offer_shared_template/migration.sql', import.meta.url), 'utf8')
  const originalPriceSql = readFileSync(new URL('../prisma/migrations/20261215120000_special_offer_original_price/migration.sql', import.meta.url), 'utf8')
  const run = (statement: string) => prisma.$executeRawUnsafe(statement)
  try {
    await run('CREATE TABLE UpgradeSpecialOfferProduct LIKE SpecialOfferProduct')
    await run('ALTER TABLE UpgradeSpecialOfferProduct DROP COLUMN originalPriceCents')
    await run(`ALTER TABLE UpgradeSpecialOfferProduct ADD routeKey VARCHAR(191) NOT NULL,
      ADD routeFrom LONGTEXT NOT NULL, ADD routeTo LONGTEXT NOT NULL, ADD originalPriceCents INT NOT NULL,
      ADD announcement LONGTEXT NOT NULL, ADD packageIncludes JSON NOT NULL, ADD bookingNotices JSON NOT NULL,
      ADD INDEX SpecialOfferProduct_routeKey_active_sort_idx(routeKey,active,sort)`)
    await run(`INSERT INTO UpgradeSpecialOfferProduct (id, vehicleId, pickupStoreId, packagePriceCents, rentalDays, totalQuota,
      availableStartDate, availableEndDate, updatedAt, routeKey, routeFrom, routeTo, originalPriceCents, announcement, packageIncludes, bookingNotices)
      VALUES ('legacy','car','A',188000,4,2,'2028-01-01','2028-12-31',NOW(),'hz','杭州','上海',260000,'历史公告','[]','["历史条款"]')`)
    await run('CREATE TABLE UpgradeOfferBackup LIKE UpgradeSpecialOfferProduct')
    await run('INSERT INTO UpgradeOfferBackup SELECT * FROM UpgradeSpecialOfferProduct')
    await run(`CREATE TABLE UpgradeOfferLinks (offerId VARCHAR(191), snapshot JSON, assetId VARCHAR(191), storeId VARCHAR(191))`)
    await run(`INSERT INTO UpgradeOfferLinks VALUES ('legacy',JSON_OBJECT('amount',188000,'terms','历史条款'),'image','B')`)
    const links = () => prisma.$queryRaw`SELECT p.id,p.packagePriceCents,l.snapshot,l.assetId,l.storeId FROM UpgradeSpecialOfferProduct p JOIN UpgradeOfferLinks l ON l.offerId=p.id`
    const before = await links()
    expect(before).toHaveLength(1)
    for (const statement of sql.replace(/^--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) {
      await run(statement.replace(/\bSpecialOffer(Product|Template)\b/g, 'UpgradeSpecialOffer$1'))
    }
    expect(await links()).toEqual(before)
    expect(await prisma.$queryRaw`SELECT version,turnaroundMinutes FROM UpgradeSpecialOfferTemplate`).toEqual([{ version: 1, turnaroundMinutes: null }])
    expect(await prisma.$queryRaw`SHOW COLUMNS FROM UpgradeSpecialOfferProduct LIKE 'routeKey'`).toEqual([])
    await run(originalPriceSql.replaceAll('`SpecialOfferProduct`', '`UpgradeSpecialOfferProduct`').trim().replace(/;$/, ''))
    expect(await prisma.$queryRaw`SELECT originalPriceCents FROM UpgradeSpecialOfferProduct`).toEqual([{ originalPriceCents: null }])
    expect(await links()).toEqual(before)
    await run('RENAME TABLE UpgradeSpecialOfferProduct TO UpgradeSwitchedOffer, UpgradeOfferBackup TO UpgradeSpecialOfferProduct')
    expect(await links()).toEqual(before)
    expect(await prisma.$queryRaw`SELECT announcement,bookingNotices,originalPriceCents FROM UpgradeSpecialOfferProduct`).toEqual([
      { announcement: '历史公告', bookingNotices: ['历史条款'], originalPriceCents: 260000 }
    ])
  } finally {
    await run('DROP TABLE IF EXISTS UpgradeOfferLinks, UpgradeSpecialOfferTemplate, UpgradeSpecialOfferProduct, UpgradeSwitchedOffer, UpgradeOfferBackup')
  }
})

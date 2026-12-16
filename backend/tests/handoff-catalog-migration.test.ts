import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma.js'

it('目录迁移保留停用项目的按需触发，并只用唯一启用的同名项目替换系统模板', async () => {
  // Run both data migrations on private fixture tables with the real schema.
  const tables = ['HandoffProject', 'HandoffProjectRevision'] as const
  const fixtureSql = (sql: string) => sql.replace(/\b(HandoffProject(?:Revision)?)\b/g, 'CatalogTest$1')
  try {
    for (const table of tables) {
      await prisma.$executeRawUnsafe(`CREATE TABLE CatalogTest${table} LIKE ${table}`)
    }
    await prisma.$executeRawUnsafe(fixtureSql(`INSERT INTO HandoffProject (code,currentVersion,active) VALUES
      ('system_handoff_pickup',1,1), ('disabled_pickup',1,0),
      ('system_handoff_return',1,1), ('a_disabled_return',1,0), ('z_enabled_return',1,1),
      ('system_handoff_parking_entry',1,1), ('enabled_parking',1,1),
      ('system_handoff_on_occurrence',1,1), ('manual_cleaning',1,1),
      ('system_handoff_before_pickup_48h',1,1), ('inspection_one',1,1), ('inspection_two',1,1)`))
    await prisma.$executeRawUnsafe(fixtureSql(`INSERT INTO HandoffProjectRevision
      (projectCode,version,name,acceptance,unit,\`trigger\`,externalCents,storeCents,actorId) VALUES
      ('system_handoff_pickup',1,'交车','','occurrence','pickup',0,0,'system:handoff'),
      ('disabled_pickup',1,'发车','','occurrence','on_demand',150,100,'staff'),
      ('system_handoff_return',1,'还车验收','','occurrence','return',0,0,'system:handoff'),
      ('a_disabled_return',1,'收车','','occurrence','on_demand',150,100,'staff'),
      ('z_enabled_return',1,'收车','','occurrence','on_demand',150,100,'staff'),
      ('system_handoff_parking_entry',1,'停车','','day','parking_entry',0,0,'system:handoff'),
      ('enabled_parking',1,'停车收费','','day','on_demand',150,100,'staff'),
      ('system_handoff_on_occurrence',1,'清洁','','occurrence','on_occurrence',0,0,'system:handoff'),
      ('manual_cleaning',1,'特殊清洁','','occurrence','on_demand',150,100,'staff'),
      ('system_handoff_before_pickup_48h',1,'查验','','occurrence','before_pickup_48h',0,0,'system:handoff'),
      ('inspection_one',1,'车辆查验','','occurrence','on_demand',150,100,'staff'),
      ('inspection_two',1,'车辆查验','','occurrence','on_demand',150,100,'staff')`))
    const repairFolder = '20261213170000_repair_handoff_catalog_matches'
    let afterRepair: unknown
    for (const folder of ['20261213160000_reconcile_handoff_catalog', repairFolder, repairFolder]) {
      const sql = readFileSync(new URL(`../prisma/migrations/${folder}/migration.sql`, import.meta.url), 'utf8')
      // Pin temporary tables to a single connection. Prisma owns the transaction.
      const statements = sql.replace(/^--.*$/gm, '').split(';').map(part => part.trim())
        .filter(part => part && part !== 'START TRANSACTION' && part !== 'COMMIT')
      await prisma.$transaction(async tx => {
        for (const statement of statements) await tx.$executeRawUnsafe(fixtureSql(statement))
      })
      if (folder === '20261213160000_reconcile_handoff_catalog') {
        // A staff deactivation after reconciliation creates a new revision.
        await prisma.$executeRawUnsafe(fixtureSql(`INSERT INTO HandoffProjectRevision
          (projectCode,version,name,acceptance,unit,\`trigger\`,externalCents,storeCents,actorId)
          VALUES ('manual_cleaning',3,'特殊清洁','','occurrence','on_occurrence',150,100,'staff')`))
        await prisma.$executeRawUnsafe(fixtureSql(`UPDATE HandoffProject SET active=0,currentVersion=3
          WHERE code='manual_cleaning'`))
      } else {
        const state = await Promise.all([
          prisma.$queryRawUnsafe(fixtureSql('SELECT * FROM HandoffProject ORDER BY code')),
          prisma.$queryRawUnsafe(fixtureSql('SELECT * FROM HandoffProjectRevision ORDER BY projectCode, version'))
        ])
        if (afterRepair) expect(state).toEqual(afterRepair)
        else afterRepair = state
      }
    }
    const rows = await prisma.$queryRawUnsafe(fixtureSql(`SELECT p.code, IF(p.active,'on','off') AS status,
      r.\`trigger\` AS node FROM HandoffProject p JOIN HandoffProjectRevision r
      ON r.projectCode=p.code AND r.version=p.currentVersion ORDER BY p.code`))
    expect(rows).toEqual([
      { code: 'a_disabled_return', status: 'off', node: 'on_demand' },
      { code: 'disabled_pickup', status: 'off', node: 'on_demand' },
      { code: 'enabled_parking', status: 'on', node: 'parking_entry' },
      { code: 'inspection_one', status: 'on', node: 'on_demand' },
      { code: 'inspection_two', status: 'on', node: 'on_demand' },
      { code: 'manual_cleaning', status: 'off', node: 'on_occurrence' },
      { code: 'system_handoff_before_pickup_48h', status: 'on', node: 'before_pickup_48h' },
      { code: 'system_handoff_on_occurrence', status: 'off', node: 'on_occurrence' },
      { code: 'system_handoff_parking_entry', status: 'off', node: 'parking_entry' },
      { code: 'system_handoff_pickup', status: 'on', node: 'pickup' },
      { code: 'system_handoff_return', status: 'off', node: 'return' },
      { code: 'z_enabled_return', status: 'on', node: 'return' }
    ])
  } finally {
    await prisma.$executeRawUnsafe('DROP TABLE IF EXISTS CatalogTestHandoffProjectRevision, CatalogTestHandoffProject')
  }
})

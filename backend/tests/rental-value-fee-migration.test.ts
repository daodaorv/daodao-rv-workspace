import { describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import fs from 'node:fs'
import { prisma } from '../src/lib/prisma.js'
import { listUnconfiguredRentalFees } from '../src/services/value-fee-admin-service.js'

describe('租赁费用迁移与既有目录升级', () => {
  it('creates rental fields and index while allowing legacy null classification', async () => {
    const deploy = spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['prisma', 'migrate', 'deploy', '--schema', 'prisma/schema.prisma'], { cwd: path.resolve(process.cwd()), env: process.env, encoding: 'utf8', shell: process.platform === 'win32' })
    expect(deploy.status, deploy.stderr).toBe(0)
    const columns = await prisma.$queryRaw<Array<{ Field: string; Null: string }>>`SHOW COLUMNS FROM ValueFee`
    const names = new Set(columns.map(column => column.Field))
    for (const field of ['group', 'quantityUnit', 'maxQuantity', 'excludeFromCommission', 'excludeFromCommission']) expect(names.has(field)).toBe(true)
    const indexes = await prisma.$queryRaw<Array<{ Key_name: string }>>`SHOW INDEX FROM ValueFee WHERE Key_name = 'ValueFee_businessLine_group_status_idx'`
    expect(indexes.length).toBeGreaterThan(0)

    const legacy = await prisma.valueFee.create({ data: { code: `legacy-migration-${Date.now()}`, name: '历史目录待配置', businessLine: 'rental', feeType: 'legacy', pricingUnit: 'per_order', priceCents: 100, scopeType: 'platform', scope: {}, quantityUnit: null, maxQuantity: null, excludeFromCommission: null, status: 'inactive' } })
    expect(legacy).toBeNull()
    expect(legacy.excludeFromCommission).toBeNull()
    const pending = await listUnconfiguredRentalFees(prisma)
    expect(pending.find(item => item.id === legacy.id)).toMatchObject({
      configurationIssues: expect.arrayContaining(['缺少费用板块', '未配置是否参与分润'])
    })
    const legacyRows = await Promise.all([
      ['legacy-insurance', 'insurance'],
      ['legacy-store', 'store_service'],
      ['legacy-service', 'service'],
      ['legacy-pet', 'pet_service'],
      ['legacy-linen', 'linen'],
      ['legacy-unknown', 'legacy_unknown']
    ].map(([code, feeType]) => prisma.valueFee.create({ data: { code: `${code}-${Date.now()}`, name: code, businessLine: 'rental', feeType, pricingUnit: 'per_order', priceCents: 100, scopeType: 'platform', scope: {}, quantityUnit: null, maxQuantity: null, excludeFromCommission: null, status: 'inactive' } })))
    const migrationSql = fs.readFileSync(path.resolve(process.cwd(), 'prisma/migrations/20261104000100_rental_legacy_fee_group_conversion/migration.sql'), 'utf8').replace(/--.*\r?\n/g, '')
    for (const statement of migrationSql.split(';').map(value => value.trim()).filter(value => value.startsWith('UPDATE'))) await prisma.$executeRawUnsafe(statement)
    const converted = await prisma.valueFee.findMany({ where: { id: { in: legacyRows.map(row => row.id) } }, select: { feeType: true, priceCents: true, excludeFromCommission: true } })
    expect(converted).toEqual(expect.arrayContaining([
      { feeType: 'insurance', priceCents: 100, excludeFromCommission: null },
      { feeType: 'store_service', priceCents: 100, excludeFromCommission: null },
      { feeType: 'service', priceCents: 100, excludeFromCommission: null },
      { feeType: 'pet_service', priceCents: 100, excludeFromCommission: null },
      { feeType: 'linen', priceCents: 100, excludeFromCommission: null },
      { feeType: 'legacy_unknown', priceCents: 100, excludeFromCommission: null }
    ]))
    await prisma.valueFee.deleteMany({ where: { id: { in: legacyRows.map(row => row.id) } } })
    await prisma.valueFee.delete({ where: { id: legacy.id } })
  })
})

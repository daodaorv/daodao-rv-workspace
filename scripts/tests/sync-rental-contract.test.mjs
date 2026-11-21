import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname, basename, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import ts from '../../backend/node_modules/typescript/lib/typescript.js'
import { synchronizeRentalContract } from '../sync-rental-contract.mjs'

const sourceUrl = new URL('../../miniprogram/types/rental-contract.ts', import.meta.url)

test('rental contract publishes separate state axes and five unique Chinese fee groups', async () => {
  const source = await readFile(sourceUrl, 'utf8')
  const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText
  const contract = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)
  assert.deepEqual(contract.rentalLifecycleStatuses, ['pending', 'paid', 'confirmed', 'ready', 'in_use', 'suspended', 'settled_pending_payment', 'completed', 'cancelled', 'refunded'])
  assert.equal(contract.rentalLifecycleLabels.suspended, '还车异常处理中')
  assert.equal(contract.rentalLifecycleLabels.settled_pending_payment, '异常费用待补款')
  assert.deepEqual(contract.buildRentalLifecycleStatusPayload('suspended'), { code: 'suspended', name: '还车异常处理中' })
  assert.deepEqual(contract.buildRentalLifecycleStatusPayload('future'), { code: 'future', name: '未知状态' })
  assert.deepEqual(contract.buildRentalLifecycleStatusPayload('toString'), { code: 'toString', name: '未知状态' })
  assert.deepEqual(contract.rentalInventoryDecisionStatuses, ['pending', 'confirmed', 'rejected', 'change_review'])
  assert.deepEqual(contract.rentalPaymentStatuses, ['unpaid', 'paid', 'refund_pending', 'refunded'])
  assert.deepEqual(Object.values(contract.rentalFeeGroupLabels), ['门店服务', '保障服务', '增值服务', '其他服务', '附属产品包'])
  assert.equal(new Set(Object.keys(contract.rentalFeeGroupLabels)).size, 5)
})

test('synchronization creates all three consumers and detects drift without repairing it', async () => {
  const fixtureRoot = await mkdtemp(join(tmpdir(), 'rental-contract-sync-'))
  try {
    const source = await readFile(sourceUrl, 'utf8')
    const sourcePath = join(fixtureRoot, 'miniprogram/types/rental-contract.ts')
    await mkdir(dirname(sourcePath), { recursive: true })
    await writeFile(sourcePath, source)
    const root = pathToFileURL(`${fixtureRoot}/`)
    await synchronizeRentalContract({ root })
    await synchronizeRentalContract({ root, check: true })
    for (const target of ['backend/src/lib/rental-contract.ts', 'admin-console/src/shared/rental-contract.ts', 'mobile-admin/utils/rental-contract.mjs']) {
      const file = join(fixtureRoot, target)
      const original = await readFile(file, 'utf8')
      await writeFile(file, `${original}\n// drift\n`)
      await assert.rejects(synchronizeRentalContract({ root, check: true }), /租赁契约未同步/)
      assert.equal(await readFile(file, 'utf8'), `${original}\n// drift\n`)
      await writeFile(file, original)
    }
    await rm(join(fixtureRoot, 'backend/src/lib/rental-contract.ts'))
    await assert.rejects(synchronizeRentalContract({ root, check: true }), /租赁契约未同步/)
  } finally {
    assert.equal(dirname(resolve(fixtureRoot)), resolve(tmpdir()))
    assert.ok(basename(fixtureRoot).startsWith('rental-contract-sync-'))
    await rm(fixtureRoot, { recursive: true, force: true })
  }
})

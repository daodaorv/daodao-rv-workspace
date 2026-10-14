import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeMallData, collectMallAudit } from './mall-data-audit.mjs'

test('reports identity anomalies by record ID without disclosing identity values or guessing associations', () => {
  const report = analyzeMallData({
    vehicles: [{ id: 'v1', licensePlate: 'PRIVATE-PLATE', storeId: 's1' }, { id: 'v2', licensePlate: '', storeId: 's1' }],
    models: [{ id: 'm1', brand: ' A ', model: 'B' }, { id: 'm2', brand: 'a', model: 'b' }],
    stores: [{ id: 's1' }], accounts: [], listings: [], mandates: [],
    orders: [{ id: 'o1', businessType: 'used_vehicle_sale', resourceId: 'v1', vehicleId: null }, { id: 'o2', businessType: 'new_vehicle_sale', saleMode: 'preorder', resourceId: 'v1', vehicleId: null }],
  })
  assert.equal('duplicateVinGroups' in report.issues, false)
  assert.equal('vehiclesWithoutVin' in report.issues, false)
  assert.deepEqual(report.issues.duplicateModelNameGroups, [['m1', 'm2']])
  assert.deepEqual(report.backfillCandidates, [{ orderId: 'o1', vehicleId: 'v1', evidence: 'existing_resource_id' }])
  assert.equal(JSON.stringify(report).includes('PRIVATE'), false)
})

test('reports broken references and effective listing conflicts without deleting or selecting a winner', () => {
  const report = analyzeMallData({ vehicles: [{ id: 'v1', licensePlate: null, storeId: 'missing' }], stores: [], models: [], accounts: [], orders: [], mandates: [{ id: 'c1', ownerAccountId: 'absent', vehicleId: 'absent' }], listings: [{ id: 'l1', vehicleId: 'v1', status: 'published' }, { id: 'l2', vehicleId: 'v1', status: 'pending_review' }, { id: 'l3', vehicleId: 'v1', status: 'draft' }] })
  assert.deepEqual(report.issues.duplicateEffectiveListingGroups, [['l1', 'l2']])
  assert.deepEqual(report.issues.vehicleMissingStore, ['v1'])
  assert.deepEqual(report.issues.mandateMissingOwner, ['c1'])
  assert.deepEqual(report.issues.mandateMissingVehicle, ['c1'])
})

test('uses a read-only repeatable-read transaction and never invokes mutation delegates', async () => {
  const commands = []
  const tx = { $executeRawUnsafe: async sql => commands.push(sql) }
  for (const name of ['vehicle', 'brandModelProfile', 'store', 'account', 'salesListing', 'consignmentMandate', 'salesTransactionOrder']) tx[name] = { findMany: async args => { if (name === 'vehicle') assert.deepEqual(Object.keys(args.select).sort(), ['brandModelProfileId', 'id', 'licensePlate', 'storeId']); return [] } }
  const prisma = { $transaction: async (fn, options) => { assert.equal(options.isolationLevel, 'RepeatableRead'); return fn(tx) } }
  const report = await collectMallAudit(prisma)
  assert.equal(commands[0], 'SET TRANSACTION READ ONLY')
  assert.equal(report.mode, 'read_only')
  assert.equal(report.counts.vehicles, 0)
})

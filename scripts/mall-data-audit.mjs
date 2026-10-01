import { fileURLToPath } from 'node:url'
import path from 'node:path'

const effectiveStatuses = new Set(['pending_review', 'approved', 'published', 'reserved'])
const normalized = value => String(value ?? '').trim().toUpperCase()
const duplicateGroups = (rows, key) => {
  const groups = new Map()
  for (const row of rows) {
    const value = key(row)
    if (!value) continue
    groups.set(value, [...(groups.get(value) ?? []), row.id])
  }
  return [...groups.values()].filter(ids => ids.length > 1)
}

export function analyzeMallData(input) {
  const { vehicles = [], models = [], stores = [], accounts = [], listings = [], mandates = [], orders = [] } = input
  const ids = rows => new Set(rows.map(row => row.id))
  const vehicleIds = ids(vehicles), modelIds = ids(models), storeIds = ids(stores), accountIds = ids(accounts), listingIds = ids(listings), mandateIds = ids(mandates)
  const missing = (rows, field, targetIds) => rows.filter(row => row[field] && !targetIds.has(row[field])).map(row => row.id)
  const resourceCandidates = orders.filter(row => !row.vehicleId && row.saleMode !== 'preorder' && ['new_vehicle_sale', 'used_vehicle_sale', 'consignment_sale'].includes(row.businessType) && vehicleIds.has(row.resourceId))
  return {
    mode: 'read_only',
    counts: { vehicles: vehicles.length, models: models.length, stores: stores.length, accounts: accounts.length, listings: listings.length, mandates: mandates.length, orders: orders.length },
    issues: {
      duplicateVinGroups: duplicateGroups(vehicles, row => normalized(row.vin)),
      duplicatePlateGroups: duplicateGroups(vehicles, row => normalized(row.licensePlate)),
      duplicateModelNameGroups: duplicateGroups(models, row => normalized(row.brand) && normalized(row.model) ? JSON.stringify([normalized(row.brand), normalized(row.model)]) : ''),
      vehiclesWithoutVin: vehicles.filter(row => !normalized(row.vin)).map(row => row.id),
      vehiclesWithoutPlate: vehicles.filter(row => !normalized(row.licensePlate)).map(row => row.id),
      vehicleMissingStore: missing(vehicles, 'storeId', storeIds),
      vehicleMissingModel: missing(vehicles, 'brandModelProfileId', modelIds),
      listingMissingVehicle: missing(listings, 'vehicleId', vehicleIds),
      listingMissingModel: missing(listings, 'brandModelProfileId', modelIds),
      listingMissingStore: missing(listings, 'storeId', storeIds),
      listingMissingMandate: missing(listings, 'consignmentMandateId', mandateIds),
      duplicateEffectiveListingGroups: duplicateGroups(listings.filter(row => row.vehicleId && effectiveStatuses.has(row.status)), row => row.vehicleId),
      mandateMissingOwner: missing(mandates, 'ownerAccountId', accountIds),
      mandateMissingVehicle: missing(mandates, 'vehicleId', vehicleIds),
      mandateMissingStore: missing(mandates, 'storeId', storeIds),
      orderMissingVehicle: missing(orders, 'vehicleId', vehicleIds),
      orderMissingModel: missing(orders, 'brandModelProfileId', modelIds),
      orderMissingListing: missing(orders, 'listingId', listingIds),
      orderMissingMandate: missing(orders, 'consignmentMandateId', mandateIds),
      ordersWithoutVehicleAssociation: orders.filter(row => !row.vehicleId && row.saleMode !== 'preorder').map(row => row.id),
      preorderWithUnconfirmedResource: orders.filter(row => row.saleMode === 'preorder' && row.resourceId && !row.vehicleId).map(row => row.id),
    },
    backfillCandidates: resourceCandidates.map(row => ({ orderId: row.id, vehicleId: row.resourceId, evidence: 'existing_resource_id' })),
    backfillPolicy: 'Candidates require explicit record review; this audit never writes or merges data.',
  }
}

export async function collectMallAudit(prisma) {
  return prisma.$transaction(async tx => {
    await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
    const [vehicles, models, stores, accounts, listings, mandates, orders] = await Promise.all([
      tx.vehicle.findMany({ select: { id: true, vin: true, licensePlate: true, brandModelProfileId: true, storeId: true } }),
      tx.brandModelProfile.findMany({ select: { id: true, brand: true, model: true } }),
      tx.store.findMany({ select: { id: true } }), tx.account.findMany({ select: { id: true } }),
      tx.salesListing.findMany({ select: { id: true, status: true, vehicleId: true, brandModelProfileId: true, storeId: true, consignmentMandateId: true } }),
      tx.consignmentMandate.findMany({ select: { id: true, ownerAccountId: true, vehicleId: true, storeId: true } }),
      tx.salesTransactionOrder.findMany({ select: { id: true, businessType: true, saleMode: true, resourceId: true, vehicleId: true, brandModelProfileId: true, listingId: true, consignmentMandateId: true } }),
    ])
    return analyzeMallData({ vehicles, models, stores, accounts, listings, mandates, orders })
  }, { isolationLevel: 'RepeatableRead', timeout: 60000 })
}

async function main() {
  if (!process.argv.includes('--dry-run')) throw new Error('Use --dry-run; this tool only provides a read-only audit.')
  const databaseUrl = process.env.MALL_AUDIT_DATABASE_URL || process.env.DATABASE_URL
  if (!databaseUrl) throw new Error('Database configuration is missing.')
  const target = new URL(databaseUrl)
  if (!['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) && !process.argv.includes('--authorized-external-read')) throw new Error('External databases require separately authorized read-only access.')
  const { PrismaClient } = await import('../backend/node_modules/@prisma/client/index.js')
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } })
  try {
    const report = await collectMallAudit(prisma)
    process.stdout.write(`${JSON.stringify({ generatedAt: new Date().toISOString(), ...report }, null, 2)}\n`)
  } finally { await prisma.$disconnect() }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => { process.stderr.write('商城只读核验失败：请检查数据库、权限及已应用迁移；未执行数据修改。\n'); process.exitCode = 1 })
}

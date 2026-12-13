import { describe, expect, it, vi } from 'vitest'
import { authorizePrivateMediaAssetRead } from '../src/routes/v1/media-assets.js'

function asset(overrides: Record<string, unknown> = {}) {
  return {
    id: 'asset-1',
    uploadedBy: 'owner-a',
    storageProvider: 'oss',
    objectKey: 'private/aftersale/report-1/evidence/asset-1.jpg',
    references: [],
    uploadSession: null,
    ...overrides
  }
}

function appFor(records: Record<string, unknown>, options: { adminStoreId?: string | null; adminOrganizationId?: string | null; permissions?: string[]; account?: Record<string, unknown>; fulfillmentTaskFirst?: Record<string, unknown> | null } = {}) {
  const adminAccount = {
    userType: 'staff',
    staffScope: 'store',
    roles: [{ id: 2, code: 'store_operator', name: '门店运营', type: 'admin' }],
    adminStoreId: options.adminStoreId ?? 'store-a',
    adminOrganizationId: options.adminOrganizationId ?? 'city-a',
    avatarAssetId: null,
    driverLicense: null,
    ...options.account
  }
  return {
    prisma: {
      account: { findUnique: vi.fn(async () => adminAccount), findFirst: vi.fn(async ({ where }: any) => where.staffScope && where.staffScope !== adminAccount.staffScope ? null : adminAccount) },
      session: { findFirst: vi.fn(async () => ({ currentStoreId: adminAccount.adminStoreId, account: { staffStores: [{ storeId: adminAccount.adminStoreId }] } })) },
      adminRolePermission: { findMany: vi.fn(async () => [{ roleCode: 'store_operator', permissions: options.permissions ?? ['vehicles.manage', 'orders.aftersale.view', 'fulfillment.dispatch', 'payment.review', 'hosting.owner_car.review'] }]) },
      adminAuditLog: { create: vi.fn(async () => undefined) },
      orderIncidentReport: { findUnique: vi.fn(async ({ where }: any) => records[where.id] ?? null) },
      vehicleOperationRecord: { findUnique: vi.fn(async ({ where }: any) => records[where.id] ?? null) },
      vehicle: { findUnique: vi.fn(async ({ where }: any) => records[where.id] ?? null) },
      fulfillmentTask: {
        findUnique: vi.fn(async ({ where }: any) => records[where.id] ?? null),
        findFirst: vi.fn(async () => options.fulfillmentTaskFirst ?? null)
      },
      hostingOwnerCarApplication: { findUnique: vi.fn(async ({ where }: any) => records[where.id] ?? null) },
      order: { findUnique: vi.fn(async ({ where }: any) => records[where.id] ?? null) },
      contact: { findFirst: vi.fn(async () => null) },
      systemConfig: { findUnique: vi.fn(async () => null) }
    }
  } as any
}

describe('private media reference authorization', () => {
  it('allows the customer who owns a bound incident order', async () => {
    const app = appFor({ 'report-1': { id: 'report-1', imageUrls: ['asset-1'], order: { id: 'order-1', accountId: 'owner-a', pickupStoreId: 'store-a', pickupStore: { cityId: 'city-a' } } } })
    await expect(authorizePrivateMediaAssetRead(app, { user: { sub: 'owner-a', userType: 'customer' } }, asset({ objectKey: 'private/aftersale/order-1/evidence/asset-1.jpg', references: [{ visibility: 'private', ownerType: 'order_incident_report', ownerId: 'report-1', field: 'assetIds', purpose: 'evidence' }] }))).resolves.toBe(true)
    await expect(authorizePrivateMediaAssetRead(app, { user: { sub: 'owner-a', userType: 'customer' } }, asset({ objectKey: 'private/aftersale/report-1/evidence/asset-1.jpg', references: [{ visibility: 'private', ownerType: 'order_incident_report', ownerId: 'report-1', field: 'imageAssetIds', purpose: 'evidence' }] }))).resolves.toBe(true)
  })

  it('rejects a cross-account customer and a stale owner reference', async () => {
    const app = appFor({ 'report-1': { imageUrls: ['other-asset'], order: { accountId: 'owner-a', pickupStoreId: 'store-a', pickupStore: { cityId: 'city-a' } } } })
    const reference = { visibility: 'private', ownerType: 'order_incident_report', ownerId: 'report-1' }
    await expect(authorizePrivateMediaAssetRead(app, { user: { sub: 'owner-b', userType: 'customer' } }, asset({ references: [reference] }))).resolves.toBe(false)
    await expect(authorizePrivateMediaAssetRead(app, { user: { sub: 'owner-a', userType: 'customer' } }, asset({ references: [reference] }))).resolves.toBe(false)
  })

  it('rejects a reference when the private key belongs to another incident', async () => {
    const app = appFor({ 'report-1': { id: 'report-1', imageUrls: ['asset-1'], order: { accountId: 'owner-a', pickupStoreId: 'store-a', pickupStore: { cityId: 'city-a' } } } })
    const reference = { visibility: 'private', ownerType: 'order_incident_report', ownerId: 'report-1' }
    const crossIncidentAsset = asset({ objectKey: 'private/aftersale/report-2/evidence/asset-1.jpg', references: [reference] })
    await expect(authorizePrivateMediaAssetRead(app, { user: { sub: 'owner-a', userType: 'customer' } }, crossIncidentAsset)).resolves.toBe(false)
  })

  it('does not let an unauthorized reference mask another accessible reference', async () => {
    const app = appFor({ 'report-1': { id: 'report-1', imageUrls: ['asset-1'], order: { id: 'order-1', accountId: 'owner-a', pickupStoreId: 'store-a', pickupStore: { cityId: 'city-a' } } } })
    const references = [
      { visibility: 'private', ownerType: 'order_incident_report', ownerId: 'missing-report', field: 'assetIds', purpose: 'evidence' },
      { visibility: 'private', ownerType: 'order_incident_report', ownerId: 'report-1', field: 'assetIds', purpose: 'evidence' }
    ]
    await expect(authorizePrivateMediaAssetRead(app, { user: { sub: 'owner-a', userType: 'customer' } }, asset({ objectKey: 'private/aftersale/order-1/evidence/asset-1.jpg', references }))).resolves.toBe(true)
  })

  it('allows only a current unbound private draft upload as the uploader fallback', async () => {
    const future = new Date(Date.now() + 60_000)
    const draft = asset({ references: [], objectKey: 'private/draft/session-1/evidence/a.jpg', uploadSession: { id: 'session-1', purpose: 'evidence', visibility: 'private', status: 'draft', createdBy: 'owner-a', expiresAt: future } })
    await expect(authorizePrivateMediaAssetRead(appFor({}), { user: { sub: 'owner-a', userType: 'customer' } }, draft)).resolves.toBe(true)
    await expect(authorizePrivateMediaAssetRead(appFor({}), { user: { sub: 'owner-b', userType: 'customer' } }, draft)).resolves.toBe(false)
    await expect(authorizePrivateMediaAssetRead(appFor({}), { user: { sub: 'owner-a', userType: 'customer' } }, { ...draft, uploadSession: { ...((draft as any).uploadSession as Record<string, unknown>), expiresAt: new Date(Date.now() - 1) } })).resolves.toBe(false)
  })

  it('requires a real users model binding and permits an unbound driver-license key for its owner', async () => {
    const app = appFor({}, { account: { avatarAssetId: 'other-asset', driverLicense: { frontImage: 'asset-1', backImage: null } } })
    const forged = asset({ objectKey: 'private/users/owner-a/driver-license/license.jpg', references: [{ visibility: 'private', ownerType: 'users', ownerId: 'owner-a', field: 'avatarAssetId', purpose: 'avatar' }] })
    await expect(authorizePrivateMediaAssetRead(app, { user: { sub: 'owner-a', userType: 'customer' } }, forged)).resolves.toBe(false)
    const unbound = asset({ references: [], objectKey: 'private/users/owner-a/driver-license/license.jpg' })
    await expect(authorizePrivateMediaAssetRead(app, { user: { sub: 'owner-a', userType: 'customer' } }, unbound)).resolves.toBe(true)
  })

  it('requires the referenced driver license image to match the order snapshot', async () => {
    const app = appFor({}, { permissions: ['orders.view'], account: { status: 'active' } })
    app.prisma.order = { findUnique: vi.fn(async () => ({ accountId: 'owner-a', pickupStoreId:'store-a', pickupStore:{cityId:'city-a'}, driverLicenseSnapshot: { frontAssetId: 'asset-1', backAssetId: 'other-asset' } })) }
    const reference = { visibility: 'private', ownerType: 'order', ownerId: 'order-1', field: 'driverLicenseFront', purpose: 'driver-license' }
    const user = { user: { sub: 'owner-a', userType: 'customer' } }
    const objectKey = 'private/users/owner-a/driver-license/front.jpg'
    const staff = { user: { sub: 'admin-a', userType: 'staff', sessionId: 'session-a' } }
    await expect(authorizePrivateMediaAssetRead(app, staff, asset({ objectKey, references: [reference] }))).resolves.toBe(true)
    await expect(authorizePrivateMediaAssetRead(app, user, asset({ objectKey, references: [reference] }))).resolves.toBe(true)
    await expect(authorizePrivateMediaAssetRead(app, user, asset({ objectKey, references: [{ ...reference, field: 'driverLicenseBack' }] }))).resolves.toBe(false)
  })

  it('enforces vehicles.manage and the store scope for operation record media', async () => {
    const reference = { visibility: 'private', ownerType: 'vehicle_operation_record', ownerId: 'record-1', field: 'assetIds', purpose: 'attachment' }
    const record = { id: 'record-1', attachments: ['asset-1'], vehicle: { id: 'vehicle-1', storeId: 'store-a', store: { cityId: 'city-a' } } }
    const allowedApp = appFor({ 'record-1': record }, { adminStoreId: 'store-a', permissions: ['vehicles.manage'] })
    const operationAsset = asset({ uploadedBy: 'admin-a', objectKey: 'private/vehicles/vehicle-1/attachment/asset-1.jpg', references: [reference] })
    await expect(authorizePrivateMediaAssetRead(allowedApp, { user: { sub: 'admin-a', userType: 'staff', sessionId: 'session-a' } }, operationAsset)).resolves.toBe(true)
    await expect(authorizePrivateMediaAssetRead(allowedApp, { user: { sub: 'admin-a', userType: 'staff', sessionId: 'session-a' } }, { ...operationAsset, objectKey: 'private/vehicles/record-1/attachment/asset-1.jpg' })).resolves.toBe(false)
    const crossStoreApp = appFor({ 'record-1': record }, { adminStoreId: 'store-b', permissions: ['vehicles.manage'] })
    await expect(authorizePrivateMediaAssetRead(crossStoreApp, { user: { sub: 'admin-b', userType: 'staff', sessionId: 'session-b' } }, { ...operationAsset, uploadedBy: 'admin-b' })).resolves.toBe(false)
    const noPermission = appFor({ 'record-1': record }, { permissions: [] })
    await expect(authorizePrivateMediaAssetRead(noPermission, { user: { sub: 'admin-a', userType: 'staff', sessionId: 'session-a' } }, operationAsset)).resolves.toBe(false)
    await expect(authorizePrivateMediaAssetRead(allowedApp, { user: { sub: 'admin-a', userType: 'mobile_admin' } }, operationAsset)).resolves.toBe(false)
  })

  it('allows the assigned mobile executor only when the fulfillment result still contains the asset', async () => {
    const reference = { visibility: 'private', ownerType: 'fulfillment_task', ownerId: 'task-1' }
    const task = { id: 'task-1', assigneeId: 'mobile-a', taskType: 'pickup', completionResult: { attachments: ['asset-1'], issueReports: [], checklist: [], assetIntake: null }, order: null, cooperationService: null, serviceWorkOrder: null, hostingOwnerCarApplication: null }
    const app = appFor({ 'task-1': task })
    const fulfillmentAsset = asset({ uploadedBy: 'mobile-a', objectKey: 'private/fulfillment/task-1/evidence/asset-1.jpg', references: [{ ...reference, purpose: 'evidence' }] })
    await expect(authorizePrivateMediaAssetRead(app, { user: { sub: 'mobile-a', userType: 'staff' } }, fulfillmentAsset)).resolves.toBe(true)
    await expect(authorizePrivateMediaAssetRead(app, { user: { sub: 'mobile-b', userType: 'staff' } }, { ...fulfillmentAsset, uploadedBy: 'mobile-b' })).resolves.toBe(false)
  })

  it('binds hosting signed assets to the completed verification task evidence key', async () => {
    const reference = { visibility: 'private', ownerType: 'hosting_owner_car_application', ownerId: 'application-1', field: 'contractFileAssetId', purpose: 'signed' }
    const application = {
      id: 'application-1',
      storeId: 'store-a',
      cityId: 'city-a',
      licenseAssetId: null,
      photoAssetIds: [],
      assetSnapshot: { contractFileAssetId: 'asset-1', signatureAssetId: 'asset-2' }
    }
    const app = appFor({ 'application-1': application }, {
      account: { staffScope: 'headquarters' },
      fulfillmentTaskFirst: {
        id: 'hosting-task-1',
        completionResult: { assetIntake: { contractFileAssetId: 'asset-1', signatureAssetId: 'asset-2' } }
      }
    })
    const signedAsset = asset({
      uploadedBy: 'admin-a',
      objectKey: 'private/fulfillment/hosting-task-1/evidence/asset-1.pdf',
      references: [reference]
    })
    await expect(authorizePrivateMediaAssetRead(app, { user: { sub: 'admin-a', userType: 'staff', sessionId: 'session-a' } }, signedAsset)).resolves.toBe(true)

    await expect(authorizePrivateMediaAssetRead(app, { user: { sub: 'admin-a', userType: 'staff', sessionId: 'session-a' } }, {
      ...signedAsset,
      objectKey: 'private/hosting/application-1/signed/asset-1.pdf'
    })).resolves.toBe(false)

    await expect(authorizePrivateMediaAssetRead(app, { user: { sub: 'admin-a', userType: 'staff', sessionId: 'session-a' } }, {
      ...signedAsset,
      id: 'asset-2'
    })).resolves.toBe(false)
  })

  it('does not turn unexpected database failures into an authorization denial', async () => {
    const app = appFor({})
    app.prisma.orderIncidentReport.findUnique = vi.fn(async () => { throw new Error('database unavailable') })
    await expect(authorizePrivateMediaAssetRead(app, { user: { sub: 'owner-a', userType: 'customer' } }, asset({ references: [{ visibility: 'private', ownerType: 'order_incident_report', ownerId: 'report-1' }] }))).rejects.toThrow('database unavailable')
  })
})

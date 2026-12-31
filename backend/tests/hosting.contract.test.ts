import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
import { issueTestCustomerToken } from './helpers/customer-session.js'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { vi } from 'vitest'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { memoryOss } from './fixtures/oss-config-mock.js'
import { hashPassword } from '../src/lib/auth.js'
import { captureHostingContractAtPickup } from '../src/services/hosting-completion-snapshot.js'

let app: Awaited<ReturnType<typeof createApp>>
let accessToken = ''
let adminToken = ''
let mobileAdminToken = ''
let customerAccountId = ''
let mobileAdminId = ''
const hostingOrderIds = new Set<string>()

function formatDate(offsetDays: number, hour: string) {
  const date = new Date()
  date.setDate(date.getDate() + offsetDays)
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return {
    date: `${yyyy}-${mm}-${dd}`,
    dateTime: `${yyyy}-${mm}-${dd} ${hour}:00`
  }
}

async function login(phone: string) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: {
      phone,
      password: 'Passw0rd!'
    }
  })

  expect(response.statusCode).toBe(200)
  expect(response.json()).toMatchObject({
    code: 0,
    message: 'success',
    data: {
      token: expect.any(String)
    }
  })

  return response.json().data.token as string
}

const HOSTING_TEST_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')

async function createHostingMediaFixture() {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const createSession = async (purpose: 'driver-license' | 'gallery') => {
    const id = `test-hosting-${purpose}-${suffix}`
    await prisma.mediaUploadSession.create({ data: { id, domain: 'hosting', purpose, visibility: 'private', createdBy: customerAccountId, expiresAt: new Date(Date.now() + 60 * 60_000) } })
    return id
  }
  const createAsset = async (sessionId: string, purpose: 'driver-license' | 'gallery', filename: string) => {
    const objectKey = `private/draft/${sessionId}/${purpose}/${filename}`
    await memoryOss.put(objectKey, HOSTING_TEST_PNG, { mime: 'image/png', headers: { 'x-oss-object-acl': 'private', 'x-oss-forbid-overwrite': 'true' } })
    return prisma.fileAsset.create({ data: { kind: 'test-hosting', url: '', path: objectKey, objectKey, filename, mimeType: 'image/png', size: HOSTING_TEST_PNG.length, uploadedBy: customerAccountId, storageProvider: 'oss', mirrorStatus: 'synced', uploadSessionId: sessionId } })
  }
  const licenseUploadSessionId = await createSession('driver-license')
  const photoUploadSessionId = await createSession('gallery')
  const license = await createAsset(licenseUploadSessionId, 'driver-license', 'license.png')
  const photoOne = await createAsset(photoUploadSessionId, 'gallery', 'photo-one.png')
  const photoTwo = await createAsset(photoUploadSessionId, 'gallery', 'photo-two.png')
  return { licenseUploadSessionId, photoUploadSessionId, licenseAssetId: license.id, photoAssetIds: [photoOne.id, photoTwo.id] }
}

async function cleanupHostingArtifacts() {
  await prisma.$executeRawUnsafe(`
    DELETE FROM \`Vehicle\`
    WHERE \`id\` IN (
      SELECT \`vehicleId\`
      FROM \`HostingOwnerCarApplication\`
      WHERE \`id\` NOT IN (
        'owner_car_seed_pending',
        'owner_car_seed_verify_pending',
        'owner_car_seed_verified'
      )
      AND \`vehicleId\` IS NOT NULL
    )
  `).catch(() => undefined)
  await prisma.$executeRawUnsafe(`DELETE FROM \`HostingVehicleBinding\` WHERE \`sourceType\` = 'owner_car_application'`).catch(() => undefined)
  await prisma.$executeRawUnsafe(`DELETE FROM \`HostingVehicleBinding\` WHERE \`id\` LIKE 'binding_%'`).catch(() => undefined)
  await prisma.$executeRawUnsafe(`
    DELETE FROM \`HostingOwnerCarApplication\`
    WHERE \`id\` NOT IN (
      'owner_car_seed_pending',
      'owner_car_seed_verify_pending',
      'owner_car_seed_verified'
    )
  `).catch(() => undefined)
  await prisma.mediaPromotionJob.deleteMany({ where: { ownerType: 'hosting_owner_car_application' } }).catch(() => undefined)
  await prisma.fileAsset.deleteMany({ where: { uploadedBy: customerAccountId, kind: 'test-hosting' } }).catch(() => undefined)
  await prisma.mediaUploadSession.deleteMany({ where: { createdBy: customerAccountId, domain: 'hosting' } }).catch(() => undefined)
  await prisma.$executeRawUnsafe("DELETE FROM `HostingPurchaseApplication`").catch(() => undefined)
  await prisma.$executeRawUnsafe("DELETE FROM `WalletWithdrawal`").catch(() => undefined)
  await prisma.$executeRawUnsafe("DELETE FROM `WalletTransaction`").catch(() => undefined)

  if (!customerAccountId) {
    return
  }

  await prisma.account.update({
    where: {
      id: customerAccountId
    },
    data: {
      balance: 500_000
    }
  })
  await prisma.walletFundingMovement.deleteMany({ where: { accountId: customerAccountId } }).catch(() => undefined)
  await prisma.walletFundingLot.deleteMany({ where: { accountId: customerAccountId } }).catch(() => undefined)
  const lot = await prisma.walletFundingLot.create({ data: { accountId: customerAccountId, fundingType: 'commission', sourceType: 'hosting_contract_fixture', sourceId: `hosting-${Date.now()}`, originalAmount: 500_000, remainingAmount: 500_000, refundableAmount: 0, withdrawableAmount: 500_000, status: 'active' } })
  await prisma.walletFundingMovement.create({ data: { accountId: customerAccountId, lotId: lot.id, movementType: 'credit', amount: 500_000, relatedType: 'hosting_contract_fixture', relatedId: lot.id, description: '托管合同测试分润资金' } })

  // Other suites use the same customer and may have signed fulfillment tasks.
  const orders = await prisma.order.findMany({
    where: {
      accountId: customerAccountId,
      id: { in: [...hostingOrderIds] }
    },
    select: {
      id: true,
      orderNo: true
    }
  })

  if (orders.length === 0) {
    return
  }

  const orderIds = orders.map((order) => order.id)
  const orderNos = orders.map((order) => order.orderNo)

  await prisma.fulfillmentTaskLog.deleteMany({
    where: {
      task: {
        orderId: {
          in: orderIds
        }
      }
    }
  })

  await prisma.fulfillmentTask.deleteMany({
    where: {
      orderId: {
        in: orderIds
      }
    }
  })

  await prisma.transferProof.deleteMany({
    where: {
      orderNo: {
        in: orderNos
      }
    }
  })

  await prisma.payment.deleteMany({
    where: {
      orderId: {
        in: orderIds
      }
    }
  })

  await prisma.orderStatusLog.deleteMany({
    where: {
      orderId: {
        in: orderIds
      }
    }
  })

  await prisma.order.deleteMany({
    where: {
      id: {
        in: orderIds
      }
    }
  })

  await prisma.vehicleLock.deleteMany({
    where: {
      accountId: customerAccountId,
      orderNo: { in: orderNos }
    }
  })
  hostingOrderIds.clear()
}

async function ensureHostingVehicleBinding(vehicleId = 'vehicle_001') {
  await prisma.$executeRawUnsafe(`
    INSERT INTO \`HostingVehicleBinding\` (
      \`id\`,
      \`accountId\`,
      \`vehicleId\`,
      \`status\`,
      \`sourceType\`,
      \`plateNumber\`,
      \`location\`,
      \`insuranceStatus\`,
      \`nextMaintenanceAt\`,
      \`createdAt\`,
      \`updatedAt\`
    )
    VALUES (
      'binding_${vehicleId}',
      '${customerAccountId}',
      '${vehicleId}',
      'active',
      'seed',
      '${vehicleId === 'vehicle_001' ? '浙A-RV001' : '沪A-RV002'}',
      '${vehicleId === 'vehicle_001' ? '杭州西湖门店' : '上海虹桥门店'}',
      '有效至 2026-12-31',
      NOW(3) + INTERVAL 30 DAY,
      NOW(3),
      NOW(3)
    )
    ON DUPLICATE KEY UPDATE
      \`status\` = VALUES(\`status\`),
      \`sourceType\` = VALUES(\`sourceType\`),
      \`plateNumber\` = VALUES(\`plateNumber\`),
      \`location\` = VALUES(\`location\`),
      \`insuranceStatus\` = VALUES(\`insuranceStatus\`),
      \`nextMaintenanceAt\` = VALUES(\`nextMaintenanceAt\`),
      \`updatedAt\` = NOW(3)
  `)
}


async function createHostingIncomeOrder(input: {
  orderNo: string
  vehicleId?: string
  status: string
  pickupTime: Date
  returnTime: Date
  totalAmount: number
  actualAmount: number
  remarks?: string | null
}) {
  const order = await prisma.order.create({
    data: {
      orderNo: input.orderNo,
      accountId: customerAccountId,
      vehicleId: input.vehicleId ?? 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: input.pickupTime,
      returnTime: input.returnTime,
      status: input.status,
      totalAmount: input.totalAmount,
      actualAmount: input.actualAmount,
      insuranceType: 'basic',
      remarks: input.remarks ?? null,
      contactName: 'hosting income customer',
      contactPhone: '13800000000'
    }
  })

  hostingOrderIds.add(order.id)
  await prisma.orderStatusLog.create({
    data: {
      orderId: order.id,
      status: input.status,
      message: `seeded for hosting income contract: ${input.orderNo}`
    }
  })

  return order
}

async function seedHostingIncomeFixtures() {
  await ensureHostingVehicleBinding()

  const now = new Date()
  const todayStart = new Date(now)
  todayStart.setHours(8, 0, 0, 0)

  const tomorrow = new Date(todayStart)
  tomorrow.setDate(tomorrow.getDate() + 1)

  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 10, 0, 0, 0)
  const monthReturn = new Date(monthStart)
  monthReturn.setDate(monthReturn.getDate() + 2)

  const historicalPickup = new Date(monthStart)
  historicalPickup.setDate(Math.max(1, historicalPickup.getDate() + 3))
  const historicalReturn = new Date(historicalPickup)
  historicalReturn.setDate(historicalReturn.getDate() + 2)

  const suffix = Date.now().toString()

  await createHostingIncomeOrder({
    orderNo: `HOST${suffix}A`,
    status: 'in_use',
    pickupTime: todayStart,
    returnTime: tomorrow,
    totalAmount: 120_000,
    actualAmount: 120_000
  })

  const eligible = await createHostingIncomeOrder({
    orderNo: `HOST${suffix}B`,
    status: 'completed',
    pickupTime: historicalPickup,
    returnTime: historicalReturn,
    totalAmount: 80_000,
    actualAmount: 80_000
  })

  await createHostingIncomeOrder({
    orderNo: `HOST${suffix}C`,
    status: 'completed',
    pickupTime: monthStart,
    returnTime: monthReturn,
    totalAmount: 20_000,
    actualAmount: 20_000,
    remarks: `hosting-owner-order:${suffix}`
  })

  const binding = await prisma.hostingVehicleBinding.findFirstOrThrow({
    where: { accountId: customerAccountId, vehicleId: eligible.vehicleId, status: 'active' }
  })
  await prisma.hostingOrderCompletionSnapshot.create({ data: {
    orderId: eligible.id, capturedAt: historicalPickup, status: 'eligible', vehicleId: eligible.vehicleId,
    bindingId: binding.id, ownerAccountId: customerAccountId, revenueSharePercent: 60
  } })
  await prisma.order.update({ where: { id: eligible.id }, data: { attributionSnapshot: { hostingPickup: { vehicleId: eligible.vehicleId, capturedAt: historicalPickup.toISOString() } } } })
  const returnedToday = historicalReturn.toISOString().slice(0, 10) === now.toISOString().slice(0, 10)
  return { totalIncome: 480, todayPending: returnedToday ? 480 : 0, monthEstimate: 480 }
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  await assertIsolatedContractApp(app)
  const customer = await prisma.account.findUnique({
    where: {
      phone: '13800000000'
    },
    select: {
      id: true
    }
  })
  const mobileAdmin = await prisma.account.findUnique({
    where: {
      phone: '13700000000'
    },
    select: {
      id: true
    }
  })

  if (!customer) {
    throw new Error('seeded customer account missing')
  }
  if (!mobileAdmin) {
    throw new Error('seeded mobile admin account missing')
  }

  customerAccountId = customer.id
  await prisma.account.update({ where: { id: customerAccountId }, data: { paymentPasswordHash: await hashPassword('123456'), paymentPasswordFailedAttempts: 0, paymentPasswordLockedUntil: null } })
  mobileAdminId = mobileAdmin.id
  accessToken = await login('13800000000')
  adminToken = await login('13900000000')
  mobileAdminToken = await login('13700000000')
  const selected = await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: { authorization: `Bearer ${mobileAdminToken}` }, payload: { storeId: 'store_hz_001' } })
  expect(selected.statusCode, selected.body).toBe(200)
})

beforeEach(async () => {
  await cleanupHostingArtifacts()
})

afterAll(async () => {
  if (customerAccountId) await cleanupHostingArtifacts()
  await app.close()
})

describe('hosting contract', () => {
  it('removes legacy URL columns from owner-car applications', async () => {
    const columns = await prisma.$queryRaw<Array<{ column_name: string }>>`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'HostingOwnerCarApplication'
        AND column_name IN ('contractFileUrl', 'signatureAssetUrl')
      ORDER BY column_name
    `

    expect(columns).toEqual([])
  })

  it('returns popular hosting models and model detail', async () => {
    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/hosting/models/popular'
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: expect.arrayContaining([
        expect.objectContaining({
          id: expect.any(String),
          name: expect.any(String),
          brand: expect.any(String),
          image: expect.any(String),
          price: expect.any(Number)
        })
      ])
    })

    const modelId = listResponse.json().data[0].id as string
    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/hosting/models/${modelId}`
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(Object.keys(detailResponse.json().data.hostingInfo)).toEqual(['insurance'])
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: modelId,
        name: expect.any(String),
        brand: expect.any(String),
        images: expect.any(Array),
        specs: expect.any(Object),
        hostingInfo: expect.any(Object),
        detailedFeatures: expect.any(Array)
      }
    })
  })

  it('creates purchase applications from miniprogram endpoints and allows admin review', async () => {
    const approvedRemark = 'purchase review approved'
    const rejectedRemark = 'purchase review rejected'
    const modelsResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/hosting/models/popular'
    })

    expect(modelsResponse.statusCode).toBe(200)
    const modelId = modelsResponse.json().data[0].id as string

    const applicationCount = await prisma.hostingPurchaseApplication.count({ where: { modelId } })
    const staffApply = await app.inject({ method: 'POST', url: '/api/v1/hosting/new-car/apply',
      headers: { authorization: `Bearer ${adminToken}` }, payload: { modelId, name: '员工申请', phone: '13800000000' } })
    expect(staffApply.statusCode).toBe(403)
    await prisma.account.update({ where: { id: customerAccountId }, data: { status: 'disabled' } })
    try {
      for (const path of ['/new-car/apply', '/models/booking']) {
        const disabled = await app.inject({ method: 'POST', url: `/api/v1/hosting${path}`,
          headers: { authorization: `Bearer ${accessToken}` }, payload: { modelId, name: '停用客户申请', phone: '13800000000' } })
        expect(disabled.statusCode).toBe(401)
        expect(disabled.json().message).toBe('账号已停用，请联系管理员')
      }
    } finally {
      await prisma.account.update({ where: { id: customerAccountId }, data: { status: 'active' } })
    }
    expect(await prisma.hostingPurchaseApplication.count({ where: { modelId } })).toBe(applicationCount)

    const applyResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/hosting/new-car/apply',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        modelId,
        name: 'purchase applicant',
        phone: '13800000000'
      }
    })

    expect(applyResponse.statusCode).toBe(200)
    expect(applyResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: expect.any(String),
        applicationNo: expect.any(String),
        source: 'new_car_apply',
        status: 'pending',
        modelId,
        modelName: expect.any(String),
        contactName: 'purchase applicant',
        contactPhone: '13800000000'
      }
    })

    const bookingResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/hosting/models/booking',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        modelId,
        name: 'booking applicant',
        phone: '13800000000',
        city: 'Hangzhou',
        remark: 'please contact me soon'
      }
    })

    expect(bookingResponse.statusCode).toBe(200)
    expect(bookingResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: expect.any(String),
        applicationNo: expect.any(String),
        source: 'model_booking',
        status: 'pending',
        modelId,
        city: 'Hangzhou',
        remark: 'please contact me soon'
      }
    })

    const pendingListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/hosting/purchase-applications?status=pending&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(pendingListResponse.statusCode).toBe(200)
    expect(pendingListResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        applications: expect.arrayContaining([
          expect.objectContaining({
            id: applyResponse.json().data.id,
            source: 'new_car_apply',
            status: 'pending'
          }),
          expect.objectContaining({
            id: bookingResponse.json().data.id,
            source: 'model_booking',
            status: 'pending'
          })
        ]),
        pagination: expect.any(Object)
      }
    })

    const employee = await prisma.account.findUniqueOrThrow({ where: { id: mobileAdminId } })
    const mobileBase = '/api/ops/v1/hosting/purchase-applications'
    const mobileHeaders = { authorization: `Bearer ${mobileAdminToken}` }
    const mobileList = () => app.inject({ method: 'GET', url: `${mobileBase}?status=pending`, headers: mobileHeaders })
    const applicationId = applyResponse.json().data.id
    const reviewPurchase = () => app.inject({
      method: 'POST', url: `${mobileBase}/${applicationId}/review`, headers: mobileHeaders,
      payload: { action: 'approve', remark: approvedRemark }
    })
    try {
      await prisma.account.update({ where: { id: employee.id }, data: { roles: [] } })
      expect((await mobileList()).statusCode).toBe(403)
      const purchaseState = async () => ({
        application: await prisma.hostingPurchaseApplication.findUniqueOrThrow({ where: { id: applicationId } }),
        audits: await prisma.adminAuditLog.count({ where: { targetId: applicationId, action: { not: 'system.permission.denied' } } })
      })
      const beforeReview = await purchaseState()
      expect(beforeReview.application.status).toBe('pending')
      expect((await reviewPurchase()).statusCode).toBe(403)
      expect(await purchaseState()).toEqual(beforeReview)
      await prisma.account.update({ where: { id: employee.id }, data: {
        staffScope: 'headquarters', roles: [{ id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }]
      } })
      const authorized = await mobileList()
      expect(authorized.statusCode, authorized.body).toBe(200)
      expect(authorized.json().data.applications).toContainEqual(expect.objectContaining({ id: applicationId, status: 'pending' }))
      const reviews = await Promise.all([reviewPurchase(), reviewPurchase()])
      expect(reviews.map(response => response.statusCode).sort()).toEqual([200, 409])
      expect(await prisma.hostingPurchaseApplication.findUnique({ where: { id: applicationId } })).toMatchObject({
        status: 'approved', reviewedById: employee.id, reviewRemark: approvedRemark
      })
      await prisma.account.update({ where: { id: employee.id }, data: { roles: [] } })
      expect((await mobileList()).statusCode).toBe(403)
    } finally {
      await prisma.account.update({ where: { id: employee.id }, data: { staffScope: employee.staffScope, roles: employee.roles ?? [] } })
      await prisma.hostingPurchaseApplication.update({ where: { id: applicationId }, data: {
        status: 'pending', reviewRemark: null, reviewedAt: null, reviewedById: null
      } })
    }

    const approveResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/hosting/purchase-applications/${applyResponse.json().data.id}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve',
        remark: approvedRemark
      }
    })

    expect(approveResponse.statusCode).toBe(200)
    expect(approveResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: applyResponse.json().data.id,
        status: 'approved',
        reviewRemark: approvedRemark
      }
    })

    const approvedListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/hosting/purchase-applications?status=approved&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(approvedListResponse.statusCode).toBe(200)
    expect(approvedListResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        applications: expect.arrayContaining([
          expect.objectContaining({
            id: applyResponse.json().data.id,
            applicationNo: applyResponse.json().data.applicationNo,
            source: 'new_car_apply',
            status: 'approved',
            reviewRemark: approvedRemark
          })
        ]),
        pagination: expect.any(Object)
      }
    })

    const rejectResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/hosting/purchase-applications/${bookingResponse.json().data.id}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'reject',
        remark: rejectedRemark
      }
    })

    expect(rejectResponse.statusCode).toBe(200)
    expect(rejectResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: bookingResponse.json().data.id,
        status: 'rejected',
        reviewRemark: rejectedRemark
      }
    })

    const reverse = await app.inject({ method: 'POST',
      url: `/api/admin/v1/hosting/purchase-applications/${bookingResponse.json().data.id}/review`,
      headers: { authorization: `Bearer ${adminToken}` }, payload: { action: 'approve', remark: approvedRemark } })
    expect(reverse.statusCode).toBe(409)
    expect(await prisma.hostingPurchaseApplication.findUnique({ where: { id: bookingResponse.json().data.id } }))
      .toMatchObject({ status: 'rejected', reviewRemark: rejectedRemark })

    const progressUrl = '/api/v1/hosting/applications/progress'
    expect((await app.inject({ url: progressUrl })).statusCode).toBe(401)
    const progress = await app.inject({ url: progressUrl, headers: { authorization: 'Bearer ' + accessToken } })
    expect(progress.statusCode, progress.body).toBe(200)
    const { purchase, ownerCar } = progress.json().data
    expect(purchase).toContainEqual({ id: applyResponse.json().data.id, applicationNo: expect.any(String), status: 'approved', createdAt: expect.any(String), rejectionReason: null })
    expect(purchase).toContainEqual({ id: bookingResponse.json().data.id, applicationNo: expect.any(String), status: 'rejected', createdAt: expect.any(String), rejectionReason: rejectedRemark })
    expect(ownerCar).toContainEqual({ id: 'owner_car_seed_verify_pending', applicationNo: 'HOCSEEDVERIFY', status: 'verify_pending', createdAt: expect.any(String), rejectionReason: null, assetStatus: 'pending', fulfillmentTaskStatus: 'pending', revenueSharePercent: null })
    const other = await prisma.account.findFirstOrThrow({ where: { userType: 'customer', status: 'active', id: { not: customerAccountId } } })
    const unrelated = await app.inject({ url: progressUrl + '?accountId=' + customerAccountId, headers: { authorization: 'Bearer ' + await issueTestCustomerToken(app, other.id) } })
    expect(unrelated.statusCode).toBe(200)
    expect(unrelated.json().data.purchase).not.toContainEqual(expect.objectContaining({ id: bookingResponse.json().data.id }))
    expect(unrelated.json().data.ownerCar).not.toContainEqual(expect.objectContaining({ id: 'owner_car_seed_verify_pending' }))

    const rejectedListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/hosting/purchase-applications?status=rejected&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(rejectedListResponse.statusCode).toBe(200)
    expect(rejectedListResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        applications: expect.arrayContaining([
          expect.objectContaining({
            id: bookingResponse.json().data.id,
            applicationNo: bookingResponse.json().data.applicationNo,
            source: 'model_booking',
            status: 'rejected',
            reviewRemark: rejectedRemark
          })
        ]),
        pagination: expect.any(Object)
      }
    })
  })

  it('creates owner-car applications with real store data and allows admin review', async ({ onTestFinished }) => {
    const contractNo = 'HOC-CONTRACT-20260509-01'
    const storeListResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/hosting/stores?cityId=330100'
    })

    expect(storeListResponse.statusCode).toBe(200)
    expect(storeListResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: expect.arrayContaining([
        expect.objectContaining({
          id: 'store_hz_001',
          cityId: '330100',
          name: expect.any(String),
          address: expect.any(String),
          latitude: expect.any(Number),
          longitude: expect.any(Number)
        })
      ])
    })

    expect((await app.inject({ url: '/api/v1/hosting/old-car/plans' })).json().data).toEqual([
      { code: 'A', revenueSharePercent: 30, maintenanceBy: 'platform' },
      { code: 'B', revenueSharePercent: 40, maintenanceBy: 'owner' }
    ])
    const hostingMedia = await createHostingMediaFixture()
    for (const revenueSharePercent of [null, undefined, 60, 70, '30', [30, 40]]) {
      const response = await app.inject({ method: 'POST', url: '/api/v1/hosting/old-car/apply', headers: { authorization: 'Bearer ' + accessToken },
        payload: { ...hostingMedia, ownerName: '测试申请', phone: '13800000000', cityId: '330100', storeId: 'store_hz_001', revenueSharePercent } })
      expect(response.statusCode).toBe(400)
      expect(response.json()).toMatchObject({ code: 400, message: '请选择托管方案，车主分成仅支持30%或40%' })
    }
    const applyResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/hosting/old-car/apply',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        licenseAssetId: hostingMedia.licenseAssetId,
        photoAssetIds: hostingMedia.photoAssetIds,
        licenseUploadSessionId: hostingMedia.licenseUploadSessionId,
        photoUploadSessionId: hostingMedia.photoUploadSessionId,
        ownerName: 'owner car applicant', revenueSharePercent: 30,
        phone: '13800000000',
        cityId: '330100',
        storeId: 'store_hz_001'
      }
    })

    expect(applyResponse.statusCode).toBe(200)
    expect(applyResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: expect.any(String),
        applicationNo: expect.any(String),
        ownerName: 'owner car applicant',
        phone: '13800000000',
        cityId: '330100',
        cityName: expect.any(String),
        storeId: 'store_hz_001',
        storeName: expect.any(String),
        licenseAssetId: hostingMedia.licenseAssetId,
        photoAssetIds: hostingMedia.photoAssetIds,
        status: 'pending',
        mediaStatus: 'ready',
        applicant: {
          phone: '13800000000'
        }
      }
    })

    const privateLicense = await app.inject({
      method: 'GET',
      url: `/api/v1/media-assets/${hostingMedia.licenseAssetId}/content`,
      headers: { authorization: `Bearer ${adminToken}` }
    })
    expect(privateLicense.statusCode).toBe(200)
    expect(privateLicense.headers['cache-control']).toBe('private, no-store')
    expect(privateLicense.headers['x-content-type-options']).toBe('nosniff')
    expect(privateLicense.rawPayload).toEqual(HOSTING_TEST_PNG)

    const unauthorizedLicense = await app.inject({
      method: 'GET',
      url: `/api/v1/media-assets/${hostingMedia.licenseAssetId}/content`,
      headers: { authorization: `Bearer ${mobileAdminToken}` }
    })
    expect(unauthorizedLicense.statusCode).toBe(403)

    const pendingListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/hosting/owner-car-applications?status=pending&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(pendingListResponse.statusCode).toBe(200)
    expect(pendingListResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        applications: expect.arrayContaining([
          expect.objectContaining({
            id: applyResponse.json().data.id,
            applicationNo: applyResponse.json().data.applicationNo,
            ownerName: 'owner car applicant',
            phone: '13800000000',
            cityId: '330100',
            storeId: 'store_hz_001',
            status: 'pending'
          })
        ]),
        pagination: expect.any(Object)
      }
    })

    const reviewResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/hosting/owner-car-applications/${applyResponse.json().data.id}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve',
        remark: 'owner car review approved'
      }
    })

    expect(reviewResponse.statusCode).toBe(200)
    expect(reviewResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: applyResponse.json().data.id,
        status: 'verify_pending',
        reviewRemark: 'owner car review approved',
        fulfillmentTaskId: expect.any(String),
        fulfillmentTaskNo: expect.stringMatching(/^TK\d{8}[A-Z0-9]{6}$/),
        fulfillmentTaskStatus: 'pending'
      }
    })

    const reviewPayload = reviewResponse.json().data as {
      fulfillmentTaskId: string
      fulfillmentTaskNo: string
    }

    const verifyPendingListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/hosting/owner-car-applications?status=verify_pending&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(verifyPendingListResponse.statusCode).toBe(200)
    expect(verifyPendingListResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        applications: expect.arrayContaining([
          expect.objectContaining({
            id: applyResponse.json().data.id,
            applicationNo: applyResponse.json().data.applicationNo,
            status: 'verify_pending',
            fulfillmentTaskId: reviewPayload.fulfillmentTaskId,
            fulfillmentTaskNo: reviewPayload.fulfillmentTaskNo,
            fulfillmentTaskStatus: 'pending'
          })
        ])
      }
    })

    const adminTaskListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/fulfillment/tasks?taskType=hosting_verify&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(adminTaskListResponse.statusCode).toBe(200)
    expect(adminTaskListResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        tasks: expect.arrayContaining([
          expect.objectContaining({
            id: reviewPayload.fulfillmentTaskId,
            taskNo: reviewPayload.fulfillmentTaskNo,
            taskType: 'hosting_verify',
            orderId: null,
            orderNo: null,
            sourceType: 'hosting_owner_car_application',
            sourceId: applyResponse.json().data.id,
            applicationNo: applyResponse.json().data.applicationNo,
            storeId: 'store_hz_001',
            contactName: 'owner car applicant',
            contactPhone: '13800000000',
            checklist: expect.arrayContaining([
              expect.objectContaining({
                code: 'exterior',
                label: '外观核验',
                required: true
              }),
              expect.objectContaining({
                code: 'vehicle_signature',
                label: '车辆与签字确认',
                required: true
              })
            ])
          })
        ])
      }
    })

    const assignResponse = await app.inject({
      method: 'PUT',
      url: `/api/admin/v1/fulfillment/tasks/${reviewPayload.fulfillmentTaskId}/assign`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        assigneeId: mobileAdminId,
        dueAt: formatDate(1, '18').dateTime
      }
    })

    expect(assignResponse.statusCode).toBe(200)
    expect(assignResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: reviewPayload.fulfillmentTaskId,
        taskType: 'hosting_verify',
        assigneeId: mobileAdminId
      }
    })

    const opsTaskListResponse = await app.inject({
      method: 'GET',
      url: '/api/ops/v1/tasks?taskType=hosting_verify&status=pending&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${mobileAdminToken}`
      }
    })

    expect(opsTaskListResponse.statusCode).toBe(200)
    expect(opsTaskListResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        tasks: expect.arrayContaining([
          expect.objectContaining({
            id: reviewPayload.fulfillmentTaskId,
            taskType: 'hosting_verify',
            assigneeId: mobileAdminId,
            sourceType: 'hosting_owner_car_application',
            sourceId: applyResponse.json().data.id,
            applicationNo: applyResponse.json().data.applicationNo,
            checklist: expect.arrayContaining([
              expect.objectContaining({
                code: 'exterior',
                label: '外观核验'
              })
            ])
          })
        ])
      }
    })

    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==', 'base64')
    const uploadTaskAsset = async (filename: string, taskId = reviewPayload.fulfillmentTaskId) => {
      const boundary = `hosting-asset-${filename}`
      const upload = (token: string) => app.inject({ method: 'POST', url: `/api/ops/v1/tasks/${taskId}/evidence/upload`, headers: { authorization: `Bearer ${token}`, 'content-type': `multipart/form-data; boundary=${boundary}` }, payload: Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"${filename}\"\r\nContent-Type: image/png\r\n\r\n`), png, Buffer.from(`\r\n--${boundary}--\r\n`)]) })
      const snapshot = async () => ({
        task: await prisma.fulfillmentTask.findUniqueOrThrow({ where: { id: taskId }, include: { logs: true } }),
        assets: await prisma.fileAsset.count(), objects: memoryOss.keys()
      })
      const before = await snapshot()
      expect(before.task.assigneeId).toBe(mobileAdminId)
      const denied = await upload(adminToken)
      expect(denied.statusCode, denied.body).toBe(403)
      expect(denied.json().message).toBe('当前账号无权办理此任务')
      expect(await snapshot()).toEqual(before)
      const response = await upload(mobileAdminToken)
      expect(response.statusCode, response.body).toBe(200)
      return response.json().data.id as string
    }
    const imageAssetId = await uploadTaskAsset('hosting-image.png')
    const signatureAssetId = await uploadTaskAsset('hosting-signature.png')
    const contractFileAssetId = await uploadTaskAsset('hosting-contract.png')
    let masterVehicleId = 'vehicle_missing_hosting'
    const intakePayload = { revenueSharePercent: 30, licensePlate: 'ZJ-HOC-09', imageAssetId, photoAssetIds: [imageAssetId], signatureAssetId, contractNo, contractFileAssetId }
    const rejectIntake = async (extra: Record<string, unknown> = {}) => app.inject({
      method: 'PUT', url: `/api/ops/v1/tasks/${reviewPayload.fulfillmentTaskId}/status`,
      headers: { authorization: `Bearer ${mobileAdminToken}` },
      payload: { status: 'completed', assetIntake: { ...intakePayload, vehicleId: masterVehicleId, ...extra } }
    })
    const missingVehicle = await rejectIntake()
    expect(missingVehicle.statusCode).toBe(409)
    expect(missingVehicle.json().message).toContain('车辆库')
    expect(await prisma.vehicle.findUnique({ where: { id: masterVehicleId } })).toBeNull()
    const brandProfile = await prisma.brandModelProfile.create({ data: {
      brand: '托管契约测试品牌', model: 'V90', vehicleType: 'motorhome_c', rentalBasePriceCents: 68000,
      images: [], features: []
    } })
    const masterResponse = await app.inject({ method: 'POST', url: '/api/admin/v1/vehicles',
      headers: { authorization: `Bearer ${adminToken}` }, payload: {
        name: '独立托管车辆', brand: '托管契约测试品牌', model: 'V90', vehicleType: 'motorhome_c',
        brandModelProfileId: brandProfile.id, businessForms: ['consignment_sale'], storeId: 'store_hz_001',
        licensePlate: 'ZJ-HOC-09', seats: 4, beds: 2, status: 'available',
        images: ['https://example.com/vehicle-master.jpg'], features: ['独立配置'], reason: '托管验收前车辆入库'
      } })
    expect(masterResponse.statusCode, masterResponse.body).toBe(200)
    masterVehicleId = masterResponse.json().data.id
    expect((await rejectIntake()).statusCode).toBe(409)
    await prisma.vehicle.update({ where: { id: masterVehicleId }, data: { businessForms: ['consignment_sale', 'hosting'] } })
    const candidateUrl = `/api/ops/v1/tasks/${reviewPayload.fulfillmentTaskId}/hosting-vehicles`
    const readCandidates = (token: string) => app.inject({
      method: 'GET',
      url: candidateUrl,
      headers: { authorization: `Bearer ${token}` }
    })
    expect((await readCandidates(mobileAdminToken)).statusCode).toBe(403)
    const intakeRole = { id: 9402, code: 'hosting_test_vehicle_intake', type: 'admin', name: '托管车辆入场' }
    const employee = await prisma.account.findUniqueOrThrow({ where: { id: mobileAdminId } })
    await prisma.adminRolePermission.create({ data: { roleCode: intakeRole.code, roleName: intakeRole.name, roleType: intakeRole.type, permissions: ['vehicles.manage'] } })
    onTestFinished(async () => {
      await prisma.account.update({ where: { id: employee.id }, data: { roles: employee.roles ?? [] } })
      await prisma.adminRolePermission.deleteMany({ where: { roleCode: intakeRole.code } })
    })
    await prisma.account.update({ where: { id: employee.id }, data: { roles: [...(Array.isArray(employee.roles) ? employee.roles : []), intakeRole] } })
    const candidateResponse = await readCandidates(mobileAdminToken)
    expect(candidateResponse.statusCode, candidateResponse.body).toBe(200)
    expect(candidateResponse.json().data.vehicles).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: masterVehicleId, licensePlate: 'ZJ-HOC-09', storeId: 'store_hz_001' })
    ]))
    expect(candidateResponse.json().data.vehicles.find((item: { id: string }) => item.id === masterVehicleId)).not.toHaveProperty('vin')
    expect((await readCandidates(adminToken)).statusCode).toBe(403)
    expect((await readCandidates(accessToken)).statusCode).toBe(403)
    const unrelatedCandidateReaderToken = app.jwt.sign({ sub: 'unrelated-mobile-admin', phone: '13700009998', userType: 'mobile_admin', roles: [] })
    expect((await readCandidates(unrelatedCandidateReaderToken)).statusCode).toBe(401)
    for (const revenueSharePercent of [undefined, null, 60, 70]) {
      expect((await rejectIntake({ revenueSharePercent })).statusCode).toBe(400)
    }
    expect((await rejectIntake({ revenueSharePercent: 65 })).statusCode).toBe(400)
    expect((await rejectIntake({ vehicleId: '' })).statusCode).toBe(400)
    expect((await rejectIntake({ vehicleId: 'vehicle_missing_hosting' })).statusCode).toBe(409)
    await prisma.vehicle.update({ where: { id: masterVehicleId }, data: { storeId: 'store_sh_001' } })
    expect((await readCandidates(mobileAdminToken)).json().data.vehicles.some((item: { id: string }) => item.id === masterVehicleId)).toBe(false)
    expect((await rejectIntake()).statusCode).toBe(409)
    await prisma.vehicle.update({ where: { id: masterVehicleId }, data: { storeId: 'store_hz_001' } })
    expect((await rejectIntake({ licensePlate: '其他车牌' })).statusCode).toBe(409)
    const existingContract = await prisma.hostingVehicleBinding.create({ data: {
      accountId: customerAccountId, vehicleId: masterVehicleId, sourceType: 'owner_car', plateNumber: 'ZJ-HOC-09',
      contractNo: 'SIGNED-OLD', revenueSharePercent: 70
    } })
    try {
      const conflict = await rejectIntake()
      expect(conflict.statusCode, conflict.body).toBe(409)
      expect(conflict.json().message).toContain('不能覆盖原合同')
      expect(await prisma.hostingVehicleBinding.findUniqueOrThrow({ where: { id: existingContract.id } })).toEqual(existingContract)
    } finally {
      await prisma.hostingVehicleBinding.delete({ where: { id: existingContract.id } })
    }
    // Old template parameters and on-site price edits are explicitly rejected.
    expect((await rejectIntake({ modelCatalogId: 'obsolete' })).statusCode).toBe(400)
    expect((await rejectIntake({ dailyPriceCents: 1 })).statusCode).toBe(400)
    expect(await prisma.fulfillmentTask.findUniqueOrThrow({ where: { id: reviewPayload.fulfillmentTaskId } })).toMatchObject({ status: 'pending' })

    const completeResponse = await app.inject({
      method: 'PUT',
      url: `/api/ops/v1/tasks/${reviewPayload.fulfillmentTaskId}/status`,
      headers: {
        authorization: `Bearer ${mobileAdminToken}`
      },
      payload: {
        status: 'completed',
        note: 'owner-car verification passed',
        assetIntake: {
          vehicleId: masterVehicleId,
          licensePlate: 'ZJ-HOC-09',
          imageAssetId,
          photoAssetIds: [imageAssetId],
          signatureAssetId,
          contractNo,
          contractFileAssetId,
          contractSignedAt: '2026-05-09T10:00:00.000Z',
          contractStartDate: '2026-05-10',
          contractEndDate: '2029-05-09',
          revenueSharePercent: 30,
          insuranceStatus: 'valid',
          operationCertificateNo: 'OP-HOC-09'
        },
        completionResult: {
          resultType: 'normal',
          summary: 'owner-car verification passed with formal assets',
          mileage: 12600,
          checklist: [
            {
              code: 'exterior',
              passed: true,
              assetIds: [imageAssetId]
            },
            {
              code: 'vehicle_signature',
              passed: true,
              remark: 'Vehicle and e-signature captured'
            }
          ],
          assetIds: [imageAssetId]
        }
      }
    })

    expect(completeResponse.statusCode).toBe(200)
    expect(completeResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: reviewPayload.fulfillmentTaskId,
        taskType: 'hosting_verify',
        status: {
          code: 'completed'
        },
        note: 'owner-car verification passed',
        completionResult: {
          summary: 'owner-car verification passed with formal assets',
          checklist: expect.arrayContaining([
            expect.objectContaining({
              code: 'vehicle_signature',
              passed: true
            })
          ]),
          assetIntake: expect.objectContaining({
            vehicleId: masterVehicleId,
            bindingId: expect.any(String),
            assetStatus: 'onboarded',
            contractNo,
            signatureAssetId,
            contractFileAssetId
          })
        }
      }
    })

    const onboardedApplication = await prisma.hostingOwnerCarApplication.findUniqueOrThrow({
      where: { id: applyResponse.json().data.id }
    })
    expect(onboardedApplication).toMatchObject({
      status: 'verified',
      assetStatus: 'onboarded',
      vehicleId: masterVehicleId,
      contractNo
    })
    expect(onboardedApplication.assetSnapshot).toMatchObject({
      contractFileAssetId,
      signatureAssetId
    })
    expect(onboardedApplication.assetSnapshot).not.toHaveProperty('vin')
    expect(onboardedApplication.vehicleId).toEqual(expect.any(String))
    expect(onboardedApplication.bindingId).toEqual(expect.any(String))

    const onboardedVehicle = await prisma.vehicle.findUniqueOrThrow({
      where: { id: masterVehicleId }
    })
    expect(onboardedVehicle).toMatchObject({
      id: masterVehicleId, name: '独立托管车辆', brand: '托管契约测试品牌', model: 'V90',
      vehicleType: 'motorhome_c', seats: 4, beds: 2,
      businessForms: ['consignment_sale', 'hosting'], brandModelProfileId: brandProfile.id,
      images: ['https://example.com/vehicle-master.jpg'], features: ['独立配置'],
      licensePlate: 'ZJ-HOC-09', sourceType: 'hosting', status: 'available', storeId: 'store_hz_001'
    })

    const onboardedBinding = await prisma.hostingVehicleBinding.findFirstOrThrow({
      where: { accountId: customerAccountId, vehicleId: onboardedVehicle.id, status: 'active' }
    })
    expect(onboardedBinding).toMatchObject({
      status: 'active',
      sourceType: 'owner_car_application',
      plateNumber: 'ZJ-HOC-09',
      contractNo,
      contractFileUrl: null,
      signatureAssetUrl: null,
      revenueSharePercent: 30
    })

    const verifiedListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/hosting/owner-car-applications?status=verified&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(verifiedListResponse.statusCode).toBe(200)
    expect(verifiedListResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        applications: expect.arrayContaining([
          expect.objectContaining({
            id: applyResponse.json().data.id,
            applicationNo: applyResponse.json().data.applicationNo,
            status: 'verified',
            assetStatus: 'onboarded',
            vehicleId: onboardedVehicle.id,
            bindingId: onboardedBinding.id,
            contractNo,
            contractFileAssetId,
            signatureAssetId,
            fulfillmentTaskId: reviewPayload.fulfillmentTaskId,
            fulfillmentTaskNo: reviewPayload.fulfillmentTaskNo,
            fulfillmentTaskStatus: 'completed'
          })
        ])
      }
    })
    const verifiedApplication = verifiedListResponse.json().data.applications.find((item: { id: string }) => item.id === applyResponse.json().data.id)
    expect(verifiedApplication).not.toHaveProperty('contractFileUrl')
    expect(verifiedApplication).not.toHaveProperty('signatureAssetUrl')
    const savedReferences = await prisma.fileAssetReference.findMany({
      where: { ownerType: 'hosting_owner_car_application', ownerId: applyResponse.json().data.id, assetId: { in: [signatureAssetId, contractFileAssetId] } }
    })
    expect(savedReferences).toEqual(expect.arrayContaining([
      expect.objectContaining({ assetId: contractFileAssetId, field: 'contractFileAssetId', purpose: 'signed', visibility: 'private' }),
      expect.objectContaining({ assetId: signatureAssetId, field: 'signatureAssetId', purpose: 'signed', visibility: 'private' })
    ]))
    const unrelated = await prisma.account.create({ data: { phone: '13700009998', passwordHash: await hashPassword('Passw0rd!'), userType: 'staff', staffScope: 'store', roles: [], nickname: '无审核权限员工' } })
    onTestFinished(async () => { await prisma.account.delete({ where: { id: unrelated.id } }) })
    const unrelatedMobileToken = await login(unrelated.phone)
    for (const assetId of [signatureAssetId, contractFileAssetId]) {
      const adminRead = await app.inject({ method: 'GET', url: `/api/v1/media-assets/${assetId}/content`, headers: { authorization: `Bearer ${adminToken}` } })
      expect(adminRead.statusCode, adminRead.body).toBe(200)
      expect(adminRead.headers['cache-control']).toBe('private, no-store')
      expect(adminRead.headers['x-content-type-options']).toBe('nosniff')
      expect(adminRead.rawPayload).toEqual(png)
      const unauthorizedRead = await app.inject({ method: 'GET', url: `/api/v1/media-assets/${assetId}/content`, headers: { authorization: `Bearer ${unrelatedMobileToken}` } })
      expect(unauthorizedRead.statusCode).toBe(403)
    }

    const adminHeaders = { authorization: `Bearer ${adminToken}` }
    const opsHeaders = { authorization: `Bearer ${mobileAdminToken}` }
    const snapshotRental = async (orderNo: string) => {
      const order = await createHostingIncomeOrder({
        orderNo, vehicleId: masterVehicleId, status: 'in_use', totalAmount: 80000, actualAmount: 80000,
        pickupTime: new Date('2026-11-01T00:00:00.000Z'), returnTime: new Date('2026-11-02T00:00:00.000Z')
      })
      await prisma.$transaction(async tx => {
        await captureHostingContractAtPickup(tx, order.id)
        await tx.order.update({ where: { id: order.id }, data: { status: 'settled' } })
      })
      return order.id
    }
    const oldRentalId = await snapshotRental('HOST-TEST-RESIGN-OLD')
    const terminated = await app.inject({ method: 'POST',
      url: `/api/admin/v1/hosting/bindings/${onboardedBinding.id}/terminate`, headers: adminHeaders, payload: { reason: '测试合同到期后重新签约' } })
    expect(terminated.statusCode, terminated.body).toBe(200)

    const bypass = await app.inject({ method: 'POST', url: '/api/admin/v1/hosting/vehicle-bindings', headers: adminHeaders,
      payload: { accountId: customerAccountId, vehicleId: masterVehicleId, sourceType: 'owner_car_application', plateNumber: 'ZJ-HOC-09', revenueSharePercent: 40 } })
    expect(bypass.statusCode, bypass.body).toBe(409)
    expect(bypass.body).toContain('重新提交自有车托管申请')

    const renewalMedia = await createHostingMediaFixture()
    const reapply = await app.inject({ method: 'POST', url: '/api/v1/hosting/old-car/apply', headers: { authorization: `Bearer ${accessToken}` },
      payload: { ...renewalMedia, ownerName: '测试续签车主', phone: '13800000000', cityId: '330100', storeId: 'store_hz_001', revenueSharePercent: 40 } })
    expect(reapply.statusCode, reapply.body).toBe(200)
    expect(reapply.json().data).toMatchObject({ status: 'pending', revenueSharePercent: 40 })
    const renewalId = reapply.json().data.id as string
    const approved = await app.inject({ method: 'POST', url: `/api/admin/v1/hosting/owner-car-applications/${renewalId}/review`,
      headers: adminHeaders, payload: { action: 'approve', remark: '重新验车' } })
    expect(approved.statusCode, approved.body).toBe(200)
    const taskId = approved.json().data.fulfillmentTaskId as string
    expect(taskId).not.toBe(reviewPayload.fulfillmentTaskId)
    const assigned = await app.inject({ method: 'PUT', url: `/api/admin/v1/fulfillment/tasks/${taskId}/assign`,
      headers: adminHeaders, payload: { assigneeId: mobileAdminId, dueAt: formatDate(1, '18').dateTime } })
    expect(assigned.statusCode, assigned.body).toBe(200)

    const newImage = await uploadTaskAsset('renewal-image.png', taskId)
    const newSignature = await uploadTaskAsset('renewal-signature.png', taskId)
    const newContractFile = await uploadTaskAsset('renewal-contract.png', taskId)
    const renewedContractNo = 'HOC-CONTRACT-20261129-02'
    const completeRenewal = (number: string, percent: number) => app.inject({ method: 'PUT', url: `/api/ops/v1/tasks/${taskId}/status`, headers: opsHeaders,
      payload: { status: 'completed', completionResult: { summary: '重新验车通过' }, assetIntake: {
        vehicleId: masterVehicleId, licensePlate: 'ZJ-HOC-09', imageAssetId: newImage, photoAssetIds: [newImage],
        signatureAssetId: newSignature, contractNo: number, contractFileAssetId: newContractFile, revenueSharePercent: percent
      } } })
    expect((await completeRenewal(contractNo, 40)).statusCode).toBe(409)
    expect((await completeRenewal(renewedContractNo, 30)).statusCode).toBe(409)
    const renewed = await completeRenewal(renewedContractNo, 40)
    expect(renewed.statusCode, renewed.body).toBe(200)

    const history = await prisma.hostingVehicleBinding.findMany({ where: { accountId: customerAccountId, vehicleId: masterVehicleId } })
    expect(history).toHaveLength(2)
    expect(history).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: onboardedBinding.id, status: 'terminated', contractNo, revenueSharePercent: 30, unclosedVehicleId: null }),
      expect.objectContaining({ status: 'active', contractNo: renewedContractNo, revenueSharePercent: 40, unclosedVehicleId: masterVehicleId })
    ]))
    const currentBinding = history.find(binding => binding.status === 'active')!
    expect(await prisma.hostingOwnerCarApplication.findUniqueOrThrow({ where: { id: renewalId } })).toMatchObject({
      status: 'verified', vehicleId: masterVehicleId, bindingId: currentBinding.id
    })
    const newRentalId = await snapshotRental('HOST-TEST-RESIGN-NEW')
    expect(await prisma.hostingOrderCompletionSnapshot.findUnique({ where: { orderId: oldRentalId } })).toMatchObject({
      bindingId: onboardedBinding.id, contractNo, revenueSharePercent: 30
    })
    expect(await prisma.hostingOrderCompletionSnapshot.findUnique({ where: { orderId: newRentalId } })).toMatchObject({
      bindingId: currentBinding.id, contractNo: renewedContractNo, revenueSharePercent: 40
    })
    for (const [orderId, amount] of [[oldRentalId, 240], [newRentalId, 320]] as const) {
      const settlement = await app.inject({ url: `/api/admin/v1/hosting/income-ledger/${orderId}/settlement-review`, headers: adminHeaders })
      expect(settlement.statusCode, settlement.body).toBe(200)
      expect(settlement.json().data).toMatchObject({ canSettle: true, ownerShareAmount: amount })
    }
    await expect(prisma.hostingVehicleBinding.create({ data: {
      accountId: customerAccountId, vehicleId: masterVehicleId, status: 'paused', sourceType: 'test', plateNumber: 'ZJ-HOC-09'
    } })).rejects.toMatchObject({ code: 'P2002' })
  })

  it('returns hosting income summary, bound vehicles, and bound vehicle detail', async () => {
    const expected = await seedHostingIncomeFixtures()

    const incomeResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/hosting/income',
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(incomeResponse.statusCode).toBe(200)
    expect(incomeResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        totalIncome: expected.totalIncome,
        todayPending: expected.todayPending,
        monthEstimate: expected.monthEstimate,
        availableBalance: 5000,
        frozenBalance: 0
      }
    })

    const vehiclesResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/hosting/vehicles',
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(vehiclesResponse.statusCode).toBe(200)
    expect(vehiclesResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: [
        expect.objectContaining({
          id: 'vehicle_001',
          thumbnail: expect.any(String),
          plateNumber: expect.any(String),
          status: expect.any(String),
          statusText: expect.any(String),
          todayIncome: expected.todayPending,
          monthIncome: expected.monthEstimate,
          totalIncome: expected.totalIncome,
          location: expect.any(String),
          defaultStoreId: 'store_hz_001'
        })
      ]
    })

    const detailResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/hosting/vehicles/vehicle_001',
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: 'vehicle_001',
        name: expect.any(String),
        plate: expect.any(String),
        image: expect.any(String),
        status: expect.any(String),
        statusText: expect.any(String),
        todayIncome: expected.todayPending,
        monthIncome: expected.monthEstimate,
        totalIncome: expected.totalIncome,
        location: expect.any(String),
        insurance: expect.any(String),
        nextMaintenance: expect.any(String),
        defaultStoreId: 'store_hz_001',
        blockedRanges: expect.any(Array)
      }
    })
  })

  it('does not allow an owner to read an unbound hosting vehicle detail', async () => {
    await ensureHostingVehicleBinding('vehicle_001')

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/hosting/vehicles/vehicle_002',
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(response.statusCode).toBe(404)
    expect(response.json()).toMatchObject({
      code: 404,
      data: null
    })
  })


  it('returns hosting income detail with income records and withdraw records', async () => {
    const expected = await seedHostingIncomeFixtures()
    const withdrawal = await app.inject({
      method: 'POST',
      url: '/api/v1/wallet/withdraw',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        amount: 100,
        accountType: 'wechat',
        accountInfo: 'hosting-income-detail-wechat',
        paymentPassword: '123456'
      }
    })

    expect(withdrawal.statusCode).toBe(200)

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/hosting/income/detail?page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        summary: {
          totalIncome: expected.totalIncome,
          todayPending: expected.todayPending,
          monthEstimate: expected.monthEstimate,
          availableBalance: 4900,
          frozenBalance: 100
        },
        incomeRecords: expect.arrayContaining([
          expect.objectContaining({
            orderNo: expect.stringMatching(/^HOST/),
            vehicleId: 'vehicle_001',
            vehicleName: expect.any(String),
            orderAmount: 800,
            amount: 480,
            status: expect.any(String),
            statusText: expect.any(String)
          })
        ]),
        withdrawRecords: [
          expect.objectContaining({
            withdrawalNo: expect.any(String),
            amount: 100,
            status: 'pending',
            statusText: expect.any(String),
            accountType: 'wechat'
          })
        ],
        pagination: {
          current: 1,
          pageSize: 20,
          total: 1,
          pages: 1
        }
      }
    })
  })

  it('submits a hosting withdraw request and exposes it in the existing admin wallet review queue', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/hosting/withdraw',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        amount: 100,
        method: 'wechat',
        account: 'hosting-wechat-13800000000',
        accountName: 'hosting owner',
        paymentPassword: '123456'
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: expect.any(String),
        withdrawalNo: expect.any(String),
        amount: 100,
        accountType: 'wechat',
        accountInfo: expect.stringContaining('hosting-wechat-13800000000'),
        status: 'pending',
        createdAt: expect.any(String)
      }
    })

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/wallet/withdrawals?status=pending&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        withdrawals: expect.arrayContaining([
          expect.objectContaining({
            id: response.json().data.id,
            withdrawalNo: response.json().data.withdrawalNo,
            amount: 100,
            status: 'pending',
            accountType: 'wechat'
          })
        ])
      }
    })
  })


})

import 'dotenv/config'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import bcrypt from 'bcryptjs'
import { Prisma, PrismaClient } from '@prisma/client'
import { assertTestDataMutationAllowed } from '../src/lib/test-data-mutation-guard.js'
import { roleDefinitions } from '../src/services/system-role-service.js'

const TEST_MARK = '[TEST]'
const DEFAULT_PASSWORD = 'Passw0rd!'
const DEFAULT_AVATAR = 'https://example.com/avatar/default.png'
const jsonNull = Prisma.JsonNull

const BASE_ACCOUNT_PHONES = {
  customer: '13800000000',
  communityAuthor: '13600000000',
  pcAdmin: '13900000000',
  mobileAdmin: '13700000000'
} as const

const json = (value: Prisma.InputJsonValue) => value
const date = (value: string) => new Date(value)
const testUrl = (file: string) => `https://example.com/test/${file}`

interface ManualSeedBaseContext {
  customerId: string
  communityAuthorId: string
  pcAdminId: string
  mobileAdminId: string
}

interface ManualSeedAccounts {
  rentalUserAId: string
  rentalUserBId: string
  communityUserId: string
  investorUserId: string
  mobileApplicantId: string
  storeApplicantId: string
  financeApplicantId: string
  financeAdminId: string
  contentAdminId: string
  storeOperatorId: string
}

interface ManualSeedResources {
  agencyStoreId: string
  partnerStoreId: string
  hostedVehicleId: string
  agencyVehicleId: string
  partnerVehicleId: string
}

interface ManualSeedOrders {
  bankPendingOrderId: string
  bankRejectedOrderId: string
  paidOrderId: string
  confirmedOrderId: string
  readyOrderId: string
  inUseOrderId: string
  completedOrderId: string
  cancelledOrderId: string
  refundedOrderId: string
  hostingSelfUseOrderId: string
  paymentReviewApproveOrderId: string
  paymentReviewRejectOrderId: string
}

function requireRole(code: string) {
  const role = roleDefinitions.find((item) => item.code === code)
  if (!role) {
    throw new Error(`missing role definition: ${code}`)
  }

  return {
    id: role.id,
    code: role.code,
    name: role.name,
    type: role.type
  }
}

async function upsertAccount(
  prisma: PrismaClient,
  input: {
    phone: string
    nickname: string
    userType: string
    roles: Prisma.InputJsonValue
    balance?: number
    inviteCode?: string
    referredById?: string | null
    referredAt?: Date | null
    adminStoreId?: string | null
    memberTagName?: string | null
    memberPackageId?: string | null
    memberStartedAt?: Date | null
    memberEndsAt?: Date | null
    memberAutoRenew?: boolean
    status?: string
  }
) {
  const passwordHash = await bcrypt.hash(DEFAULT_PASSWORD, 10)

  return prisma.account.upsert({
    where: { phone: input.phone },
    update: {
      passwordHash,
      nickname: input.nickname,
      avatar: DEFAULT_AVATAR,
      userType: input.userType,
      roles: input.roles,
      inviteCode: input.inviteCode ?? null,
      referredById: input.referredById ?? null,
      referredAt: input.referredAt ?? null,
      adminStoreId: input.adminStoreId ?? null,
      balance: input.balance ?? 0,
      memberTagName: input.memberTagName ?? null,
      memberPackageId: input.memberPackageId ?? null,
      memberStartedAt: input.memberStartedAt ?? null,
      memberEndsAt: input.memberEndsAt ?? null,
      memberAutoRenew: input.memberAutoRenew ?? false,
      status: input.status ?? 'active'
    },
    create: {
      phone: input.phone,
      passwordHash,
      nickname: input.nickname,
      avatar: DEFAULT_AVATAR,
      userType: input.userType,
      roles: input.roles,
      inviteCode: input.inviteCode ?? null,
      referredById: input.referredById ?? null,
      referredAt: input.referredAt ?? null,
      adminStoreId: input.adminStoreId ?? null,
      balance: input.balance ?? 0,
      memberTagName: input.memberTagName ?? null,
      memberPackageId: input.memberPackageId ?? null,
      memberStartedAt: input.memberStartedAt ?? null,
      memberEndsAt: input.memberEndsAt ?? null,
      memberAutoRenew: input.memberAutoRenew ?? false,
      status: input.status ?? 'active'
    }
  })
}

async function resolveBaseContext(prisma: PrismaClient): Promise<ManualSeedBaseContext> {
  const accounts = await prisma.account.findMany({
    where: {
      phone: {
        in: Object.values(BASE_ACCOUNT_PHONES)
      }
    },
    select: {
      id: true,
      phone: true
    }
  })

  const idByPhone = new Map(accounts.map((account) => [account.phone, account.id]))

  const customerId = idByPhone.get(BASE_ACCOUNT_PHONES.customer)
  const communityAuthorId = idByPhone.get(BASE_ACCOUNT_PHONES.communityAuthor)
  const pcAdminId = idByPhone.get(BASE_ACCOUNT_PHONES.pcAdmin)
  const mobileAdminId = idByPhone.get(BASE_ACCOUNT_PHONES.mobileAdmin)

  if (!customerId || !communityAuthorId || !pcAdminId || !mobileAdminId) {
    throw new Error(
      'base seed accounts are missing. Run `npm --prefix backend run prisma:seed` or `npx prisma migrate reset --force` first.'
    )
  }

  return {
    customerId,
    communityAuthorId,
    pcAdminId,
    mobileAdminId
  }
}

async function seedManualAccounts(prisma: PrismaClient): Promise<ManualSeedAccounts> {
  const rentalUserA = await upsertAccount(prisma, {
    phone: '13800010001',
    nickname: `${TEST_MARK} Rental User A`,
    userType: 'customer',
    roles: json([requireRole('normal')]),
    balance: 1_844_000,
    inviteCode: 'TESTA001'
  })

  const rentalUserB = await upsertAccount(prisma, {
    phone: '13800010002',
    nickname: `${TEST_MARK} Rental User B`,
    userType: 'customer',
    roles: json([requireRole('normal')]),
    balance: 1_130_500,
    inviteCode: 'TESTB001',
    referredById: rentalUserA.id,
    referredAt: date('2026-05-10T09:00:00.000Z')
  })

  const communityUser = await upsertAccount(prisma, {
    phone: '13800010003',
    nickname: `${TEST_MARK} Community Creator`,
    userType: 'customer',
    roles: json([requireRole('normal')]),
    balance: 900_000,
    inviteCode: 'TESTC001',
    referredById: rentalUserA.id,
    referredAt: date('2026-05-10T10:00:00.000Z')
  })

  const investorUser = await upsertAccount(prisma, {
    phone: '13800010004',
    nickname: `${TEST_MARK} Crowdfunding Investor`,
    userType: 'customer',
    roles: json([requireRole('normal')]),
    balance: 2_600_000,
    inviteCode: 'TESTI001'
  })

  const mobileApplicant = await upsertAccount(prisma, {
    phone: '13800010005',
    nickname: `${TEST_MARK} Mobile Applicant`,
    userType: 'customer',
    roles: json([requireRole('normal')]),
    balance: 200_000
  })

  const storeApplicant = await upsertAccount(prisma, {
    phone: '13800010006',
    nickname: `${TEST_MARK} Store Applicant`,
    userType: 'customer',
    roles: json([requireRole('normal')]),
    balance: 200_000
  })

  const financeApplicant = await upsertAccount(prisma, {
    phone: '13800010007',
    nickname: `${TEST_MARK} Finance Applicant`,
    userType: 'customer',
    roles: json([requireRole('normal')]),
    balance: 200_000
  })

  const financeAdmin = await upsertAccount(prisma, {
    phone: '13900010001',
    nickname: `${TEST_MARK} Finance Admin`,
    userType: 'pc_admin',
    roles: json([requireRole('finance_admin')]),
    balance: 0
  })

  const contentAdmin = await upsertAccount(prisma, {
    phone: '13900010002',
    nickname: `${TEST_MARK} Content Admin`,
    userType: 'pc_admin',
    roles: json([requireRole('content_admin')]),
    balance: 0
  })

  const storeOperator = await upsertAccount(prisma, {
    phone: '13900010003',
    nickname: `${TEST_MARK} Store Operator`,
    userType: 'pc_admin',
    roles: json([requireRole('store_operator')]),
    adminStoreId: 'store_hz_001',
    balance: 0
  })

  return {
    rentalUserAId: rentalUserA.id,
    rentalUserBId: rentalUserB.id,
    communityUserId: communityUser.id,
    investorUserId: investorUser.id,
    mobileApplicantId: mobileApplicant.id,
    storeApplicantId: storeApplicant.id,
    financeApplicantId: financeApplicant.id,
    financeAdminId: financeAdmin.id,
    contentAdminId: contentAdmin.id,
    storeOperatorId: storeOperator.id
  }
}

async function seedSystemSettings(prisma: PrismaClient, updatedById: string) {
  const amapKey = (process.env.AMAP_WEBSERVICE_KEY ?? '').trim()

  const configs: Array<{
    category: string
    value: Prisma.InputJsonValue
  }> = [
    {
      category: 'map',
      value: json({
        provider: 'amap',
        geocodeEnabled: true,
        webServiceKey: amapKey || 'TEST-AMAP-WEBSERVICE-KEY',
        securityJsCode: '',
        regionHint: 'CN'
      })
    },
    {
      category: 'payment',
      value: json({
        enabled: true,
        channelMode: 'manual_review',
        merchantDisplayName: `${TEST_MARK} Daodao RV Payment Center`,
        servicePhone: '400-000-2026',
        bankAccountName: `${TEST_MARK} Daodao RV Operations Co.,Ltd.`,
        bankAccountNo: '622202600000000001',
        bankName: `${TEST_MARK} Hangzhou Operations Test Bank`,
        reviewNotice: `${TEST_MARK} Upload transfer proof within 30 minutes for finance review.`
      })
    },
    {
      category: 'store_fee',
      value: json({
        enabled: true,
        serviceFeeRules: [
          {
            code: 'delivery_service',
            name: `${TEST_MARK} Delivery Service Fee`,
            amount: 199,
            unit: 'order',
            enabled: true,
            description: `${TEST_MARK} Unified delivery fee for all stores.`
          },
          {
            code: 'night_service',
            name: `${TEST_MARK} Night Service Fee`,
            amount: 120,
            unit: 'order',
            enabled: true,
            description: `${TEST_MARK} Applied after 20:00.`
          }
        ],
        crossStoreReturnRules: {
          enabled: true,
          pricingMode: 'fixed_plus_distance',
          baseFee: 399,
          perKmFee: 2,
          freeDistanceKm: 30,
          description: `${TEST_MARK} Unified cross-store return pricing rule.`
        },
        description: `${TEST_MARK} National value-added fee configuration for all stores.`
      })
    },
    {
      category: 'wechat',
      value: json({
        enabled: true,
        appId: 'wx-test-daodao-miniapp',
        mchId: '1900001001',
        apiV3Key: 'TEST-WECHAT-APIV3-KEY',
        certSerialNo: 'TEST-WECHAT-CERT-20260517',
        notifyUrl: 'https://example.com/test/wechat/notify'
      })
    },
    {
      category: 'alipay',
      value: json({
        enabled: true,
        appId: '202605170001',
        signType: 'RSA2',
        merchantPrivateKey: 'TEST-ALIPAY-PRIVATE-KEY',
        alipayPublicKey: 'TEST-ALIPAY-PUBLIC-KEY',
        notifyUrl: 'https://example.com/test/alipay/notify'
      })
    },
    {
      category: 'contract',
      value: json({
        enabled: true,
        provider: `${TEST_MARK} eSign`,
        appId: 'contract-test-app',
        appSecret: 'TEST-CONTRACT-SECRET',
        callbackUrl: 'https://example.com/test/contract/callback',
        defaultTemplateId: 'contract-template-rental-standard',
        autoSign: false
      })
    },
    {
      category: 'notification',
      value: json({
        smsEnabled: true,
        smsProvider: `${TEST_MARK} SMS Gateway`,
        smsApiEndpoint: 'https://example.com/test/sms/send',
        smsSignName: `${TEST_MARK} 叨叨房车`,
        smsCallbackUrl: 'https://example.com/test/sms/callback',
        smsTemplateOrderCreated: 'sms-template-order-created',
        smsTemplatePickupReminder: 'sms-template-pickup-reminder',
        wechatSubscribeEnabled: true,
        wechatSubscribeAppId: 'wx-test-daodao-miniapp',
        wechatSubscribeTemplateOrderStatus: 'subscribe-template-order-status',
        wechatSubscribeTemplateRefundProgress: 'subscribe-template-refund-progress',
        customerServiceEnabled: true,
        customerServiceWebhookUrl: 'https://example.com/test/customer-service/webhook',
        customerServiceAccountId: 'test-customer-service-account'
      })
    },
    {
      category: 'telematics',
      value: json({
        enabled: true,
        provider: 'manual-verification-iot',
        apiBaseUrl: 'https://example.com/test/iot/api',
        apiAccessKey: 'manual-verification-access-key',
        apiAccessSecret: 'manual-verification-access-secret',
        eventCallbackUrl: 'https://example.com/test/iot/events',
        eventCallbackSecret: 'manual-verification-callback-secret',
        gpsTrackingEnabled: true,
        geoFenceEnabled: true,
        mileageSyncEnabled: true,
        batteryAlertEnabled: true,
        collisionAlertEnabled: true,
        towAlertEnabled: true,
        abnormalMovementAlertEnabled: true
      })
    }
  ]

  for (const config of configs) {
    await prisma.systemConfig.upsert({
      where: { category: config.category },
      update: {
        value: config.value,
        updatedById
      },
      create: {
        category: config.category,
        value: config.value,
        updatedById
      }
    })
  }
}

async function seedOperationalResources(
  prisma: PrismaClient,
  accounts: ManualSeedAccounts
): Promise<ManualSeedResources> {
  const ivecoModel = await prisma.vehicleModelCatalog.findUniqueOrThrow({
    where: { code: 'iveco-ousheng-c' }
  })
  const maxusModel = await prisma.vehicleModelCatalog.findUniqueOrThrow({
    where: { code: 'maxus-v90-living' }
  })

  const resources: ManualSeedResources = {
    agencyStoreId: 'test_store_agency_sh_001',
    partnerStoreId: 'test_store_partner_hz_001',
    hostedVehicleId: 'test_vehicle_hosted_001',
    agencyVehicleId: 'test_vehicle_agency_001',
    partnerVehicleId: 'test_vehicle_partner_001'
  }

  await prisma.store.upsert({
    where: { id: resources.agencyStoreId },
    update: {
      cityId: '310000',
      storeType: 'agency',
      name: `${TEST_MARK} Shanghai Agency Store`,
      address: `${TEST_MARK} 2888 Hongsong Rd, Minhang, Shanghai`,
      phone: '021-60000001',
      latitude: 31.1768,
      longitude: 121.3857,
      businessHours: '09:00-19:00',
      openingDate: '2024-03-01',
      description: `${TEST_MARK} Agency-managed delivery, dispatch and service support store.`,
      images: json([testUrl('stores/shanghai-agency-cover.jpg')]),
      facilities: json(['Customer lounge', 'Parking', 'Quick inspection lane']),
      services: json(['pickup', 'return', 'consulting']),
      serviceCapabilities: json([
        { code: 'pickup', name: 'Pickup Delivery', enabled: true },
        { code: 'return', name: 'Return Inspection', enabled: true },
        { code: 'consulting', name: 'Usage Consulting', enabled: true }
      ]),
      notificationReceivers: json([
        {
          name: `${TEST_MARK} Shanghai Agency Duty`,
          phone: '021-60000011',
          role: 'store_manager',
          channels: ['sms', 'in_app']
        }
      ]),
      defaultAssignees: json([
        {
          taskType: 'pickup',
          assigneeId: accounts.storeOperatorId,
          assigneeName: `${TEST_MARK} Store Operator`,
          assigneePhone: '13900010003'
        }
      ]),
      serviceArea: json({
        radiusKm: 30,
        description: `${TEST_MARK} Shanghai agency local delivery coverage.`
      }),
      vehicleCount: 1,
      rating: 4.6,
      reviewCount: 12,
      status: 'active'
    },
    create: {
      id: resources.agencyStoreId,
      cityId: '310000',
      storeType: 'agency',
      name: `${TEST_MARK} Shanghai Agency Store`,
      address: `${TEST_MARK} 2888 Hongsong Rd, Minhang, Shanghai`,
      phone: '021-60000001',
      latitude: 31.1768,
      longitude: 121.3857,
      businessHours: '09:00-19:00',
      openingDate: '2024-03-01',
      description: `${TEST_MARK} Agency-managed delivery, dispatch and service support store.`,
      images: json([testUrl('stores/shanghai-agency-cover.jpg')]),
      facilities: json(['Customer lounge', 'Parking', 'Quick inspection lane']),
      services: json(['pickup', 'return', 'consulting']),
      serviceCapabilities: json([
        { code: 'pickup', name: 'Pickup Delivery', enabled: true },
        { code: 'return', name: 'Return Inspection', enabled: true },
        { code: 'consulting', name: 'Usage Consulting', enabled: true }
      ]),
      notificationReceivers: json([
        {
          name: `${TEST_MARK} Shanghai Agency Duty`,
          phone: '021-60000011',
          role: 'store_manager',
          channels: ['sms', 'in_app']
        }
      ]),
      defaultAssignees: json([
        {
          taskType: 'pickup',
          assigneeId: accounts.storeOperatorId,
          assigneeName: `${TEST_MARK} Store Operator`,
          assigneePhone: '13900010003'
        }
      ]),
      serviceArea: json({
        radiusKm: 30,
        description: `${TEST_MARK} Shanghai agency local delivery coverage.`
      }),
      vehicleCount: 1,
      rating: 4.6,
      reviewCount: 12,
      status: 'active'
    }
  })

  await prisma.store.upsert({
    where: { id: resources.partnerStoreId },
    update: {
      cityId: '330100',
      storeType: 'partner',
      name: `${TEST_MARK} Hangzhou Partner Store`,
      address: `${TEST_MARK} 188 Linping Ave, Hangzhou`,
      phone: '0571-60000002',
      latitude: 30.4212,
      longitude: 120.2957,
      businessHours: '08:30-20:30',
      openingDate: '2024-04-15',
      description: `${TEST_MARK} Partner-managed on-site support store.`,
      images: json([testUrl('stores/hangzhou-partner-cover.jpg')]),
      facilities: json(['Charging point', 'Accessory shelf', 'Night lighting']),
      services: json(['pickup', 'return', 'maintenance']),
      serviceCapabilities: json([
        { code: 'pickup', name: 'Pickup Delivery', enabled: true },
        { code: 'return', name: 'Return Inspection', enabled: true },
        { code: 'maintenance', name: 'Maintenance Support', enabled: true }
      ]),
      notificationReceivers: json([
        {
          name: `${TEST_MARK} Hangzhou Partner Duty`,
          phone: '0571-60000012',
          role: 'store_manager',
          channels: ['sms', 'in_app']
        }
      ]),
      defaultAssignees: json([
        {
          taskType: 'return',
          assigneeId: accounts.storeOperatorId,
          assigneeName: `${TEST_MARK} Store Operator`,
          assigneePhone: '13900010003'
        }
      ]),
      serviceArea: json({
        radiusKm: 25,
        description: `${TEST_MARK} Hangzhou partner dispatch coverage.`
      }),
      vehicleCount: 1,
      rating: 4.5,
      reviewCount: 9,
      status: 'active'
    },
    create: {
      id: resources.partnerStoreId,
      cityId: '330100',
      storeType: 'partner',
      name: `${TEST_MARK} Hangzhou Partner Store`,
      address: `${TEST_MARK} 188 Linping Ave, Hangzhou`,
      phone: '0571-60000002',
      latitude: 30.4212,
      longitude: 120.2957,
      businessHours: '08:30-20:30',
      openingDate: '2024-04-15',
      description: `${TEST_MARK} Partner-managed on-site support store.`,
      images: json([testUrl('stores/hangzhou-partner-cover.jpg')]),
      facilities: json(['Charging point', 'Accessory shelf', 'Night lighting']),
      services: json(['pickup', 'return', 'maintenance']),
      serviceCapabilities: json([
        { code: 'pickup', name: 'Pickup Delivery', enabled: true },
        { code: 'return', name: 'Return Inspection', enabled: true },
        { code: 'maintenance', name: 'Maintenance Support', enabled: true }
      ]),
      notificationReceivers: json([
        {
          name: `${TEST_MARK} Hangzhou Partner Duty`,
          phone: '0571-60000012',
          role: 'store_manager',
          channels: ['sms', 'in_app']
        }
      ]),
      defaultAssignees: json([
        {
          taskType: 'return',
          assigneeId: accounts.storeOperatorId,
          assigneeName: `${TEST_MARK} Store Operator`,
          assigneePhone: '13900010003'
        }
      ]),
      serviceArea: json({
        radiusKm: 25,
        description: `${TEST_MARK} Hangzhou partner dispatch coverage.`
      }),
      vehicleCount: 1,
      rating: 4.5,
      reviewCount: 9,
      status: 'active'
    }
  })

  await prisma.vehicle.upsert({
    where: { id: resources.hostedVehicleId },
    update: {
      modelCatalogId: ivecoModel.id,
      storeId: 'store_hz_002',
      name: `${TEST_MARK} Hosted Euro C`,
      brand: 'Iveco',
      model: 'Euro C',
      type: 'motorhome_c',
      status: 'available',
      dailyPrice: 86_000,
      seats: 6,
      beds: 4,
      transmission: 'automatic',
      fuelType: 'diesel',
      description: `${TEST_MARK} Hosted vehicle for self-use, owner-car review and dispatch validation.`,
      image: testUrl('vehicles/hosted-euro-c-cover.jpg'),
      images: json([
        testUrl('vehicles/hosted-euro-c-cover.jpg'),
        testUrl('vehicles/hosted-euro-c-gallery-1.jpg')
      ]),
      features: json(['Independent bathroom', 'Solar panel', 'Air-conditioner']),
      tags: json([TEST_MARK, 'hosting']),
      licensePlate: 'TEST-HOST-001',
      vin: 'TESTHOSTVIN20260517001',
      sourceType: 'hosting',
      operationCertificateNo: 'TEST-HOST-CERT-001',
      insuranceStatus: 'valid',
      insuranceExpireAt: date('2026-12-31T00:00:00.000Z'),
      inspectionExpireAt: date('2027-05-31T00:00:00.000Z'),
      nextMaintenanceAt: date('2026-08-10T00:00:00.000Z'),
      assetOwner: `${TEST_MARK} Hosted Owner`,
      adminNotes: `${TEST_MARK} Manual verification hosted asset.`
    },
    create: {
      id: resources.hostedVehicleId,
      modelCatalogId: ivecoModel.id,
      storeId: 'store_hz_002',
      name: `${TEST_MARK} Hosted Euro C`,
      brand: 'Iveco',
      model: 'Euro C',
      type: 'motorhome_c',
      status: 'available',
      dailyPrice: 86_000,
      seats: 6,
      beds: 4,
      transmission: 'automatic',
      fuelType: 'diesel',
      description: `${TEST_MARK} Hosted vehicle for self-use, owner-car review and dispatch validation.`,
      image: testUrl('vehicles/hosted-euro-c-cover.jpg'),
      images: json([
        testUrl('vehicles/hosted-euro-c-cover.jpg'),
        testUrl('vehicles/hosted-euro-c-gallery-1.jpg')
      ]),
      features: json(['Independent bathroom', 'Solar panel', 'Air-conditioner']),
      tags: json([TEST_MARK, 'hosting']),
      licensePlate: 'TEST-HOST-001',
      vin: 'TESTHOSTVIN20260517001',
      sourceType: 'hosting',
      operationCertificateNo: 'TEST-HOST-CERT-001',
      insuranceStatus: 'valid',
      insuranceExpireAt: date('2026-12-31T00:00:00.000Z'),
      inspectionExpireAt: date('2027-05-31T00:00:00.000Z'),
      nextMaintenanceAt: date('2026-08-10T00:00:00.000Z'),
      assetOwner: `${TEST_MARK} Hosted Owner`,
      adminNotes: `${TEST_MARK} Manual verification hosted asset.`
    }
  })

  await prisma.vehicle.upsert({
    where: { id: resources.agencyVehicleId },
    update: {
      modelCatalogId: maxusModel.id,
      storeId: resources.agencyStoreId,
      name: `${TEST_MARK} Agency V90`,
      brand: 'Maxus',
      model: 'V90',
      type: '',
      status: 'available',
      dailyPrice: 78_000,
      seats: 6,
      beds: 4,
      transmission: 'automatic',
      fuelType: 'diesel',
      description: `${TEST_MARK} Agency vehicle for rental and transfer validation.`,
      image: testUrl('vehicles/agency-v90-cover.jpg'),
      images: json([
        testUrl('vehicles/agency-v90-cover.jpg'),
        testUrl('vehicles/agency-v90-gallery-1.jpg')
      ]),
      features: json(['360 camera', 'Large rear bed']),
      tags: json([TEST_MARK, 'agency']),
      licensePlate: 'TEST-AGCY-001',
      vin: 'TESTAGCYVIN20260517001',
      sourceType: 'agency',
      operationCertificateNo: 'TEST-AGCY-CERT-001',
      insuranceStatus: 'valid',
      insuranceExpireAt: date('2026-11-20T00:00:00.000Z'),
      inspectionExpireAt: date('2027-04-15T00:00:00.000Z'),
      nextMaintenanceAt: date('2026-07-18T00:00:00.000Z'),
      assetOwner: `${TEST_MARK} Shanghai Agency`,
      adminNotes: `${TEST_MARK} Manual verification agency asset with telematics binding sample.`,
      telematicsProvider: 'manual-verification-iot',
      telematicsDeviceId: 'TEST-IOT-DEVICE-001',
      telematicsBindingStatus: 'bound',
      telematicsActivatedAt: date('2026-05-30T09:00:00.000Z'),
      telematicsLastEventAt: date('2026-05-30T10:00:00.000Z')
    },
    create: {
      id: resources.agencyVehicleId,
      modelCatalogId: maxusModel.id,
      storeId: resources.agencyStoreId,
      name: `${TEST_MARK} Agency V90`,
      brand: 'Maxus',
      model: 'V90',
      type: '',
      status: 'available',
      dailyPrice: 78_000,
      seats: 6,
      beds: 4,
      transmission: 'automatic',
      fuelType: 'diesel',
      description: `${TEST_MARK} Agency vehicle for rental and transfer validation.`,
      image: testUrl('vehicles/agency-v90-cover.jpg'),
      images: json([
        testUrl('vehicles/agency-v90-cover.jpg'),
        testUrl('vehicles/agency-v90-gallery-1.jpg')
      ]),
      features: json(['360 camera', 'Large rear bed']),
      tags: json([TEST_MARK, 'agency']),
      licensePlate: 'TEST-AGCY-001',
      vin: 'TESTAGCYVIN20260517001',
      sourceType: 'agency',
      operationCertificateNo: 'TEST-AGCY-CERT-001',
      insuranceStatus: 'valid',
      insuranceExpireAt: date('2026-11-20T00:00:00.000Z'),
      inspectionExpireAt: date('2027-04-15T00:00:00.000Z'),
      nextMaintenanceAt: date('2026-07-18T00:00:00.000Z'),
      assetOwner: `${TEST_MARK} Shanghai Agency`,
      adminNotes: `${TEST_MARK} Manual verification agency asset with telematics binding sample.`,
      telematicsProvider: 'manual-verification-iot',
      telematicsDeviceId: 'TEST-IOT-DEVICE-001',
      telematicsBindingStatus: 'bound',
      telematicsActivatedAt: date('2026-05-30T09:00:00.000Z'),
      telematicsLastEventAt: date('2026-05-30T10:00:00.000Z')
    }
  })

  await prisma.vehicle.upsert({
    where: { id: resources.partnerVehicleId },
    update: {
      modelCatalogId: maxusModel.id,
      storeId: resources.partnerStoreId,
      name: `${TEST_MARK} Partner V90`,
      brand: 'Maxus',
      model: 'V90',
      type: '',
      status: 'maintenance',
      dailyPrice: 74_000,
      seats: 6,
      beds: 4,
      transmission: 'automatic',
      fuelType: 'diesel',
      description: `${TEST_MARK} Partner vehicle reserved for maintenance and return inspection validation.`,
      image: testUrl('vehicles/partner-v90-cover.jpg'),
      images: json([
        testUrl('vehicles/partner-v90-cover.jpg'),
        testUrl('vehicles/partner-v90-gallery-1.jpg')
      ]),
      features: json(['Partner package', 'Large awning']),
      tags: json([TEST_MARK, 'partner']),
      licensePlate: 'TEST-PTNR-001',
      vin: 'TESTPTNRVIN20260517001',
      sourceType: 'partner',
      operationCertificateNo: 'TEST-PTNR-CERT-001',
      insuranceStatus: 'valid',
      insuranceExpireAt: date('2026-10-30T00:00:00.000Z'),
      inspectionExpireAt: date('2027-03-20T00:00:00.000Z'),
      nextMaintenanceAt: date('2026-06-20T00:00:00.000Z'),
      assetOwner: `${TEST_MARK} Hangzhou Partner`,
      adminNotes: `${TEST_MARK} Manual verification partner asset.`
    },
    create: {
      id: resources.partnerVehicleId,
      modelCatalogId: maxusModel.id,
      storeId: resources.partnerStoreId,
      name: `${TEST_MARK} Partner V90`,
      brand: 'Maxus',
      model: 'V90',
      type: '',
      status: 'maintenance',
      dailyPrice: 74_000,
      seats: 6,
      beds: 4,
      transmission: 'automatic',
      fuelType: 'diesel',
      description: `${TEST_MARK} Partner vehicle reserved for maintenance and return inspection validation.`,
      image: testUrl('vehicles/partner-v90-cover.jpg'),
      images: json([
        testUrl('vehicles/partner-v90-cover.jpg'),
        testUrl('vehicles/partner-v90-gallery-1.jpg')
      ]),
      features: json(['Partner package', 'Large awning']),
      tags: json([TEST_MARK, 'partner']),
      licensePlate: 'TEST-PTNR-001',
      vin: 'TESTPTNRVIN20260517001',
      sourceType: 'partner',
      operationCertificateNo: 'TEST-PTNR-CERT-001',
      insuranceStatus: 'valid',
      insuranceExpireAt: date('2026-10-30T00:00:00.000Z'),
      inspectionExpireAt: date('2027-03-20T00:00:00.000Z'),
      nextMaintenanceAt: date('2026-06-20T00:00:00.000Z'),
      assetOwner: `${TEST_MARK} Hangzhou Partner`,
      adminNotes: `${TEST_MARK} Manual verification partner asset.`
    }
  })

  await prisma.vehicle.upsert({
    where: { id: 'test_vehicle_locked_001' },
    update: {
      modelCatalogId: maxusModel.id,
      storeId: 'store_sh_001',
      name: `${TEST_MARK} Locked V90`,
      brand: 'Maxus',
      model: 'V90',
      type: '',
      status: 'locked',
      dailyPrice: 72_000,
      seats: 6,
      beds: 4,
      transmission: 'automatic',
      fuelType: 'diesel',
      description: `${TEST_MARK} Locked vehicle for dispatch handoff and calendar blocking verification.`,
      image: testUrl('vehicles/locked-v90-cover.jpg'),
      images: json([
        testUrl('vehicles/locked-v90-cover.jpg'),
        testUrl('vehicles/locked-v90-gallery-1.jpg')
      ]),
      features: json(['Rear camera', 'Two-zone air conditioner']),
      tags: json([TEST_MARK, 'locked']),
      licensePlate: 'TEST-LOCK-001',
      vin: 'TESTLOCKVIN20260517001',
      sourceType: 'self_operated',
      operationCertificateNo: 'TEST-LOCK-CERT-001',
      insuranceStatus: 'valid',
      insuranceExpireAt: date('2026-10-31T00:00:00.000Z'),
      inspectionExpireAt: date('2027-03-01T00:00:00.000Z'),
      nextMaintenanceAt: date('2026-07-01T00:00:00.000Z'),
      assetOwner: `${TEST_MARK} Daodao RV Shanghai`,
      adminNotes: `${TEST_MARK} Manual verification locked asset.`
    },
    create: {
      id: 'test_vehicle_locked_001',
      modelCatalogId: maxusModel.id,
      storeId: 'store_sh_001',
      name: `${TEST_MARK} Locked V90`,
      brand: 'Maxus',
      model: 'V90',
      type: '',
      status: 'locked',
      dailyPrice: 72_000,
      seats: 6,
      beds: 4,
      transmission: 'automatic',
      fuelType: 'diesel',
      description: `${TEST_MARK} Locked vehicle for dispatch handoff and calendar blocking verification.`,
      image: testUrl('vehicles/locked-v90-cover.jpg'),
      images: json([
        testUrl('vehicles/locked-v90-cover.jpg'),
        testUrl('vehicles/locked-v90-gallery-1.jpg')
      ]),
      features: json(['Rear camera', 'Two-zone air conditioner']),
      tags: json([TEST_MARK, 'locked']),
      licensePlate: 'TEST-LOCK-001',
      vin: 'TESTLOCKVIN20260517001',
      sourceType: 'self_operated',
      operationCertificateNo: 'TEST-LOCK-CERT-001',
      insuranceStatus: 'valid',
      insuranceExpireAt: date('2026-10-31T00:00:00.000Z'),
      inspectionExpireAt: date('2027-03-01T00:00:00.000Z'),
      nextMaintenanceAt: date('2026-07-01T00:00:00.000Z'),
      assetOwner: `${TEST_MARK} Daodao RV Shanghai`,
      adminNotes: `${TEST_MARK} Manual verification locked asset.`
    }
  })

  await prisma.vehicle.upsert({
    where: { id: 'test_vehicle_cleaning_001' },
    update: {
      modelCatalogId: maxusModel.id,
      storeId: resources.partnerStoreId,
      name: `${TEST_MARK} Cleaning V90`,
      brand: 'Maxus',
      model: 'V90',
      type: '',
      status: 'cleaning',
      dailyPrice: 76_000,
      seats: 6,
      beds: 4,
      transmission: 'automatic',
      fuelType: 'diesel',
      description: `${TEST_MARK} Vehicle under cleaning for return and turn-around verification.`,
      image: testUrl('vehicles/cleaning-v90-cover.jpg'),
      images: json([
        testUrl('vehicles/cleaning-v90-cover.jpg'),
        testUrl('vehicles/cleaning-v90-gallery-1.jpg')
      ]),
      features: json(['Deep clean package', 'Fresh bedding']),
      tags: json([TEST_MARK, 'cleaning']),
      licensePlate: 'TEST-CLN-001',
      vin: 'TESTCLNVIN20260517001',
      sourceType: 'partner',
      operationCertificateNo: 'TEST-CLN-CERT-001',
      insuranceStatus: 'valid',
      insuranceExpireAt: date('2026-10-15T00:00:00.000Z'),
      inspectionExpireAt: date('2027-02-15T00:00:00.000Z'),
      nextMaintenanceAt: date('2026-07-10T00:00:00.000Z'),
      assetOwner: `${TEST_MARK} Hangzhou Partner`,
      adminNotes: `${TEST_MARK} Manual verification cleaning asset.`
    },
    create: {
      id: 'test_vehicle_cleaning_001',
      modelCatalogId: maxusModel.id,
      storeId: resources.partnerStoreId,
      name: `${TEST_MARK} Cleaning V90`,
      brand: 'Maxus',
      model: 'V90',
      type: '',
      status: 'cleaning',
      dailyPrice: 76_000,
      seats: 6,
      beds: 4,
      transmission: 'automatic',
      fuelType: 'diesel',
      description: `${TEST_MARK} Vehicle under cleaning for return and turn-around verification.`,
      image: testUrl('vehicles/cleaning-v90-cover.jpg'),
      images: json([
        testUrl('vehicles/cleaning-v90-cover.jpg'),
        testUrl('vehicles/cleaning-v90-gallery-1.jpg')
      ]),
      features: json(['Deep clean package', 'Fresh bedding']),
      tags: json([TEST_MARK, 'cleaning']),
      licensePlate: 'TEST-CLN-001',
      vin: 'TESTCLNVIN20260517001',
      sourceType: 'partner',
      operationCertificateNo: 'TEST-CLN-CERT-001',
      insuranceStatus: 'valid',
      insuranceExpireAt: date('2026-10-15T00:00:00.000Z'),
      inspectionExpireAt: date('2027-02-15T00:00:00.000Z'),
      nextMaintenanceAt: date('2026-07-10T00:00:00.000Z'),
      assetOwner: `${TEST_MARK} Hangzhou Partner`,
      adminNotes: `${TEST_MARK} Manual verification cleaning asset.`
    }
  })

  await prisma.vehicle.upsert({
    where: { id: 'test_vehicle_offline_001' },
    update: {
      modelCatalogId: maxusModel.id,
      storeId: 'store_hz_001',
      name: `${TEST_MARK} Offline V90`,
      brand: 'Maxus',
      model: 'V90',
      type: '',
      status: 'offline',
      dailyPrice: 75_000,
      seats: 6,
      beds: 4,
      transmission: 'automatic',
      fuelType: 'diesel',
      description: `${TEST_MARK} Vehicle temporarily offline for dispatch and maintenance verification.`,
      image: testUrl('vehicles/offline-v90-cover.jpg'),
      images: json([
        testUrl('vehicles/offline-v90-cover.jpg'),
        testUrl('vehicles/offline-v90-gallery-1.jpg')
      ]),
      features: json(['Temporary offline', 'Dispatch hold']),
      tags: json([TEST_MARK, 'offline']),
      licensePlate: 'TEST-OFF-001',
      vin: 'TESTOFFVIN20260517001',
      sourceType: 'agency',
      operationCertificateNo: 'TEST-OFF-CERT-001',
      insuranceStatus: 'valid',
      insuranceExpireAt: date('2026-09-30T00:00:00.000Z'),
      inspectionExpireAt: date('2027-01-31T00:00:00.000Z'),
      nextMaintenanceAt: date('2026-07-20T00:00:00.000Z'),
      assetOwner: `${TEST_MARK} Shanghai Agency`,
      adminNotes: `${TEST_MARK} Manual verification offline asset.`
    },
    create: {
      id: 'test_vehicle_offline_001',
      modelCatalogId: maxusModel.id,
      storeId: 'store_hz_001',
      name: `${TEST_MARK} Offline V90`,
      brand: 'Maxus',
      model: 'V90',
      type: '',
      status: 'offline',
      dailyPrice: 75_000,
      seats: 6,
      beds: 4,
      transmission: 'automatic',
      fuelType: 'diesel',
      description: `${TEST_MARK} Vehicle temporarily offline for dispatch and maintenance verification.`,
      image: testUrl('vehicles/offline-v90-cover.jpg'),
      images: json([
        testUrl('vehicles/offline-v90-cover.jpg'),
        testUrl('vehicles/offline-v90-gallery-1.jpg')
      ]),
      features: json(['Temporary offline', 'Dispatch hold']),
      tags: json([TEST_MARK, 'offline']),
      licensePlate: 'TEST-OFF-001',
      vin: 'TESTOFFVIN20260517001',
      sourceType: 'agency',
      operationCertificateNo: 'TEST-OFF-CERT-001',
      insuranceStatus: 'valid',
      insuranceExpireAt: date('2026-09-30T00:00:00.000Z'),
      inspectionExpireAt: date('2027-01-31T00:00:00.000Z'),
      nextMaintenanceAt: date('2026-07-20T00:00:00.000Z'),
      assetOwner: `${TEST_MARK} Shanghai Agency`,
      adminNotes: `${TEST_MARK} Manual verification offline asset.`
    }
  })

  await prisma.vehicle.upsert({
    where: { id: 'test_vehicle_retired_001' },
    update: {
      modelCatalogId: ivecoModel.id,
      storeId: 'store_sh_001',
      name: `${TEST_MARK} Retired Euro C`,
      brand: 'Iveco',
      model: 'Euro C',
      type: 'motorhome_c',
      status: 'retired',
      dailyPrice: 68_000,
      seats: 6,
      beds: 4,
      transmission: 'automatic',
      fuelType: 'diesel',
      description: `${TEST_MARK} Vehicle archived after formal retirement.`,
      image: testUrl('vehicles/retired-euro-c-cover.jpg'),
      images: json([
        testUrl('vehicles/retired-euro-c-cover.jpg'),
        testUrl('vehicles/retired-euro-c-gallery-1.jpg')
      ]),
      features: json(['Archive only', 'Retirement record retained']),
      tags: json([TEST_MARK, 'retired']),
      licensePlate: 'TEST-RET-001',
      vin: 'TESTRETVIN20260517001',
      sourceType: 'self_operated',
      operationCertificateNo: 'TEST-RET-CERT-001',
      insuranceStatus: 'expired',
      insuranceExpireAt: date('2025-12-31T00:00:00.000Z'),
      inspectionExpireAt: date('2025-12-31T00:00:00.000Z'),
      nextMaintenanceAt: date('2025-12-01T00:00:00.000Z'),
      assetOwner: `${TEST_MARK} Daodao RV Shanghai`,
      adminNotes: `${TEST_MARK} Manual verification retired asset.`
    },
    create: {
      id: 'test_vehicle_retired_001',
      modelCatalogId: ivecoModel.id,
      storeId: 'store_sh_001',
      name: `${TEST_MARK} Retired Euro C`,
      brand: 'Iveco',
      model: 'Euro C',
      type: 'motorhome_c',
      status: 'retired',
      dailyPrice: 68_000,
      seats: 6,
      beds: 4,
      transmission: 'automatic',
      fuelType: 'diesel',
      description: `${TEST_MARK} Vehicle archived after formal retirement.`,
      image: testUrl('vehicles/retired-euro-c-cover.jpg'),
      images: json([
        testUrl('vehicles/retired-euro-c-cover.jpg'),
        testUrl('vehicles/retired-euro-c-gallery-1.jpg')
      ]),
      features: json(['Archive only', 'Retirement record retained']),
      tags: json([TEST_MARK, 'retired']),
      licensePlate: 'TEST-RET-001',
      vin: 'TESTRETVIN20260517001',
      sourceType: 'self_operated',
      operationCertificateNo: 'TEST-RET-CERT-001',
      insuranceStatus: 'expired',
      insuranceExpireAt: date('2025-12-31T00:00:00.000Z'),
      inspectionExpireAt: date('2025-12-31T00:00:00.000Z'),
      nextMaintenanceAt: date('2025-12-01T00:00:00.000Z'),
      assetOwner: `${TEST_MARK} Daodao RV Shanghai`,
      adminNotes: `${TEST_MARK} Manual verification retired asset.`
    }
  })

  await prisma.vehicle.upsert({
    where: { id: 'test_vehicle_in_use_001' },
    update: {
      modelCatalogId: ivecoModel.id,
      storeId: 'store_hz_002',
      name: `${TEST_MARK} In-use Euro C`,
      brand: 'Iveco',
      model: 'Euro C',
      type: 'motorhome_c',
      status: 'in_use',
      dailyPrice: 88_000,
      seats: 6,
      beds: 4,
      transmission: 'automatic',
      fuelType: 'diesel',
      description: `${TEST_MARK} Vehicle currently on a live rental for in-use state verification.`,
      image: testUrl('vehicles/in-use-euro-c-cover.jpg'),
      images: json([
        testUrl('vehicles/in-use-euro-c-cover.jpg'),
        testUrl('vehicles/in-use-euro-c-gallery-1.jpg')
      ]),
      features: json(['Active rental', 'Current order visible']),
      tags: json([TEST_MARK, 'in_use']),
      licensePlate: 'TEST-USE-001',
      vin: 'TESTUSEVIN20260517001',
      sourceType: 'hosting',
      operationCertificateNo: 'TEST-USE-CERT-001',
      insuranceStatus: 'valid',
      insuranceExpireAt: date('2026-12-01T00:00:00.000Z'),
      inspectionExpireAt: date('2027-04-01T00:00:00.000Z'),
      nextMaintenanceAt: date('2026-08-01T00:00:00.000Z'),
      assetOwner: `${TEST_MARK} Hosted Owner`,
      adminNotes: `${TEST_MARK} Manual verification in-use asset.`
    },
    create: {
      id: 'test_vehicle_in_use_001',
      modelCatalogId: ivecoModel.id,
      storeId: 'store_hz_002',
      name: `${TEST_MARK} In-use Euro C`,
      brand: 'Iveco',
      model: 'Euro C',
      type: 'motorhome_c',
      status: 'in_use',
      dailyPrice: 88_000,
      seats: 6,
      beds: 4,
      transmission: 'automatic',
      fuelType: 'diesel',
      description: `${TEST_MARK} Vehicle currently on a live rental for in-use state verification.`,
      image: testUrl('vehicles/in-use-euro-c-cover.jpg'),
      images: json([
        testUrl('vehicles/in-use-euro-c-cover.jpg'),
        testUrl('vehicles/in-use-euro-c-gallery-1.jpg')
      ]),
      features: json(['Active rental', 'Current order visible']),
      tags: json([TEST_MARK, 'in_use']),
      licensePlate: 'TEST-USE-001',
      vin: 'TESTUSEVIN20260517001',
      sourceType: 'hosting',
      operationCertificateNo: 'TEST-USE-CERT-001',
      insuranceStatus: 'valid',
      insuranceExpireAt: date('2026-12-01T00:00:00.000Z'),
      inspectionExpireAt: date('2027-04-01T00:00:00.000Z'),
      nextMaintenanceAt: date('2026-08-01T00:00:00.000Z'),
      assetOwner: `${TEST_MARK} Hosted Owner`,
      adminNotes: `${TEST_MARK} Manual verification in-use asset.`
    }
  })

  await prisma.vehicleLock.upsert({
    where: { id: 'test_vehicle_lock_agency_001' },
    update: {
      vehicleId: resources.agencyVehicleId,
      accountId: accounts.rentalUserAId,
      orderNo: 'TEST-LOCK-AGENCY-001',
      startDate: date('2026-05-18T09:00:00.000Z'),
      endDate: date('2026-05-20T09:00:00.000Z'),
      expiresAt: date('2026-05-20T09:00:00.000Z'),
      lockType: 'manual_block',
      reason: `${TEST_MARK} agency vehicle manual reservation lock`
    },
    create: {
      id: 'test_vehicle_lock_agency_001',
      vehicleId: resources.agencyVehicleId,
      accountId: accounts.rentalUserAId,
      orderNo: 'TEST-LOCK-AGENCY-001',
      startDate: date('2026-05-18T09:00:00.000Z'),
      endDate: date('2026-05-20T09:00:00.000Z'),
      expiresAt: date('2026-05-20T09:00:00.000Z'),
      lockType: 'manual_block',
      reason: `${TEST_MARK} agency vehicle manual reservation lock`
    }
  })

  await prisma.vehicleOperationRecord.upsert({
    where: { id: 'test_vehicle_operation_hosting_maintenance' },
    update: {
      vehicleId: resources.hostedVehicleId,
      recordType: 'maintenance',
      title: `${TEST_MARK} hosted vehicle maintenance`,
      status: 'completed',
      occurredAt: date('2026-05-08T08:30:00.000Z'),
      costCents: 3_600,
      mileage: 18600,
      handlerName: 'Zhang Wei',
      description: `${TEST_MARK} annual inspection and living cabin maintenance`,
      attachments: json([testUrl('vehicles/maintenance-hosted-report.pdf')]),
      createdById: accounts.financeAdminId
    },
    create: {
      id: 'test_vehicle_operation_hosting_maintenance',
      vehicleId: resources.hostedVehicleId,
      recordType: 'maintenance',
      title: `${TEST_MARK} hosted vehicle maintenance`,
      status: 'completed',
      occurredAt: date('2026-05-08T08:30:00.000Z'),
      costCents: 3_600,
      mileage: 18600,
      handlerName: 'Zhang Wei',
      description: `${TEST_MARK} annual inspection and living cabin maintenance`,
      attachments: json([testUrl('vehicles/maintenance-hosted-report.pdf')]),
      createdById: accounts.financeAdminId
    }
  })

  await prisma.vehicleOperationRecord.upsert({
    where: { id: 'test_vehicle_operation_partner_cleaning' },
    update: {
      vehicleId: resources.partnerVehicleId,
      recordType: 'cleaning',
      title: `${TEST_MARK} partner vehicle deep cleaning`,
      status: 'scheduled',
      occurredAt: date('2026-05-12T14:00:00.000Z'),
      costCents: 1_200,
      mileage: 9200,
      handlerName: 'Li Na',
      description: `${TEST_MARK} prepare vehicle for seasonal demand`,
      attachments: json([testUrl('vehicles/cleaning-partner-checklist.jpg')]),
      createdById: accounts.storeOperatorId
    },
    create: {
      id: 'test_vehicle_operation_partner_cleaning',
      vehicleId: resources.partnerVehicleId,
      recordType: 'cleaning',
      title: `${TEST_MARK} partner vehicle deep cleaning`,
      status: 'scheduled',
      occurredAt: date('2026-05-12T14:00:00.000Z'),
      costCents: 1_200,
      mileage: 9200,
      handlerName: 'Li Na',
      description: `${TEST_MARK} prepare vehicle for seasonal demand`,
      attachments: json([testUrl('vehicles/cleaning-partner-checklist.jpg')]),
      createdById: accounts.storeOperatorId
    }
  })

  await prisma.vehicleTransferRecord.upsert({
    where: { id: 'test_vehicle_transfer_agency_001' },
    update: {
      vehicleId: resources.agencyVehicleId,
      fromStoreId: resources.agencyStoreId,
      toStoreId: 'store_hz_001',
      statusAfterTransfer: 'available',
      reason: `${TEST_MARK} pre-holiday cross-city demand support`,
      scheduledAt: date('2026-05-23T10:00:00.000Z'),
      transferredAt: date('2026-05-23T16:00:00.000Z'),
      createdById: accounts.financeAdminId
    },
    create: {
      id: 'test_vehicle_transfer_agency_001',
      vehicleId: resources.agencyVehicleId,
      fromStoreId: resources.agencyStoreId,
      toStoreId: 'store_hz_001',
      statusAfterTransfer: 'available',
      reason: `${TEST_MARK} pre-holiday cross-city demand support`,
      scheduledAt: date('2026-05-23T10:00:00.000Z'),
      transferredAt: date('2026-05-23T16:00:00.000Z'),
      createdById: accounts.financeAdminId
    }
  })

  await prisma.vehicleLock.upsert({
    where: { id: 'test_vehicle_lock_locked_001' },
    update: {
      vehicleId: 'test_vehicle_locked_001',
      accountId: accounts.rentalUserAId,
      orderNo: 'TEST-LOCK-001',
      startDate: date('2026-05-21T09:00:00.000Z'),
      endDate: date('2026-05-23T09:00:00.000Z'),
      expiresAt: date('2026-05-23T09:00:00.000Z'),
      lockType: 'manual_unavailable',
      reason: `${TEST_MARK} locked vehicle calendar hold for dispatch handoff`,
      createdById: accounts.storeOperatorId
    },
    create: {
      id: 'test_vehicle_lock_locked_001',
      vehicleId: 'test_vehicle_locked_001',
      accountId: accounts.rentalUserAId,
      orderNo: 'TEST-LOCK-001',
      startDate: date('2026-05-21T09:00:00.000Z'),
      endDate: date('2026-05-23T09:00:00.000Z'),
      expiresAt: date('2026-05-23T09:00:00.000Z'),
      lockType: 'manual_unavailable',
      reason: `${TEST_MARK} locked vehicle calendar hold for dispatch handoff`,
      createdById: accounts.storeOperatorId
    }
  })

  await prisma.vehicleOperationRecord.upsert({
    where: { id: 'test_vehicle_operation_cleaning_001' },
    update: {
      vehicleId: 'test_vehicle_cleaning_001',
      recordType: 'cleaning',
      title: `${TEST_MARK} cleaning verification record`,
      status: 'completed',
      occurredAt: date('2026-05-21T12:00:00.000Z'),
      costCents: 1_500,
      mileage: 10_120,
      handlerName: 'Wang Hao',
      description: `${TEST_MARK} cleaning checklist and bedding replacement completed`,
      attachments: json([testUrl('vehicles/cleaning-v90-report.pdf')]),
      createdById: accounts.storeOperatorId
    },
    create: {
      id: 'test_vehicle_operation_cleaning_001',
      vehicleId: 'test_vehicle_cleaning_001',
      recordType: 'cleaning',
      title: `${TEST_MARK} cleaning verification record`,
      status: 'completed',
      occurredAt: date('2026-05-21T12:00:00.000Z'),
      costCents: 1_500,
      mileage: 10_120,
      handlerName: 'Wang Hao',
      description: `${TEST_MARK} cleaning checklist and bedding replacement completed`,
      attachments: json([testUrl('vehicles/cleaning-v90-report.pdf')]),
      createdById: accounts.storeOperatorId
    }
  })

  await prisma.vehicleOperationRecord.upsert({
    where: { id: 'test_vehicle_operation_retired_001' },
    update: {
      vehicleId: 'test_vehicle_retired_001',
      recordType: 'retire',
      title: `${TEST_MARK} retirement archive record`,
      status: 'completed',
      occurredAt: date('2026-05-20T15:00:00.000Z'),
      costCents: 0,
      mileage: 88_800,
      handlerName: 'Zhou Ming',
      description: `${TEST_MARK} retirement review and archive closed`,
      attachments: json([testUrl('vehicles/retired-euro-c-archive.pdf')]),
      createdById: accounts.financeAdminId
    },
    create: {
      id: 'test_vehicle_operation_retired_001',
      vehicleId: 'test_vehicle_retired_001',
      recordType: 'retire',
      title: `${TEST_MARK} retirement archive record`,
      status: 'completed',
      occurredAt: date('2026-05-20T15:00:00.000Z'),
      costCents: 0,
      mileage: 88_800,
      handlerName: 'Zhou Ming',
      description: `${TEST_MARK} retirement review and archive closed`,
      attachments: json([testUrl('vehicles/retired-euro-c-archive.pdf')]),
      createdById: accounts.financeAdminId
    }
  })

  const storesToSync = ['store_hz_001', 'store_hz_002', 'store_sh_001', resources.agencyStoreId, resources.partnerStoreId]
  for (const storeId of storesToSync) {
    const count = await prisma.vehicle.count({ where: { storeId } })
    await prisma.store.update({
      where: { id: storeId },
      data: { vehicleCount: count }
    })
  }

  return resources
}

async function seedMembershipOperationalData(prisma: PrismaClient, accounts: ManualSeedAccounts) {
  const memberPackage = await prisma.membershipPackage.findFirst({
    where: { active: true },
    orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }]
  })

  if (!memberPackage) {
    return
  }

  const packageBenefit = await prisma.membershipPackageBenefit.findFirst({
    where: { packageId: memberPackage.id },
    include: {
      benefit: true
    },
    orderBy: { sort: 'asc' }
  })

  const orderIds = ['test_membership_order_purchase', 'test_membership_order_renewal']
  const refundIds = ['test_membership_refund_pending']
  const growthLedgerIds = [
    'test_membership_growth_signup',
    'test_membership_growth_order',
    'test_membership_growth_manual'
  ]
  const entitlementIds = ['test_membership_entitlement_active']
  const entitlementEventIds = ['test_membership_entitlement_issue', 'test_membership_entitlement_use']

  await prisma.membershipEntitlementEvent.deleteMany({ where: { id: { in: entitlementEventIds } } })
  await prisma.membershipEntitlement.deleteMany({ where: { id: { in: entitlementIds } } })
  await prisma.membershipRefund.deleteMany({ where: { id: { in: refundIds } } })
  await prisma.membershipGrowthLedger.deleteMany({ where: { id: { in: growthLedgerIds } } })
  await prisma.membershipOrder.deleteMany({ where: { id: { in: orderIds } } })

  await prisma.membershipOrder.create({
    data: {
      id: 'test_membership_order_purchase',
      orderNo: 'TEST-MEMBER-ORDER-001',
      accountId: accounts.rentalUserAId,
      packageId: memberPackage.id,
      orderType: 'purchase',
      paymentMethod: 'wechat',
      amount: memberPackage.price,
      autoRenew: true,
      status: 'paid',
      statusText: `${TEST_MARK} paid`,
      paidAt: date('2026-05-10T08:30:00.000Z'),
      activatedAt: date('2026-05-10T08:35:00.000Z'),
      source: 'miniprogram'
    }
  })

  await prisma.membershipOrder.create({
    data: {
      id: 'test_membership_order_renewal',
      orderNo: 'TEST-MEMBER-ORDER-002',
      accountId: accounts.rentalUserAId,
      packageId: memberPackage.id,
      orderType: 'renewal',
      paymentMethod: 'balance',
      amount: memberPackage.price,
      autoRenew: false,
      status: 'paid',
      statusText: `${TEST_MARK} renewed`,
      paidAt: date('2026-05-15T09:20:00.000Z'),
      activatedAt: date('2026-05-15T09:25:00.000Z'),
      source: 'pc_admin'
    }
  })

  await prisma.membershipRefund.create({
    data: {
      id: 'test_membership_refund_pending',
      refundNo: 'TEST-MEMBER-REFUND-001',
      orderId: 'test_membership_order_renewal',
      orderNo: 'TEST-MEMBER-ORDER-002',
      accountId: accounts.rentalUserAId,
      amount: memberPackage.price,
      reason: `${TEST_MARK} renewal refund review sample`,
      status: 'pending',
      statusText: `${TEST_MARK} pending`
    }
  })

  await prisma.membershipGrowthLedger.createMany({
    data: [
      {
        id: 'test_membership_growth_signup',
        accountId: accounts.rentalUserAId,
        eventType: 'signup',
        sourceType: 'manual_seed',
        sourceId: 'TEST-GROWTH-SIGNUP-001',
        points: 100,
        balanceAfter: 100,
        reason: `${TEST_MARK} signup points`
      },
      {
        id: 'test_membership_growth_order',
        accountId: accounts.rentalUserAId,
        eventType: 'order_paid',
        sourceType: 'membership_order',
        sourceId: 'test_membership_order_purchase',
        points: 300,
        balanceAfter: 400,
        reason: `${TEST_MARK} package purchase points`
      },
      {
        id: 'test_membership_growth_manual',
        accountId: accounts.rentalUserAId,
        eventType: 'manual_adjust',
        sourceType: 'admin_adjustment',
        sourceId: 'TEST-GROWTH-MANUAL-001',
        points: 200,
        balanceAfter: 600,
        reason: `${TEST_MARK} campaign bonus`
      }
    ]
  })

  if (packageBenefit) {
    await prisma.membershipEntitlement.create({
      data: {
        id: 'test_membership_entitlement_active',
        accountId: accounts.rentalUserAId,
        benefitId: packageBenefit.benefitId,
        packageId: memberPackage.id,
        sourceType: 'membership_order',
        sourceId: 'test_membership_order_purchase',
        reason: `${TEST_MARK} entitlement issue`,
        status: 'active',
        totalQuantity: packageBenefit.benefit.grantQuantity,
        remainingQuantity: Math.max(packageBenefit.benefit.grantQuantity - 1, 0),
        usedQuantity: Math.min(1, packageBenefit.benefit.grantQuantity),
        validFrom: date('2026-05-10T00:00:00.000Z'),
        expiresAt: date('2027-05-09T23:59:59.000Z'),
        issuedAt: date('2026-05-10T08:35:00.000Z')
      }
    })

    await prisma.membershipEntitlementEvent.createMany({
      data: [
        {
          id: 'test_membership_entitlement_issue',
          entitlementId: 'test_membership_entitlement_active',
          action: 'issued',
          quantity: packageBenefit.benefit.grantQuantity,
          beforeRemaining: 0,
          afterRemaining: packageBenefit.benefit.grantQuantity,
          reason: `${TEST_MARK} entitlement issue sample`
        },
        {
          id: 'test_membership_entitlement_use',
          entitlementId: 'test_membership_entitlement_active',
          action: 'used',
          quantity: 1,
          beforeRemaining: packageBenefit.benefit.grantQuantity,
          afterRemaining: Math.max(packageBenefit.benefit.grantQuantity - 1, 0),
          reason: `${TEST_MARK} entitlement consume sample`
        }
      ]
    })
  }

  await prisma.account.update({
    where: { id: accounts.rentalUserAId },
    data: {
      memberTagName: `${TEST_MARK} ${memberPackage.name}`,
      memberPackageId: memberPackage.id,
      memberStartedAt: date('2026-05-10T08:35:00.000Z'),
      memberEndsAt: date('2027-05-09T23:59:59.000Z'),
      memberAutoRenew: true
    }
  })
}

async function seedOrdersFinanceAndFulfillmentOperationalData(
  prisma: PrismaClient,
  base: ManualSeedBaseContext,
  accounts: ManualSeedAccounts,
  resources: ManualSeedResources
): Promise<ManualSeedOrders> {
  const orders: ManualSeedOrders = {
    bankPendingOrderId: 'test_order_bank_pending',
    bankRejectedOrderId: 'test_order_bank_rejected',
    paidOrderId: 'test_order_paid',
    confirmedOrderId: 'test_order_confirmed',
    readyOrderId: 'test_order_ready',
    inUseOrderId: 'test_order_in_use',
    completedOrderId: 'test_order_completed',
    cancelledOrderId: 'test_order_cancelled',
    refundedOrderId: 'test_order_refunded',
    hostingSelfUseOrderId: 'test_order_hosting_self_use',
    paymentReviewApproveOrderId: 'test_order_payment_review_approve',
    paymentReviewRejectOrderId: 'test_order_payment_review_reject'
  }

  const orderRecords = [
    {
      id: orders.bankPendingOrderId,
      orderNo: 'TEST-ORDER-001',
      accountId: accounts.rentalUserAId,
      vehicleId: resources.partnerVehicleId,
      pickupStoreId: resources.partnerStoreId,
      returnStoreId: resources.partnerStoreId,
      pickupTime: date('2026-06-01T09:00:00.000Z'),
      returnTime: date('2026-06-04T09:00:00.000Z'),
      status: 'pending',
      totalAmount: 222_000,
      actualAmount: 222_000,
      insuranceType: 'basic',
      insurancePlanName: '测试租赁基础险',
      additionalServices: json([
        {
          id: 'gps_navigation',
          name: 'GPS导航',
          quantity: 1,
          perDay: true,
          price: 20,
          totalPrice: 60
        }
      ]),
      serviceFee: 6_000,
      remarks: `${TEST_MARK} unpaid order without transfer proof`,
      contactName: `${TEST_MARK} Pending Customer`,
      contactPhone: '13800010001',
      contactIdCard: 'TESTID000000000001',
      contactDriverLicense: 'TESTDRV000000000001'
    },
    {
      id: orders.bankRejectedOrderId,
      orderNo: 'TEST-ORDER-002',
      accountId: accounts.rentalUserBId,
      vehicleId: resources.agencyVehicleId,
      pickupStoreId: resources.agencyStoreId,
      returnStoreId: resources.agencyStoreId,
      pickupTime: date('2026-06-05T10:00:00.000Z'),
      returnTime: date('2026-06-07T10:00:00.000Z'),
      status: 'pending',
      totalAmount: 156_000,
      actualAmount: 156_000,
      insuranceType: 'basic',
      remarks: `${TEST_MARK} bank transfer rejected and returned to pending`,
      contactName: `${TEST_MARK} Rejected Customer`,
      contactPhone: '13800010002',
      contactIdCard: 'TESTID000000000002',
      contactDriverLicense: 'TESTDRV000000000002'
    },
    {
      id: orders.paidOrderId,
      orderNo: 'TEST-ORDER-003',
      accountId: accounts.communityUserId,
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: date('2026-06-08T09:00:00.000Z'),
      returnTime: date('2026-06-10T09:00:00.000Z'),
      status: 'paid',
      totalAmount: 136_000,
      actualAmount: 128_000,
      insuranceType: 'premium',
      remarks: `${TEST_MARK} paid order waiting for confirmation`,
      contactName: `${TEST_MARK} Paid Customer`,
      contactPhone: '13800010003',
      contactIdCard: 'TESTID000000000003',
      contactDriverLicense: 'TESTDRV000000000003'
    },
    {
      id: orders.confirmedOrderId,
      orderNo: 'TEST-ORDER-004',
      accountId: accounts.rentalUserAId,
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_002',
      pickupTime: date('2026-06-11T09:00:00.000Z'),
      returnTime: date('2026-06-13T09:00:00.000Z'),
      status: 'confirmed',
      totalAmount: 118_000,
      actualAmount: 92_000,
      insuranceType: 'basic',
      remarks: `${TEST_MARK} wallet paid and confirmed`,
      contactName: `${TEST_MARK} Confirmed Customer`,
      contactPhone: '13800010001',
      contactIdCard: 'TESTID000000000004',
      contactDriverLicense: 'TESTDRV000000000004'
    },
    {
      id: orders.readyOrderId,
      orderNo: 'TEST-ORDER-005',
      accountId: accounts.rentalUserBId,
      vehicleId: 'vehicle_002',
      pickupStoreId: 'store_sh_001',
      returnStoreId: 'store_hz_001',
      pickupTime: date('2026-06-14T08:00:00.000Z'),
      returnTime: date('2026-06-17T08:00:00.000Z'),
      status: 'ready',
      totalAmount: 208_000,
      actualAmount: 188_000,
      insuranceType: 'premium',
      remarks: `${TEST_MARK} approved proof and ready for pickup`,
      contactName: `${TEST_MARK} Ready Customer`,
      contactPhone: '13800010002',
      contactIdCard: 'TESTID000000000005',
      contactDriverLicense: 'TESTDRV000000000005'
    },
    {
      id: orders.inUseOrderId,
      orderNo: 'TEST-ORDER-006',
      accountId: accounts.rentalUserAId,
      vehicleId: resources.hostedVehicleId,
      pickupStoreId: 'store_hz_002',
      returnStoreId: resources.partnerStoreId,
      pickupTime: date('2026-05-18T09:00:00.000Z'),
      returnTime: date('2026-05-21T09:00:00.000Z'),
      status: 'in_use',
      totalAmount: 268_000,
      actualAmount: 246_000,
      insuranceType: 'premium',
      remarks: `${TEST_MARK} active trip with follow-up task`,
      contactName: `${TEST_MARK} In Use Customer`,
      contactPhone: '13800010001',
      contactIdCard: 'TESTID000000000006',
      contactDriverLicense: 'TESTDRV000000000006'
    },
    {
      id: orders.completedOrderId,
      orderNo: 'TEST-ORDER-007',
      accountId: accounts.rentalUserBId,
      vehicleId: 'vehicle_002',
      pickupStoreId: 'store_sh_001',
      returnStoreId: 'store_sh_001',
      pickupTime: date('2026-05-09T09:00:00.000Z'),
      returnTime: date('2026-05-12T09:00:00.000Z'),
      status: 'completed',
      totalAmount: 138_000,
      actualAmount: 110_000,
      insuranceType: 'basic',
      remarks: `${TEST_MARK} completed rental order`,
      contactName: `${TEST_MARK} Completed Customer`,
      contactPhone: '13800010002',
      contactIdCard: 'TESTID000000000007',
      contactDriverLicense: 'TESTDRV000000000007'
    },
    {
      id: orders.cancelledOrderId,
      orderNo: 'TEST-ORDER-008',
      accountId: accounts.communityUserId,
      vehicleId: resources.partnerVehicleId,
      pickupStoreId: resources.partnerStoreId,
      returnStoreId: resources.partnerStoreId,
      pickupTime: date('2026-06-20T09:00:00.000Z'),
      returnTime: date('2026-06-22T09:00:00.000Z'),
      status: 'cancelled',
      totalAmount: 148_000,
      actualAmount: 148_000,
      insuranceType: 'basic',
      remarks: `${TEST_MARK} user cancelled before payment`,
      contactName: `${TEST_MARK} Cancelled Customer`,
      contactPhone: '13800010003',
      contactIdCard: 'TESTID000000000008',
      contactDriverLicense: 'TESTDRV000000000008'
    },
    {
      id: orders.refundedOrderId,
      orderNo: 'TEST-ORDER-009',
      accountId: accounts.rentalUserAId,
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: date('2026-05-03T09:00:00.000Z'),
      returnTime: date('2026-05-05T09:00:00.000Z'),
      status: 'refunded',
      totalAmount: 108_000,
      actualAmount: 96_000,
      insuranceType: 'basic',
      remarks: `${TEST_MARK} approved payment refund`,
      contactName: `${TEST_MARK} Refunded Customer`,
      contactPhone: '13800010001',
      contactIdCard: 'TESTID000000000009',
      contactDriverLicense: 'TESTDRV000000000009'
    },
    {
      id: orders.hostingSelfUseOrderId,
      orderNo: 'TEST-ORDER-010',
      accountId: accounts.investorUserId,
      vehicleId: resources.hostedVehicleId,
      pickupStoreId: 'store_hz_002',
      returnStoreId: 'store_hz_002',
      pickupTime: date('2026-06-24T09:00:00.000Z'),
      returnTime: date('2026-06-26T09:00:00.000Z'),
      status: 'confirmed',
      totalAmount: 18_000,
      actualAmount: 18_000,
      insuranceType: 'basic',
      remarks: `${TEST_MARK} hosted owner self-use order linked to TEST-HSU-002`,
      contactName: `${TEST_MARK} Self-use Owner`,
      contactPhone: '13800010004',
      contactIdCard: 'TESTID000000000010',
      contactDriverLicense: 'TESTDRV000000000010'
    },
    {
      id: orders.paymentReviewApproveOrderId,
      orderNo: 'TEST-ORDER-011',
      accountId: accounts.rentalUserAId,
      vehicleId: resources.agencyVehicleId,
      pickupStoreId: resources.agencyStoreId,
      returnStoreId: resources.agencyStoreId,
      pickupTime: date('2026-06-28T09:00:00.000Z'),
      returnTime: date('2026-06-30T09:00:00.000Z'),
      status: 'paid',
      totalAmount: 176_000,
      actualAmount: 176_000,
      insuranceType: 'basic',
      remarks: `${TEST_MARK} bank transfer waiting for approve action in payment review`,
      contactName: `${TEST_MARK} Review Approve Customer`,
      contactPhone: '13800010001',
      contactIdCard: 'TESTID000000000011',
      contactDriverLicense: 'TESTDRV000000000011'
    },
    {
      id: orders.paymentReviewRejectOrderId,
      orderNo: 'TEST-ORDER-012',
      accountId: accounts.rentalUserBId,
      vehicleId: resources.partnerVehicleId,
      pickupStoreId: resources.partnerStoreId,
      returnStoreId: resources.partnerStoreId,
      pickupTime: date('2026-07-01T09:00:00.000Z'),
      returnTime: date('2026-07-04T09:00:00.000Z'),
      status: 'paid',
      totalAmount: 198_000,
      actualAmount: 198_000,
      insuranceType: 'premium',
      remarks: `${TEST_MARK} bank transfer waiting for reject action in payment review`,
      contactName: `${TEST_MARK} Review Reject Customer`,
      contactPhone: '13800010002',
      contactIdCard: 'TESTID000000000012',
      contactDriverLicense: 'TESTDRV000000000012'
    }
  ] as const

  for (const record of orderRecords) {
    await prisma.order.upsert({
      where: { id: record.id },
      update: record,
      create: record
    })
  }

  const statusLogs = [
    { id: 'test_order_log_001', orderId: orders.bankPendingOrderId, status: 'pending', message: `${TEST_MARK} order created` },
    { id: 'test_order_log_002', orderId: orders.bankRejectedOrderId, status: 'pending', message: `${TEST_MARK} transfer proof rejected and order returned to pending` },
    { id: 'test_order_log_003', orderId: orders.paidOrderId, status: 'paid', message: `${TEST_MARK} payment succeeded` },
    { id: 'test_order_log_004', orderId: orders.confirmedOrderId, status: 'confirmed', message: `${TEST_MARK} confirmed by customer service` },
    { id: 'test_order_log_005', orderId: orders.readyOrderId, status: 'ready', message: `${TEST_MARK} ready for pickup` },
    { id: 'test_order_log_006', orderId: orders.inUseOrderId, status: 'in_use', message: `${TEST_MARK} pickup completed and trip started` },
    { id: 'test_order_log_007', orderId: orders.completedOrderId, status: 'completed', message: `${TEST_MARK} return completed` },
    { id: 'test_order_log_008', orderId: orders.cancelledOrderId, status: 'cancelled', message: `${TEST_MARK} cancelled before payment` },
    { id: 'test_order_log_009', orderId: orders.refundedOrderId, status: 'refunded', message: `${TEST_MARK} refund completed` },
    { id: 'test_order_log_010', orderId: orders.hostingSelfUseOrderId, status: 'confirmed', message: `${TEST_MARK} hosted self-use review approved from TEST-HSU-002` },
    { id: 'test_order_log_011', orderId: orders.paymentReviewApproveOrderId, status: 'paid', message: `${TEST_MARK} transfer proof submitted and waiting for finance approval` },
    { id: 'test_order_log_012', orderId: orders.paymentReviewRejectOrderId, status: 'paid', message: `${TEST_MARK} transfer proof submitted and waiting for finance rejection sample` }
  ] as const

  for (const log of statusLogs) {
    await prisma.orderStatusLog.upsert({
      where: { id: log.id },
      update: log,
      create: log
    })
  }

  const payments = [
    {
      id: 'test_payment_001',
      paymentNo: 'TEST-PAY-001',
      orderId: orders.bankPendingOrderId,
      orderNo: 'TEST-ORDER-001',
      paymentMethod: 'wechat',
      amount: 222_000,
      status: 'pending',
      paymentParams: json({ scene: 'pending_wechat_checkout' }),
      paidAt: null
    },
    {
      id: 'test_payment_002',
      paymentNo: 'TEST-PAY-002',
      orderId: orders.bankRejectedOrderId,
      orderNo: 'TEST-ORDER-002',
      paymentMethod: 'bank_transfer',
      amount: 156_000,
      status: 'failed',
      paymentParams: json({ bankName: `${TEST_MARK} Manual Review Bank` }),
      paidAt: null
    },
    {
      id: 'test_payment_003',
      paymentNo: 'TEST-PAY-003',
      orderId: orders.paidOrderId,
      orderNo: 'TEST-ORDER-003',
      paymentMethod: 'wechat',
      amount: 128_000,
      status: 'success',
      paymentParams: json({ channelTradeNo: 'WXTEST0003' }),
      paidAt: date('2026-05-29T08:30:00.000Z')
    },
    {
      id: 'test_payment_004',
      paymentNo: 'TEST-PAY-004',
      orderId: orders.confirmedOrderId,
      orderNo: 'TEST-ORDER-004',
      paymentMethod: 'wallet',
      amount: 92_000,
      status: 'success',
      paymentParams: json({ source: 'wallet' }),
      paidAt: date('2026-05-28T09:15:00.000Z')
    },
    {
      id: 'test_payment_005',
      paymentNo: 'TEST-PAY-005',
      orderId: orders.readyOrderId,
      orderNo: 'TEST-ORDER-005',
      paymentMethod: 'bank_transfer',
      amount: 188_000,
      status: 'success',
      paymentParams: json({ bankName: `${TEST_MARK} Manual Review Bank` }),
      paidAt: date('2026-05-27T11:00:00.000Z')
    },
    {
      id: 'test_payment_006',
      paymentNo: 'TEST-PAY-006',
      orderId: orders.inUseOrderId,
      orderNo: 'TEST-ORDER-006',
      paymentMethod: 'alipay',
      amount: 246_000,
      status: 'success',
      paymentParams: json({ channelTradeNo: 'ALITEST0006' }),
      paidAt: date('2026-05-18T08:00:00.000Z')
    },
    {
      id: 'test_payment_007',
      paymentNo: 'TEST-PAY-007',
      orderId: orders.completedOrderId,
      orderNo: 'TEST-ORDER-007',
      paymentMethod: 'wallet',
      amount: 110_000,
      status: 'success',
      paymentParams: json({ source: 'wallet' }),
      paidAt: date('2026-05-08T10:00:00.000Z')
    },
    {
      id: 'test_payment_009',
      paymentNo: 'TEST-PAY-009',
      orderId: orders.refundedOrderId,
      orderNo: 'TEST-ORDER-009',
      paymentMethod: 'wechat',
      amount: 96_000,
      status: 'success',
      paymentParams: json({ channelTradeNo: 'WXTEST0009' }),
      paidAt: date('2026-05-02T09:00:00.000Z')
    },
    {
      id: 'test_payment_010',
      paymentNo: 'TEST-PAY-010',
      orderId: orders.hostingSelfUseOrderId,
      orderNo: 'TEST-ORDER-010',
      paymentMethod: 'wallet',
      amount: 18_000,
      status: 'success',
      paymentParams: json({ source: 'wallet' }),
      paidAt: date('2026-05-26T09:00:00.000Z')
    },
    {
      id: 'test_payment_011',
      paymentNo: 'TEST-PAY-011',
      orderId: orders.paymentReviewApproveOrderId,
      orderNo: 'TEST-ORDER-011',
      paymentMethod: 'bank_transfer',
      amount: 176_000,
      status: 'pending',
      paymentParams: json({ bankName: `${TEST_MARK} Manual Review Bank` }),
      paidAt: null
    },
    {
      id: 'test_payment_012',
      paymentNo: 'TEST-PAY-012',
      orderId: orders.paymentReviewRejectOrderId,
      orderNo: 'TEST-ORDER-012',
      paymentMethod: 'bank_transfer',
      amount: 198_000,
      status: 'pending',
      paymentParams: json({ bankName: `${TEST_MARK} Manual Review Bank` }),
      paidAt: null
    }
  ] as const

  for (const payment of payments) {
    await prisma.payment.upsert({
      where: { id: payment.id },
      update: payment,
      create: payment
    })
  }

  const proofs = [
    {
      id: 'test_transfer_proof_002',
      paymentId: 'test_payment_002',
      orderNo: 'TEST-ORDER-002',
      imageUrls: json([testUrl('payments/transfer-proof-rejected-002.jpg')]),
      remark: `${TEST_MARK} amount mismatch sample`,
      reviewStatus: 'rejected',
      reviewRemark: `${TEST_MARK} transferred amount mismatch`,
      reviewedAt: date('2026-05-30T09:00:00.000Z'),
      reviewedById: accounts.financeAdminId
    },
    {
      id: 'test_transfer_proof_003',
      paymentId: 'test_payment_005',
      orderNo: 'TEST-ORDER-005',
      imageUrls: json([testUrl('payments/transfer-proof-approved-005.jpg')]),
      remark: `${TEST_MARK} approved transfer proof`,
      reviewStatus: 'approved',
      reviewRemark: `${TEST_MARK} finance approved`,
      reviewedAt: date('2026-05-27T12:00:00.000Z'),
      reviewedById: accounts.financeAdminId
    },
    {
      id: 'test_transfer_proof_004',
      paymentId: 'test_payment_011',
      orderNo: 'TEST-ORDER-011',
      imageUrls: json([testUrl('payments/transfer-proof-pending-011.jpg')]),
      remark: `${TEST_MARK} approve candidate proof waiting for finance review`,
      reviewStatus: 'pending',
      reviewRemark: null,
      reviewedAt: null,
      reviewedById: null
    },
    {
      id: 'test_transfer_proof_005',
      paymentId: 'test_payment_012',
      orderNo: 'TEST-ORDER-012',
      imageUrls: json([testUrl('payments/transfer-proof-pending-012.jpg')]),
      remark: `${TEST_MARK} reject candidate proof waiting for finance review`,
      reviewStatus: 'pending',
      reviewRemark: null,
      reviewedAt: null,
      reviewedById: null
    }
  ] as const

  for (const proof of proofs) {
    await prisma.transferProof.upsert({
      where: { id: proof.id },
      update: proof,
      create: proof
    })
  }

  const walletTransactions = [
    {
      id: 'test_wallet_tx_001',
      accountId: accounts.rentalUserAId,
      type: 'INCOME',
      source: 'RECHARGE',
      status: 'success',
      amount: 200_000,
      balanceAfter: 2_000_000,
      description: `${TEST_MARK} wallet recharge sample`,
      relatedType: 'recharge',
      relatedId: 'TEST-RECHARGE-001'
    },
    {
      id: 'test_wallet_tx_002',
      accountId: accounts.rentalUserAId,
      type: 'EXPENSE',
      source: 'ORDER_PAYMENT',
      status: 'success',
      amount: 92_000,
      balanceAfter: 1_908_000,
      description: `${TEST_MARK} wallet payment for TEST-ORDER-004`,
      relatedType: 'order',
      relatedId: orders.confirmedOrderId
    },
    {
      id: 'test_wallet_tx_003',
      accountId: accounts.rentalUserBId,
      type: 'EXPENSE',
      source: 'ORDER_PAYMENT',
      status: 'success',
      amount: 110_000,
      balanceAfter: 1_090_000,
      description: `${TEST_MARK} wallet payment for TEST-ORDER-007`,
      relatedType: 'order',
      relatedId: orders.completedOrderId
    },
    {
      id: 'test_wallet_tx_004',
      accountId: accounts.investorUserId,
      type: 'EXPENSE',
      source: 'ORDER_PAYMENT',
      status: 'success',
      amount: 18_000,
      balanceAfter: 2_582_000,
      description: `${TEST_MARK} wallet payment for hosted self-use order TEST-ORDER-010`,
      relatedType: 'order',
      relatedId: orders.hostingSelfUseOrderId
    },
    {
      id: 'test_wallet_tx_005',
      accountId: accounts.rentalUserAId,
      type: 'INCOME',
      source: 'REFUND',
      status: 'success',
      amount: 96_000,
      balanceAfter: 2_004_000,
      description: `${TEST_MARK} payment refund for TEST-ORDER-009`,
      relatedType: 'payment_refund',
      relatedId: 'test_payment_refund_succeeded'
    },
    {
      id: 'test_wallet_tx_006',
      accountId: accounts.rentalUserAId,
      type: 'EXPENSE',
      source: 'WITHDRAWAL',
      status: 'pending',
      amount: 50_000,
      balanceAfter: 1_954_000,
      description: `${TEST_MARK} pending withdrawal sample`,
      relatedType: 'wallet_withdrawal',
      relatedId: 'test_wallet_withdrawal_pending'
    },
    {
      id: 'test_wallet_tx_007',
      accountId: accounts.rentalUserBId,
      type: 'EXPENSE',
      source: 'WITHDRAWAL',
      status: 'success',
      amount: 40_000,
      balanceAfter: 1_050_000,
      description: `${TEST_MARK} approved withdrawal sample`,
      relatedType: 'wallet_withdrawal',
      relatedId: 'test_wallet_withdrawal_approved'
    },
    {
      id: 'test_wallet_tx_008',
      accountId: accounts.rentalUserBId,
      type: 'EXPENSE',
      source: 'WITHDRAWAL',
      status: 'rejected',
      amount: 30_000,
      balanceAfter: 1_020_000,
      description: `${TEST_MARK} rejected withdrawal sample`,
      relatedType: 'wallet_withdrawal',
      relatedId: 'test_wallet_withdrawal_rejected'
    },
    {
      id: 'test_wallet_tx_009',
      accountId: accounts.rentalUserBId,
      type: 'INCOME',
      source: 'REFUND',
      status: 'success',
      amount: 30_000,
      balanceAfter: 1_050_000,
      description: `${TEST_MARK} withdrawal rejection refund sample`,
      relatedType: 'wallet_withdrawal',
      relatedId: 'test_wallet_withdrawal_rejected'
    },
    {
      id: 'test_wallet_tx_010',
      accountId: accounts.rentalUserBId,
      type: 'INCOME',
      source: 'INVITE_REWARD',
      status: 'success',
      amount: 500,
      balanceAfter: 1_050_500,
      description: `${TEST_MARK} invite reward settlement sample`,
      relatedType: 'invite_reward_ledger',
      relatedId: 'test_invite_reward_granted'
    },
    {
      id: 'test_wallet_tx_011',
      accountId: accounts.rentalUserBId,
      type: 'EXPENSE',
      source: 'GUARANTEE_DEDUCTION',
      status: 'success',
      amount: 20_000,
      balanceAfter: 1_030_500,
      description: `${TEST_MARK} guarantee deduction sample`,
      relatedType: 'order_guarantee_ledger',
      relatedId: 'test_guarantee_deducted'
    }
  ] as const

  for (const transaction of walletTransactions) {
    await prisma.walletTransaction.upsert({
      where: { id: transaction.id },
      update: transaction,
      create: transaction
    })
  }

  const withdrawals = [
    {
      id: 'test_wallet_withdrawal_pending',
      withdrawalNo: 'TEST-WALLET-WD-001',
      accountId: accounts.rentalUserAId,
      amount: 50_000,
      accountType: 'wechat',
      accountInfo: 'wechat-test-rental-a',
      status: 'pending',
      reviewRemark: null,
      reviewedAt: null,
      reviewedById: null
    },
    {
      id: 'test_wallet_withdrawal_approved',
      withdrawalNo: 'TEST-WALLET-WD-002',
      accountId: accounts.rentalUserBId,
      amount: 40_000,
      accountType: 'bank',
      accountInfo: 'bank-test-rental-b',
      status: 'approved',
      reviewRemark: `${TEST_MARK} finance approved`,
      reviewedAt: date('2026-05-21T10:00:00.000Z'),
      reviewedById: accounts.financeAdminId
    },
    {
      id: 'test_wallet_withdrawal_rejected',
      withdrawalNo: 'TEST-WALLET-WD-003',
      accountId: accounts.rentalUserBId,
      amount: 30_000,
      accountType: 'alipay',
      accountInfo: 'alipay-test-rental-b',
      status: 'rejected',
      reviewRemark: `${TEST_MARK} account verification failed`,
      reviewedAt: date('2026-05-22T09:00:00.000Z'),
      reviewedById: accounts.financeAdminId
    }
  ] as const

  for (const withdrawal of withdrawals) {
    await prisma.walletWithdrawal.upsert({
      where: { id: withdrawal.id },
      update: withdrawal,
      create: withdrawal
    })
  }

  const guaranteeLedgers = [
    {
      id: 'test_guarantee_frozen',
      guaranteeNo: 'TEST-GUARANTEE-001',
      orderId: orders.inUseOrderId,
      orderNo: 'TEST-ORDER-006',
      accountId: accounts.rentalUserAId,
      guaranteeType: 'rental_deposit',
      status: 'frozen',
      amount: 30_000,
      frozenAmount: 30_000,
      deductedAmount: 0,
      releasedAmount: 0,
      reason: `${TEST_MARK} active trip deposit`,
      operationRemark: null,
      operatedAt: null,
      operatedById: null
    },
    {
      id: 'test_guarantee_released',
      guaranteeNo: 'TEST-GUARANTEE-002',
      orderId: orders.completedOrderId,
      orderNo: 'TEST-ORDER-007',
      accountId: accounts.rentalUserBId,
      guaranteeType: 'rental_deposit',
      status: 'released',
      amount: 30_000,
      frozenAmount: 30_000,
      deductedAmount: 0,
      releasedAmount: 30_000,
      reason: `${TEST_MARK} completed trip deposit`,
      operationRemark: `${TEST_MARK} released after clean return`,
      operatedAt: date('2026-05-12T10:30:00.000Z'),
      operatedById: accounts.financeAdminId
    },
    {
      id: 'test_guarantee_deducted',
      guaranteeNo: 'TEST-GUARANTEE-003',
      orderId: orders.refundedOrderId,
      orderNo: 'TEST-ORDER-009',
      accountId: accounts.rentalUserBId,
      guaranteeType: 'violation_deposit',
      status: 'deducted',
      amount: 50_000,
      frozenAmount: 50_000,
      deductedAmount: 20_000,
      releasedAmount: 30_000,
      reason: `${TEST_MARK} damage compensation sample`,
      operationRemark: `${TEST_MARK} partial deduction for damage`,
      operatedAt: date('2026-05-04T12:00:00.000Z'),
      operatedById: accounts.financeAdminId
    }
  ] as const

  for (const ledger of guaranteeLedgers) {
    await prisma.orderGuaranteeLedger.upsert({
      where: { id: ledger.id },
      update: ledger,
      create: ledger
    })
  }

  const walletFreezeLedgers = [
    {
      id: 'test_wallet_freeze_001',
      freezeNo: 'TEST-FREEZE-001',
      accountId: accounts.rentalUserAId,
      freezeType: 'rental_deposit',
      status: 'active',
      amount: 30_000,
      remainingAmount: 30_000,
      deductedAmount: 0,
      releasedAmount: 0,
      reason: `${TEST_MARK} guarantee freeze sample`,
      releaseReason: null,
      deductReason: null,
      relatedType: 'order_guarantee_ledger',
      relatedId: 'test_guarantee_frozen',
      operatedAt: null,
      operatedById: null
    },
    {
      id: 'test_wallet_freeze_002',
      freezeNo: 'TEST-FREEZE-002',
      accountId: accounts.rentalUserBId,
      freezeType: 'rental_deposit',
      status: 'released',
      amount: 30_000,
      remainingAmount: 0,
      deductedAmount: 0,
      releasedAmount: 30_000,
      reason: `${TEST_MARK} release sample`,
      releaseReason: `${TEST_MARK} returned in good condition`,
      deductReason: null,
      relatedType: 'order_guarantee_ledger',
      relatedId: 'test_guarantee_released',
      operatedAt: date('2026-05-12T10:30:00.000Z'),
      operatedById: accounts.financeAdminId
    },
    {
      id: 'test_wallet_freeze_003',
      freezeNo: 'TEST-FREEZE-003',
      accountId: accounts.rentalUserBId,
      freezeType: 'violation_deposit',
      status: 'deducted',
      amount: 50_000,
      remainingAmount: 0,
      deductedAmount: 20_000,
      releasedAmount: 30_000,
      reason: `${TEST_MARK} deduction sample`,
      releaseReason: `${TEST_MARK} unused portion released`,
      deductReason: `${TEST_MARK} damage compensation`,
      relatedType: 'order_guarantee_ledger',
      relatedId: 'test_guarantee_deducted',
      operatedAt: date('2026-05-04T12:00:00.000Z'),
      operatedById: accounts.financeAdminId
    }
  ] as const

  for (const freeze of walletFreezeLedgers) {
    await prisma.walletFreezeLedger.upsert({
      where: { id: freeze.id },
      update: freeze,
      create: freeze
    })
  }

  const refunds = [
    {
      id: 'test_payment_refund_pending',
      refundNo: 'TEST-REFUND-001',
      paymentId: 'test_payment_003',
      paymentNo: 'TEST-PAY-003',
      orderId: orders.paidOrderId,
      orderNo: 'TEST-ORDER-003',
      accountId: accounts.communityUserId,
      amount: 20_000,
      reason: `${TEST_MARK} paid order refund review sample`,
      status: 'pending',
      reviewRemark: null,
      reviewedAt: null,
      reviewedById: null,
      walletTransactionId: null
    },
    {
      id: 'test_payment_refund_rejected',
      refundNo: 'TEST-REFUND-002',
      paymentId: 'test_payment_004',
      paymentNo: 'TEST-PAY-004',
      orderId: orders.confirmedOrderId,
      orderNo: 'TEST-ORDER-004',
      accountId: accounts.rentalUserAId,
      amount: 15_000,
      reason: `${TEST_MARK} rejected refund sample`,
      status: 'rejected',
      reviewRemark: `${TEST_MARK} outside refund window`,
      reviewedAt: date('2026-05-29T11:00:00.000Z'),
      reviewedById: accounts.financeAdminId,
      walletTransactionId: null
    },
    {
      id: 'test_payment_refund_succeeded',
      refundNo: 'TEST-REFUND-003',
      paymentId: 'test_payment_009',
      paymentNo: 'TEST-PAY-009',
      orderId: orders.refundedOrderId,
      orderNo: 'TEST-ORDER-009',
      accountId: accounts.rentalUserAId,
      amount: 96_000,
      reason: `${TEST_MARK} approved refund sample`,
      status: 'succeeded',
      reviewRemark: `${TEST_MARK} refunded to wallet`,
      reviewedAt: date('2026-05-04T11:30:00.000Z'),
      reviewedById: accounts.financeAdminId,
      walletTransactionId: 'test_wallet_tx_005'
    }
  ] as const

  for (const refund of refunds) {
    await prisma.paymentRefund.upsert({
      where: { id: refund.id },
      update: refund,
      create: refund
    })
  }

  const fulfillmentTasks = [
    {
      id: 'test_task_pickup_ready',
      taskNo: 'TEST-TASK-001',
      orderId: orders.readyOrderId,
      hostingOwnerCarApplicationId: null,
      taskType: 'pickup',
      status: 'pending',
      dueAt: date('2026-06-14T07:30:00.000Z'),
      assigneeId: base.mobileAdminId,
      createdById: base.pcAdminId,
      acceptedAt: null,
      startedAt: null,
      completedAt: null,
      cancelledAt: null,
      lastNote: `${TEST_MARK} pickup ready for assignment`
    },
    {
      id: 'test_task_pickup_in_use',
      taskNo: 'TEST-TASK-002',
      orderId: orders.inUseOrderId,
      hostingOwnerCarApplicationId: null,
      taskType: 'pickup',
      status: 'completed',
      dueAt: date('2026-05-18T08:30:00.000Z'),
      assigneeId: base.mobileAdminId,
      createdById: base.pcAdminId,
      acceptedAt: date('2026-05-18T07:30:00.000Z'),
      startedAt: date('2026-05-18T08:00:00.000Z'),
      completedAt: date('2026-05-18T08:45:00.000Z'),
      cancelledAt: null,
      lastNote: `${TEST_MARK} pickup completed`
    },
    {
      id: 'test_task_return_in_use',
      taskNo: 'TEST-TASK-003',
      orderId: orders.inUseOrderId,
      hostingOwnerCarApplicationId: null,
      taskType: 'return',
      status: 'in_progress',
      dueAt: date('2026-05-21T08:30:00.000Z'),
      assigneeId: base.mobileAdminId,
      createdById: base.pcAdminId,
      acceptedAt: date('2026-05-20T09:00:00.000Z'),
      startedAt: date('2026-05-20T09:30:00.000Z'),
      completedAt: null,
      cancelledAt: null,
      lastNote: `${TEST_MARK} return inspection in progress`
    },
    {
      id: 'test_task_pickup_completed',
      taskNo: 'TEST-TASK-004',
      orderId: orders.completedOrderId,
      hostingOwnerCarApplicationId: null,
      taskType: 'pickup',
      status: 'completed',
      dueAt: date('2026-05-09T08:30:00.000Z'),
      assigneeId: base.mobileAdminId,
      createdById: base.pcAdminId,
      acceptedAt: date('2026-05-09T07:30:00.000Z'),
      startedAt: date('2026-05-09T08:00:00.000Z'),
      completedAt: date('2026-05-09T08:20:00.000Z'),
      cancelledAt: null,
      lastNote: `${TEST_MARK} pickup closed`
    },
    {
      id: 'test_task_return_completed',
      taskNo: 'TEST-TASK-005',
      orderId: orders.completedOrderId,
      hostingOwnerCarApplicationId: null,
      taskType: 'return',
      status: 'completed',
      dueAt: date('2026-05-12T08:30:00.000Z'),
      assigneeId: base.mobileAdminId,
      createdById: base.pcAdminId,
      acceptedAt: date('2026-05-12T07:30:00.000Z'),
      startedAt: date('2026-05-12T08:00:00.000Z'),
      completedAt: date('2026-05-12T08:40:00.000Z'),
      cancelledAt: null,
      lastNote: `${TEST_MARK} return closed`
    },
    {
      id: 'test_task_cleaning_accepted',
      taskNo: 'TEST-TASK-006',
      orderId: orders.completedOrderId,
      hostingOwnerCarApplicationId: null,
      taskType: 'cleaning',
      status: 'accepted',
      dueAt: date('2026-05-22T09:30:00.000Z'),
      assigneeId: base.mobileAdminId,
      createdById: base.pcAdminId,
      acceptedAt: date('2026-05-21T09:00:00.000Z'),
      startedAt: null,
      completedAt: null,
      cancelledAt: null,
      lastNote: `${TEST_MARK} cleaning task accepted and waiting for vehicle handoff`
    },
    {
      id: 'test_task_maintenance_cancelled',
      taskNo: 'TEST-TASK-007',
      orderId: orders.completedOrderId,
      hostingOwnerCarApplicationId: null,
      taskType: 'maintenance',
      status: 'cancelled',
      dueAt: date('2026-05-23T14:00:00.000Z'),
      assigneeId: base.mobileAdminId,
      createdById: base.pcAdminId,
      acceptedAt: date('2026-05-22T10:00:00.000Z'),
      startedAt: date('2026-05-22T10:20:00.000Z'),
      completedAt: null,
      cancelledAt: date('2026-05-22T11:00:00.000Z'),
      lastNote: `${TEST_MARK} maintenance task cancelled after reassignment`
    },
    {
      id: 'test_task_inspection_completed',
      taskNo: 'TEST-TASK-008',
      orderId: orders.completedOrderId,
      hostingOwnerCarApplicationId: null,
      taskType: 'inspection',
      status: 'completed',
      dueAt: date('2026-05-24T10:30:00.000Z'),
      assigneeId: base.mobileAdminId,
      createdById: base.pcAdminId,
      acceptedAt: date('2026-05-23T09:00:00.000Z'),
      startedAt: date('2026-05-23T09:30:00.000Z'),
      completedAt: date('2026-05-23T10:10:00.000Z'),
      cancelledAt: null,
      lastNote: `${TEST_MARK} inspection task completed with full checklist`
    },
  ] as const

  for (const task of fulfillmentTasks) {
    await prisma.fulfillmentTask.upsert({
      where: { id: task.id },
      update: task,
      create: task
    })
  }

  const taskLogs = [
    { id: 'test_task_log_001', taskId: 'test_task_pickup_ready', action: 'created', status: 'pending', note: `${TEST_MARK} pickup task created`, operatorId: base.pcAdminId },
    { id: 'test_task_log_002', taskId: 'test_task_pickup_in_use', action: 'completed', status: 'completed', note: `${TEST_MARK} vehicle delivered`, operatorId: base.mobileAdminId },
    { id: 'test_task_log_003', taskId: 'test_task_return_in_use', action: 'started', status: 'in_progress', note: `${TEST_MARK} return inspection started`, operatorId: base.mobileAdminId },
    { id: 'test_task_log_004', taskId: 'test_task_return_completed', action: 'completed', status: 'completed', note: `${TEST_MARK} return inspection completed`, operatorId: base.mobileAdminId },
    { id: 'test_task_log_005', taskId: 'test_task_cleaning_accepted', action: 'accepted', status: 'accepted', note: `${TEST_MARK} cleaning task accepted`, operatorId: base.mobileAdminId },
    { id: 'test_task_log_006', taskId: 'test_task_maintenance_cancelled', action: 'cancelled', status: 'cancelled', note: `${TEST_MARK} maintenance task cancelled after reassignment`, operatorId: base.mobileAdminId },
    { id: 'test_task_log_007', taskId: 'test_task_inspection_completed', action: 'completed', status: 'completed', note: `${TEST_MARK} inspection task completed`, operatorId: base.mobileAdminId }
  ] as const

  for (const log of taskLogs) {
    await prisma.fulfillmentTaskLog.upsert({
      where: { id: log.id },
      update: log,
      create: log
    })
  }

  const completionResults = [
    {
      id: 'test_task_result_001',
      taskId: 'test_task_pickup_in_use',
      taskType: 'pickup',
      resultType: 'normal',
      status: 'completed',
      summary: `${TEST_MARK} pickup checklist completed`,
      costCents: 0,
      checklist: json([
        { key: 'license_check', label: 'License checked', checked: true },
        { key: 'vehicle_walkthrough', label: 'Vehicle walkthrough', checked: true }
      ]),
      metrics: json({ fuel: 'full', mileage: 18600 }),
      attachments: json([testUrl('fulfillment/pickup-report-001.jpg')]),
      issueReports: json([]),
      assetIntake: jsonNull,
      createdById: base.mobileAdminId
    },
    {
      id: 'test_task_result_002',
      taskId: 'test_task_return_completed',
      taskType: 'return',
      resultType: 'normal',
      status: 'completed',
      summary: `${TEST_MARK} return checklist completed`,
      costCents: 0,
      checklist: json([
        { key: 'damage_check', label: 'Damage check', checked: true },
        { key: 'cleaning_check', label: 'Cleaning check', checked: true }
      ]),
      metrics: json({ fuel: 'half', mileage: 20120 }),
      attachments: json([testUrl('fulfillment/return-report-002.jpg')]),
      issueReports: json([]),
      assetIntake: jsonNull,
      createdById: base.mobileAdminId
    },
    {
      id: 'test_task_result_003',
      taskId: 'test_task_inspection_completed',
      taskType: 'inspection',
      resultType: 'normal',
      status: 'completed',
      summary: `${TEST_MARK} inspection checklist completed`,
      costCents: 0,
      checklist: json([
        { key: 'body_check', label: 'Body check', checked: true },
        { key: 'battery_check', label: 'Battery check', checked: true },
        { key: 'toolkit_check', label: 'Toolkit check', checked: true }
      ]),
      metrics: json({ mileage: 15400, tirePressure: 'normal' }),
      attachments: json([testUrl('fulfillment/inspection-report-003.jpg')]),
      issueReports: json([]),
      assetIntake: jsonNull,
      createdById: base.mobileAdminId
    }
  ] as const

  for (const result of completionResults) {
    await prisma.fulfillmentTaskCompletionResult.upsert({
      where: { id: result.id },
      update: result,
      create: result
    })
  }

  const extensionRequests = [
    {
      id: 'test_extension_request_pending',
      orderId: orders.inUseOrderId,
      extensionNo: 'TEST-EXT-001',
      requestedDays: 1,
      originalReturnTime: date('2026-05-21T09:00:00.000Z'),
      newReturnTime: date('2026-05-22T09:00:00.000Z'),
      dailyPrice: 82_000,
      totalAmount: 82_000,
      status: 'pending_payment'
    },
    {
      id: 'test_extension_request_approved',
      orderId: orders.completedOrderId,
      extensionNo: 'TEST-EXT-002',
      requestedDays: 1,
      originalReturnTime: date('2026-05-12T09:00:00.000Z'),
      newReturnTime: date('2026-05-13T09:00:00.000Z'),
      dailyPrice: 36_000,
      totalAmount: 36_000,
      status: 'approved'
    },
    {
      id: 'test_extension_request_rejected',
      orderId: orders.readyOrderId,
      extensionNo: 'TEST-EXT-003',
      requestedDays: 2,
      originalReturnTime: date('2026-06-17T08:00:00.000Z'),
      newReturnTime: date('2026-06-19T08:00:00.000Z'),
      dailyPrice: 62_000,
      totalAmount: 124_000,
      status: 'rejected'
    }
  ] as const

  for (const extension of extensionRequests) {
    await prisma.orderExtensionRequest.upsert({
      where: { id: extension.id },
      update: extension,
      create: extension
    })
  }

  await prisma.account.update({
    where: { id: accounts.rentalUserAId },
    data: { balance: 1_954_000 }
  })
  await prisma.account.update({
    where: { id: accounts.rentalUserBId },
    data: { balance: 1_030_500 }
  })
  await prisma.account.update({
    where: { id: accounts.investorUserId },
    data: { balance: 2_582_000 }
  })

  const postings = [
    {
      postingNo: 'TEST-POSTING-001',
      postingType: 'guarantee_freeze',
      direction: 'freeze',
      status: 'posted',
      amount: 30_000,
      accountId: accounts.rentalUserAId,
      orderId: orders.inUseOrderId,
      orderNo: 'TEST-ORDER-006',
      relatedType: 'order_guarantee_ledger',
      relatedId: 'test_guarantee_frozen',
      channel: 'wallet_freeze',
      channelTransactionNo: 'TEST-FREEZE-001',
      idempotencyKey: 'test:guarantee:freeze:001',
      debitAccountCode: '1122.01',
      debitAccountName: 'Deposit Receivable',
      creditAccountCode: '2241.01',
      creditAccountName: 'Customer Deposit',
      description: `${TEST_MARK} guarantee freeze posting`,
      callbackPayload: jsonNull,
      metadata: json({ source: 'manual_verification_seed' })
    },
    {
      postingNo: 'TEST-POSTING-002',
      postingType: 'guarantee_release',
      direction: 'release',
      status: 'posted',
      amount: 30_000,
      accountId: accounts.rentalUserBId,
      orderId: orders.completedOrderId,
      orderNo: 'TEST-ORDER-007',
      relatedType: 'order_guarantee_ledger',
      relatedId: 'test_guarantee_released',
      channel: 'wallet_freeze',
      channelTransactionNo: 'TEST-FREEZE-002',
      idempotencyKey: 'test:guarantee:release:002',
      debitAccountCode: '2241.01',
      debitAccountName: 'Customer Deposit',
      creditAccountCode: '1002.01',
      creditAccountName: 'Wallet Balance',
      description: `${TEST_MARK} guarantee release posting`,
      callbackPayload: jsonNull,
      metadata: json({ source: 'manual_verification_seed' })
    },
    {
      postingNo: 'TEST-POSTING-003',
      postingType: 'guarantee_deduct',
      direction: 'outbound',
      status: 'posted',
      amount: 20_000,
      accountId: accounts.rentalUserBId,
      orderId: orders.refundedOrderId,
      orderNo: 'TEST-ORDER-009',
      relatedType: 'order_guarantee_ledger',
      relatedId: 'test_guarantee_deducted',
      channel: 'wallet',
      channelTransactionNo: 'test_wallet_tx_011',
      idempotencyKey: 'test:guarantee:deduct:003',
      debitAccountCode: '2241.01',
      debitAccountName: 'Customer Deposit',
      creditAccountCode: '6301.09',
      creditAccountName: 'Damage Compensation',
      description: `${TEST_MARK} guarantee deduction posting`,
      callbackPayload: jsonNull,
      metadata: json({ source: 'manual_verification_seed' })
    },
    {
      postingNo: 'TEST-POSTING-004',
      postingType: 'refund_wallet',
      direction: 'outbound',
      status: 'posted',
      amount: 96_000,
      accountId: accounts.rentalUserAId,
      orderId: orders.refundedOrderId,
      orderNo: 'TEST-ORDER-009',
      relatedType: 'payment_refund',
      relatedId: 'test_payment_refund_succeeded',
      channel: 'wallet',
      channelTransactionNo: 'test_wallet_tx_005',
      idempotencyKey: 'payment_refund:test_payment_refund_succeeded:posted',
      debitAccountCode: '2203.02',
      debitAccountName: 'Refund Payable',
      creditAccountCode: '1002.01',
      creditAccountName: 'Wallet Balance',
      description: `${TEST_MARK} payment refund wallet posting`,
      callbackPayload: jsonNull,
      metadata: json({ source: 'manual_verification_seed' })
    },
    {
      postingNo: 'TEST-POSTING-005',
      postingType: 'invite_reward_settlement',
      direction: 'outbound',
      status: 'posted',
      amount: 500,
      accountId: accounts.rentalUserBId,
      orderId: orders.completedOrderId,
      orderNo: 'TEST-ORDER-007',
      relatedType: 'invite_reward_ledger',
      relatedId: 'test_invite_reward_granted',
      channel: 'wallet',
      channelTransactionNo: 'test_wallet_tx_010',
      idempotencyKey: 'test:invite_reward:settlement:005',
      debitAccountCode: '6601.01',
      debitAccountName: 'Marketing Cost',
      creditAccountCode: '1002.01',
      creditAccountName: 'Wallet Balance',
      description: `${TEST_MARK} invite reward settlement posting`,
      callbackPayload: jsonNull,
      metadata: json({ source: 'manual_verification_seed' })
    }
  ] as const

  for (const posting of postings) {
    await prisma.financialPostingLedger.upsert({
      where: { postingNo: posting.postingNo },
      update: posting,
      create: posting
    })
  }

  return orders
}

async function seedOrderAftersaleOperationalData(
  prisma: PrismaClient,
  base: ManualSeedBaseContext,
  accounts: ManualSeedAccounts,
  resources: ManualSeedResources,
  orders: ManualSeedOrders
) {
  const incidentTasks = [
    {
      id: 'test_task_incident_followup_processing',
      taskNo: 'TEST-TASK-009',
      orderId: orders.inUseOrderId,
      hostingOwnerCarApplicationId: null,
      taskType: 'incident_followup',
      status: 'in_progress',
      dueAt: date('2026-05-20T12:00:00.000Z'),
      assigneeId: base.mobileAdminId,
      createdById: base.pcAdminId,
      acceptedAt: date('2026-05-19T08:00:00.000Z'),
      startedAt: date('2026-05-19T08:30:00.000Z'),
      completedAt: null,
      cancelledAt: null,
      lastNote: `${TEST_MARK} incident follow-up dispatch in progress`
    },
    {
      id: 'test_task_incident_followup_completed',
      taskNo: 'TEST-TASK-010',
      orderId: orders.completedOrderId,
      hostingOwnerCarApplicationId: null,
      taskType: 'repair',
      status: 'completed',
      dueAt: date('2026-05-11T16:00:00.000Z'),
      assigneeId: base.mobileAdminId,
      createdById: base.pcAdminId,
      acceptedAt: date('2026-05-11T10:00:00.000Z'),
      startedAt: date('2026-05-11T10:30:00.000Z'),
      completedAt: date('2026-05-11T15:40:00.000Z'),
      cancelledAt: null,
      lastNote: `${TEST_MARK} incident repair follow-up closed`
    },
    {
      id: 'test_task_cleaning_followup',
      taskNo: 'TEST-TASK-011',
      orderId: orders.completedOrderId,
      hostingOwnerCarApplicationId: null,
      taskType: 'cleaning',
      status: 'accepted',
      dueAt: date('2026-05-22T09:30:00.000Z'),
      assigneeId: base.mobileAdminId,
      createdById: base.pcAdminId,
      acceptedAt: date('2026-05-21T09:00:00.000Z'),
      startedAt: null,
      completedAt: null,
      cancelledAt: null,
      lastNote: `${TEST_MARK} cleaning task accepted and waiting for vehicle handoff`
    },
    {
      id: 'test_task_maintenance_followup',
      taskNo: 'TEST-TASK-012',
      orderId: orders.completedOrderId,
      hostingOwnerCarApplicationId: null,
      taskType: 'maintenance',
      status: 'cancelled',
      dueAt: date('2026-05-23T14:00:00.000Z'),
      assigneeId: base.mobileAdminId,
      createdById: base.pcAdminId,
      acceptedAt: date('2026-05-22T10:00:00.000Z'),
      startedAt: date('2026-05-22T10:20:00.000Z'),
      completedAt: null,
      cancelledAt: date('2026-05-22T11:00:00.000Z'),
      lastNote: `${TEST_MARK} maintenance task cancelled after reassignment`
    },
    {
      id: 'test_task_inspection_followup',
      taskNo: 'TEST-TASK-013',
      orderId: orders.completedOrderId,
      hostingOwnerCarApplicationId: null,
      taskType: 'inspection',
      status: 'completed',
      dueAt: date('2026-05-24T10:30:00.000Z'),
      assigneeId: base.mobileAdminId,
      createdById: base.pcAdminId,
      acceptedAt: date('2026-05-23T09:00:00.000Z'),
      startedAt: date('2026-05-23T09:30:00.000Z'),
      completedAt: date('2026-05-23T10:10:00.000Z'),
      cancelledAt: null,
      lastNote: `${TEST_MARK} inspection task completed with full checklist`
    }
  ] as const

  for (const task of incidentTasks) {
    await prisma.fulfillmentTask.upsert({
      where: { id: task.id },
      update: task,
      create: task
    })
  }

  const incidentTaskLogs = [
    {
      id: 'test_task_log_incident_processing_001',
      taskId: 'test_task_incident_followup_processing',
      action: 'started',
      status: 'in_progress',
      note: `${TEST_MARK} mobile operator arrived on site`,
      operatorId: base.mobileAdminId
    },
    {
      id: 'test_task_log_incident_completed_001',
      taskId: 'test_task_incident_followup_completed',
      action: 'completed',
      status: 'completed',
      note: `${TEST_MARK} repair task completed and vehicle returned`,
      operatorId: base.mobileAdminId
    }
  ] as const

  for (const log of incidentTaskLogs) {
    await prisma.fulfillmentTaskLog.upsert({
      where: { id: log.id },
      update: log,
      create: log
    })
  }

  const incidentOperationRecords = [
    {
      id: 'test_vehicle_operation_incident_processing',
      vehicleId: resources.hostedVehicleId,
      recordType: 'accident',
      title: `${TEST_MARK} hosted vehicle on-site accident inspection`,
      status: 'processing',
      occurredAt: date('2026-05-19T09:00:00.000Z'),
      costCents: 8_000,
      mileage: 18820,
      handlerName: `${TEST_MARK} Mobile Admin`,
      description: `${TEST_MARK} on-site inspection and temporary mirror fixation`,
      attachments: json([
        testUrl('aftersale/incident-processing-inspection-001.jpg'),
        testUrl('aftersale/incident-processing-inspection-002.jpg')
      ]),
      createdById: base.mobileAdminId
    },
    {
      id: 'test_vehicle_operation_incident_resolved',
      vehicleId: 'vehicle_002',
      recordType: 'maintenance',
      title: `${TEST_MARK} completed electrical fault repair`,
      status: 'completed',
      occurredAt: date('2026-05-11T14:30:00.000Z'),
      costCents: 64_000,
      mileage: 20126,
      handlerName: `${TEST_MARK} Shanghai RV Service`,
      description: `${TEST_MARK} replaced control module and verified cabin circuit`,
      attachments: json([testUrl('aftersale/incident-resolved-repair-report.pdf')]),
      createdById: accounts.financeAdminId
    }
  ] as const

  for (const record of incidentOperationRecords) {
    await prisma.vehicleOperationRecord.upsert({
      where: { id: record.id },
      update: record,
      create: record
    })
  }

  const incidents = [
    {
      id: 'test_incident_report_pending',
      orderId: orders.inUseOrderId,
      reportNo: 'TEST-INC-001',
      reportType: 'accident',
      description: `${TEST_MARK} rear-view mirror was scratched while parking, waiting for triage`,
      imageUrls: json([
        testUrl('aftersale/incident-pending-001.jpg'),
        testUrl('aftersale/incident-pending-002.jpg')
      ]),
      contactPhone: '13800010001',
      address: `${TEST_MARK} Hangzhou Binjiang district roadside parking area`,
      latitude: 30.2061,
      longitude: 120.2127,
      status: 'reported',
      followUpTaskId: null,
      operationRecordId: null
    },
    {
      id: 'test_incident_report_processing',
      orderId: orders.inUseOrderId,
      reportNo: 'TEST-INC-002',
      reportType: 'fault',
      description: `${TEST_MARK} cabin power system intermittent fault, mobile team dispatched`,
      imageUrls: json([testUrl('aftersale/incident-processing-001.jpg')]),
      contactPhone: '13800010001',
      address: `${TEST_MARK} Hangzhou Xiaoshan service area`,
      latitude: 30.1705,
      longitude: 120.2808,
      status: 'processing',
      followUpTaskId: 'test_task_incident_followup_processing',
      operationRecordId: 'test_vehicle_operation_incident_processing'
    },
    {
      id: 'test_incident_report_resolved',
      orderId: orders.completedOrderId,
      reportNo: 'TEST-INC-003',
      reportType: 'fault',
      description: `${TEST_MARK} trip-end electrical fault resolved and verified before close-out`,
      imageUrls: json([testUrl('aftersale/incident-resolved-001.jpg')]),
      contactPhone: '13800010002',
      address: `${TEST_MARK} Shanghai Qingpu maintenance center`,
      latitude: 31.1569,
      longitude: 121.1093,
      status: 'resolved',
      followUpTaskId: 'test_task_incident_followup_completed',
      operationRecordId: 'test_vehicle_operation_incident_resolved'
    },
    {
      id: 'test_incident_report_rejected',
      orderId: orders.readyOrderId,
      reportNo: 'TEST-INC-004',
      reportType: 'fault',
      description: `${TEST_MARK} duplicated pre-delivery fault report rejected after review`,
      imageUrls: json([testUrl('aftersale/incident-rejected-001.jpg')]),
      contactPhone: '13800010002',
      address: `${TEST_MARK} Shanghai Hongqiao pickup yard`,
      latitude: 31.1961,
      longitude: 121.3194,
      status: 'rejected',
      followUpTaskId: null,
      operationRecordId: null
    }
  ] as const

  for (const incident of incidents) {
    await prisma.orderIncidentReport.upsert({
      where: { id: incident.id },
      update: incident,
      create: incident
    })
  }

  const resolutions = [
    {
      id: 'test_incident_resolution_draft',
      resolutionNo: 'TEST-RES-001',
      incidentId: 'test_incident_report_pending',
      reportNo: 'TEST-INC-001',
      orderId: orders.inUseOrderId,
      orderNo: 'TEST-ORDER-006',
      accountId: accounts.rentalUserAId,
      responsibility: 'customer',
      claimStatus: 'submitted',
      claimAmount: 86_000,
      approvedClaimAmount: 0,
      compensationType: 'none',
      compensationAmount: 0,
      deductGuaranteeAmount: 0,
      resolution: `${TEST_MARK} wait for insurer acknowledgment before confirming customer liability split`,
      negotiationSummary: `${TEST_MARK} customer accepted preliminary responsibility and uploaded police report`,
      attachments: json([
        testUrl('aftersale/resolution-draft-police-report.pdf'),
        testUrl('aftersale/resolution-draft-chat-log.jpg')
      ]),
      status: 'draft',
      settledAt: null,
      operatedAt: date('2026-05-19T10:10:00.000Z'),
      operatedById: accounts.financeAdminId
    },
    {
      id: 'test_incident_resolution_confirmed',
      resolutionNo: 'TEST-RES-002',
      incidentId: 'test_incident_report_processing',
      reportNo: 'TEST-INC-002',
      orderId: orders.inUseOrderId,
      orderNo: 'TEST-ORDER-006',
      accountId: accounts.rentalUserAId,
      responsibility: 'platform',
      claimStatus: 'approved',
      claimAmount: 68_000,
      approvedClaimAmount: 52_000,
      compensationType: 'wallet_credit',
      compensationAmount: 12_000,
      deductGuaranteeAmount: 0,
      resolution: `${TEST_MARK} platform compensates part of the temporary accommodation and files insurance claim`,
      negotiationSummary: `${TEST_MARK} customer accepted on-site compensation and continued trip after temporary repair`,
      attachments: json([testUrl('aftersale/resolution-confirmed-compensation.pdf')]),
      status: 'confirmed',
      settledAt: null,
      operatedAt: date('2026-05-19T12:20:00.000Z'),
      operatedById: accounts.financeAdminId
    },
    {
      id: 'test_incident_resolution_settled',
      resolutionNo: 'TEST-RES-003',
      incidentId: 'test_incident_report_resolved',
      reportNo: 'TEST-INC-003',
      orderId: orders.completedOrderId,
      orderNo: 'TEST-ORDER-007',
      accountId: accounts.rentalUserBId,
      responsibility: 'customer',
      claimStatus: 'settled',
      claimAmount: 50_000,
      approvedClaimAmount: 30_000,
      compensationType: 'offline',
      compensationAmount: 30_000,
      deductGuaranteeAmount: 20_000,
      resolution: `${TEST_MARK} customer settled equipment damage offline and the remaining amount was covered by deposit deduction`,
      negotiationSummary: `${TEST_MARK} store and customer signed the settlement memo during return inspection`,
      attachments: json([testUrl('aftersale/resolution-settled-memo.pdf')]),
      status: 'settled',
      settledAt: date('2026-05-12T16:30:00.000Z'),
      operatedAt: date('2026-05-12T16:30:00.000Z'),
      operatedById: accounts.financeAdminId
    }
  ] as const

  for (const resolution of resolutions) {
    await prisma.orderIncidentResolutionLedger.upsert({
      where: { id: resolution.id },
      update: resolution,
      create: resolution
    })
  }

  const expenses = [
    {
      id: 'test_incident_expense_pending',
      expenseNo: 'TEST-EXP-001',
      incidentId: 'test_incident_report_processing',
      reportNo: 'TEST-INC-002',
      orderId: orders.inUseOrderId,
      orderNo: 'TEST-ORDER-006',
      accountId: accounts.rentalUserAId,
      operationRecordId: 'test_vehicle_operation_incident_processing',
      expenseType: 'repair_quote',
      vendorName: `${TEST_MARK} Hangzhou Quick Repair`,
      invoiceNo: 'TEST-INV-001',
      amount: 18_600,
      taxAmount: 1_116,
      taxValidationStatus: 'unchecked',
      taxValidationRemark: null,
      taxValidationAttachments: json([]),
      taxValidatedAt: null,
      taxValidatedById: null,
      description: `${TEST_MARK} pending quote review for temporary repair`,
      attachments: json([testUrl('aftersale/expense-pending-quote.pdf')]),
      status: 'pending',
      reviewRemark: null,
      reviewedAt: null,
      reviewedById: null,
      createdAt: date('2026-05-19T11:30:00.000Z')
    },
    {
      id: 'test_incident_expense_valid',
      expenseNo: 'TEST-EXP-002',
      incidentId: 'test_incident_report_resolved',
      reportNo: 'TEST-INC-003',
      orderId: orders.completedOrderId,
      orderNo: 'TEST-ORDER-007',
      accountId: accounts.rentalUserBId,
      operationRecordId: 'test_vehicle_operation_incident_resolved',
      expenseType: 'repair_invoice',
      vendorName: `${TEST_MARK} Shanghai RV Service`,
      invoiceNo: 'TEST-INV-002',
      amount: 64_000,
      taxAmount: 3_840,
      taxValidationStatus: 'valid',
      taxValidationRemark: `${TEST_MARK} invoice verified by finance`,
      taxValidationAttachments: json([testUrl('aftersale/expense-valid-tax-verification.jpg')]),
      taxValidatedAt: date('2026-05-12T11:20:00.000Z'),
      taxValidatedById: accounts.financeAdminId,
      description: `${TEST_MARK} completed electrical module replacement invoice`,
      attachments: json([testUrl('aftersale/expense-valid-invoice.pdf')]),
      status: 'approved',
      reviewRemark: `${TEST_MARK} approved for settlement`,
      reviewedAt: date('2026-05-12T10:30:00.000Z'),
      reviewedById: accounts.financeAdminId,
      createdAt: date('2026-05-12T10:00:00.000Z')
    },
    {
      id: 'test_incident_expense_not_applicable',
      expenseNo: 'TEST-EXP-003',
      incidentId: 'test_incident_report_processing',
      reportNo: 'TEST-INC-002',
      orderId: orders.inUseOrderId,
      orderNo: 'TEST-ORDER-006',
      accountId: accounts.rentalUserAId,
      operationRecordId: 'test_vehicle_operation_incident_processing',
      expenseType: 'inspection_report',
      vendorName: `${TEST_MARK} Roadside Rescue`,
      invoiceNo: null,
      amount: 32_500,
      taxAmount: 0,
      taxValidationStatus: 'not_applicable',
      taxValidationRemark: `${TEST_MARK} roadside assistance does not issue tax invoice`,
      taxValidationAttachments: json([]),
      taxValidatedAt: date('2026-05-19T13:10:00.000Z'),
      taxValidatedById: accounts.financeAdminId,
      description: `${TEST_MARK} roadside emergency support record`,
      attachments: json([testUrl('aftersale/expense-not-applicable-report.pdf')]),
      status: 'approved',
      reviewRemark: `${TEST_MARK} emergency support approved`,
      reviewedAt: date('2026-05-19T12:50:00.000Z'),
      reviewedById: accounts.financeAdminId,
      createdAt: date('2026-05-19T12:40:00.000Z')
    },
    {
      id: 'test_incident_expense_invalid',
      expenseNo: 'TEST-EXP-004',
      incidentId: 'test_incident_report_resolved',
      reportNo: 'TEST-INC-003',
      orderId: orders.completedOrderId,
      orderNo: 'TEST-ORDER-007',
      accountId: accounts.rentalUserBId,
      operationRecordId: 'test_vehicle_operation_incident_resolved',
      expenseType: 'cleaning_invoice',
      vendorName: `${TEST_MARK} Cabin Parts Center`,
      invoiceNo: 'TEST-INV-004',
      amount: 48_000,
      taxAmount: 2_880,
      taxValidationStatus: 'invalid',
      taxValidationRemark: `${TEST_MARK} invoice code mismatch, keep settlement for archive validation`,
      taxValidationAttachments: json([testUrl('aftersale/expense-invalid-tax-warning.jpg')]),
      taxValidatedAt: date('2026-05-12T12:30:00.000Z'),
      taxValidatedById: accounts.financeAdminId,
      description: `${TEST_MARK} parts replacement invoice kept for manual archive`,
      attachments: json([testUrl('aftersale/expense-invalid-invoice.pdf')]),
      status: 'approved',
      reviewRemark: `${TEST_MARK} approved with manual archive requirement`,
      reviewedAt: date('2026-05-12T12:00:00.000Z'),
      reviewedById: accounts.financeAdminId,
      createdAt: date('2026-05-12T11:40:00.000Z')
    },
    {
      id: 'test_incident_expense_rejected',
      expenseNo: 'TEST-EXP-005',
      incidentId: 'test_incident_report_rejected',
      reportNo: 'TEST-INC-004',
      orderId: orders.readyOrderId,
      orderNo: 'TEST-ORDER-005',
      accountId: accounts.rentalUserBId,
      operationRecordId: null,
      expenseType: 'other',
      vendorName: `${TEST_MARK} Unmatched Estimate`,
      invoiceNo: 'TEST-INV-005',
      amount: 26_000,
      taxAmount: 1_560,
      taxValidationStatus: 'unchecked',
      taxValidationRemark: null,
      taxValidationAttachments: json([]),
      taxValidatedAt: null,
      taxValidatedById: null,
      description: `${TEST_MARK} rejected duplicated estimate attachment`,
      attachments: json([testUrl('aftersale/expense-rejected-estimate.pdf')]),
      status: 'rejected',
      reviewRemark: `${TEST_MARK} duplicate quote and unsupported scenario`,
      reviewedAt: date('2026-05-18T09:20:00.000Z'),
      reviewedById: accounts.financeAdminId,
      createdAt: date('2026-05-18T09:00:00.000Z')
    }
  ] as const

  for (const expense of expenses) {
    await prisma.orderIncidentExpenseReview.upsert({
      where: { id: expense.id },
      update: expense,
      create: expense
    })
  }

  const vendorSettlements = [
    {
      id: 'test_incident_vendor_settlement_pending',
      settlementNo: 'TEST-VS-001',
      expenseId: 'test_incident_expense_valid',
      expenseNo: 'TEST-EXP-002',
      incidentId: 'test_incident_report_resolved',
      reportNo: 'TEST-INC-003',
      orderId: orders.completedOrderId,
      orderNo: 'TEST-ORDER-007',
      accountId: accounts.rentalUserBId,
      operationRecordId: 'test_vehicle_operation_incident_resolved',
      expenseType: 'repair_invoice',
      vendorName: `${TEST_MARK} Shanghai RV Service`,
      invoiceNo: 'TEST-INV-002',
      payableAmount: 64_000,
      taxAmount: 3_840,
      payeeAccountName: `${TEST_MARK} Shanghai RV Service`,
      payeeAccountNo: '622202600000000201',
      payeeBankName: `${TEST_MARK} Shanghai Service Test Bank`,
      plannedPayAt: date('2026-05-14T10:00:00.000Z'),
      settlementRemark: `${TEST_MARK} waiting for settlement confirmation`,
      attachments: json([testUrl('aftersale/vendor-settlement-pending.pdf')]),
      paidAmount: null,
      paymentMethod: null,
      paymentReferenceNo: null,
      paymentProofAttachments: json([]),
      paymentRemark: null,
      paidAt: null,
      paidById: null,
      status: 'pending',
      settledAt: null,
      operatedAt: date('2026-05-13T09:30:00.000Z'),
      operatedById: accounts.financeAdminId,
      createdAt: date('2026-05-13T09:30:00.000Z')
    },
    {
      id: 'test_incident_vendor_settlement_confirmed',
      settlementNo: 'TEST-VS-002',
      expenseId: 'test_incident_expense_not_applicable',
      expenseNo: 'TEST-EXP-003',
      incidentId: 'test_incident_report_processing',
      reportNo: 'TEST-INC-002',
      orderId: orders.inUseOrderId,
      orderNo: 'TEST-ORDER-006',
      accountId: accounts.rentalUserAId,
      operationRecordId: 'test_vehicle_operation_incident_processing',
      expenseType: 'inspection_report',
      vendorName: `${TEST_MARK} Roadside Rescue`,
      invoiceNo: null,
      payableAmount: 32_500,
      taxAmount: 0,
      payeeAccountName: `${TEST_MARK} Roadside Rescue`,
      payeeAccountNo: '622202600000000202',
      payeeBankName: `${TEST_MARK} Rescue Settlement Bank`,
      plannedPayAt: date('2026-05-20T15:00:00.000Z'),
      settlementRemark: `${TEST_MARK} confirmed and waiting for payment callback retry`,
      attachments: json([testUrl('aftersale/vendor-settlement-confirmed.pdf')]),
      paidAmount: null,
      paymentMethod: null,
      paymentReferenceNo: null,
      paymentProofAttachments: json([]),
      paymentRemark: null,
      paidAt: null,
      paidById: null,
      status: 'confirmed',
      settledAt: null,
      operatedAt: date('2026-05-20T10:00:00.000Z'),
      operatedById: accounts.financeAdminId,
      createdAt: date('2026-05-20T10:00:00.000Z')
    },
    {
      id: 'test_incident_vendor_settlement_paid',
      settlementNo: 'TEST-VS-003',
      expenseId: 'test_incident_expense_invalid',
      expenseNo: 'TEST-EXP-004',
      incidentId: 'test_incident_report_resolved',
      reportNo: 'TEST-INC-003',
      orderId: orders.completedOrderId,
      orderNo: 'TEST-ORDER-007',
      accountId: accounts.rentalUserBId,
      operationRecordId: 'test_vehicle_operation_incident_resolved',
      expenseType: 'cleaning_invoice',
      vendorName: `${TEST_MARK} Cabin Parts Center`,
      invoiceNo: 'TEST-INV-004',
      payableAmount: 48_000,
      taxAmount: 2_880,
      payeeAccountName: `${TEST_MARK} Cabin Parts Center`,
      payeeAccountNo: '622202600000000203',
      payeeBankName: `${TEST_MARK} Parts Settlement Bank`,
      plannedPayAt: date('2026-05-13T14:00:00.000Z'),
      settlementRemark: `${TEST_MARK} paid through archived manual callback sample`,
      attachments: json([testUrl('aftersale/vendor-settlement-paid.pdf')]),
      paidAmount: 48_000,
      paymentMethod: 'bank_transfer',
      paymentReferenceNo: 'TEST-VENDOR-PAY-003',
      paymentProofAttachments: json([testUrl('aftersale/vendor-payment-proof-003.jpg')]),
      paymentRemark: `${TEST_MARK} payment proof archived`,
      paidAt: date('2026-05-13T14:20:00.000Z'),
      paidById: accounts.financeAdminId,
      status: 'paid',
      settledAt: date('2026-05-13T14:20:00.000Z'),
      operatedAt: date('2026-05-13T14:20:00.000Z'),
      operatedById: accounts.financeAdminId,
      createdAt: date('2026-05-13T14:00:00.000Z')
    }
  ] as const

  for (const settlement of vendorSettlements) {
    await prisma.orderIncidentVendorSettlementLedger.upsert({
      where: { id: settlement.id },
      update: settlement,
      create: settlement
    })
  }

  const channelCallbackJobs = [
    {
      jobNo: 'TEST-CALLBACK-JOB-001',
      businessType: 'insurance_claim',
      channel: 'test_claim_channel',
      channelTransactionNo: 'TEST-CLAIM-CB-001',
      signatureStatus: 'verified',
      processingStatus: 'retry_scheduled',
      relatedType: 'order_incident_resolution_ledger',
      relatedId: 'test_incident_resolution_draft',
      idempotencyKey: 'insurance_claim:test_claim_channel:TEST-CLAIM-CB-001',
      requestPayload: json({
        channel: 'test_claim_channel',
        channelTransactionNo: 'TEST-CLAIM-CB-001',
        providerClaimNo: 'TEST-CLAIM-NO-001',
        claimStatus: 'submitted',
        approvedClaimAmount: 0
      }),
      responsePayload: Prisma.JsonNull,
      errorMessage: `${TEST_MARK} insurer callback pending acknowledgment`,
      retryCount: 1,
      nextRetryAt: date('2026-05-19T13:00:00.000Z'),
      processedAt: null
    },
    {
      jobNo: 'TEST-CALLBACK-JOB-002',
      businessType: 'insurance_claim',
      channel: 'test_claim_channel',
      channelTransactionNo: 'TEST-CLAIM-CB-002',
      signatureStatus: 'verified',
      processingStatus: 'processed',
      relatedType: 'order_incident_resolution_ledger',
      relatedId: 'test_incident_resolution_confirmed',
      idempotencyKey: 'insurance_claim:test_claim_channel:TEST-CLAIM-CB-002',
      requestPayload: json({
        channel: 'test_claim_channel',
        channelTransactionNo: 'TEST-CLAIM-CB-002',
        providerClaimNo: 'TEST-CLAIM-NO-002',
        claimStatus: 'approved',
        approvedClaimAmount: 520
      }),
      responsePayload: json({
        resolutionId: 'test_incident_resolution_confirmed',
        claimStatus: 'approved'
      }),
      errorMessage: null,
      retryCount: 0,
      nextRetryAt: null,
      processedAt: date('2026-05-19T12:45:00.000Z')
    },
    {
      jobNo: 'TEST-CALLBACK-JOB-003',
      businessType: 'vendor_payment',
      channel: 'bank_channel',
      channelTransactionNo: 'TEST-VENDOR-CB-002',
      signatureStatus: 'verified',
      processingStatus: 'retry_scheduled',
      relatedType: 'order_incident_vendor_settlement_ledger',
      relatedId: 'test_incident_vendor_settlement_confirmed',
      idempotencyKey: 'vendor_payment:bank_channel:TEST-VENDOR-CB-002',
      requestPayload: json({
        channel: 'bank_channel',
        channelTransactionNo: 'TEST-VENDOR-CB-002',
        paidAmount: 325,
        paymentMethod: 'bank_transfer',
        paymentReferenceNo: 'TEST-VENDOR-PAY-002',
        paymentProofAttachments: [testUrl('aftersale/vendor-payment-proof-002.jpg')],
        paymentRemark: `${TEST_MARK} awaiting callback retry`
      }),
      responsePayload: Prisma.JsonNull,
      errorMessage: `${TEST_MARK} bank callback timeout, retry scheduled`,
      retryCount: 1,
      nextRetryAt: date('2026-05-20T16:00:00.000Z'),
      processedAt: null
    },
    {
      jobNo: 'TEST-CALLBACK-JOB-004',
      businessType: 'vendor_payment',
      channel: 'bank_channel',
      channelTransactionNo: 'TEST-VENDOR-CB-003',
      signatureStatus: 'verified',
      processingStatus: 'processed',
      relatedType: 'order_incident_vendor_settlement_ledger',
      relatedId: 'test_incident_vendor_settlement_paid',
      idempotencyKey: 'vendor_payment:bank_channel:TEST-VENDOR-CB-003',
      requestPayload: json({
        channel: 'bank_channel',
        channelTransactionNo: 'TEST-VENDOR-CB-003',
        paidAmount: 480,
        paymentMethod: 'bank_transfer',
        paymentReferenceNo: 'TEST-VENDOR-PAY-003',
        paymentProofAttachments: [testUrl('aftersale/vendor-payment-proof-003.jpg')],
        paymentRemark: `${TEST_MARK} vendor payment callback archived`
      }),
      responsePayload: json({
        settlementId: 'test_incident_vendor_settlement_paid',
        status: 'paid',
        idempotentReplay: false
      }),
      errorMessage: null,
      retryCount: 0,
      nextRetryAt: null,
      processedAt: date('2026-05-13T14:25:00.000Z')
    }
  ] as const

  for (const job of channelCallbackJobs) {
    await prisma.channelCallbackJob.upsert({
      where: { idempotencyKey: job.idempotencyKey },
      update: job,
      create: job
    })
  }

  const aftersalePostings = [
    {
      postingNo: 'TEST-POSTING-006',
      postingType: 'insurance_claim',
      direction: 'inbound',
      status: 'posted',
      amount: 52_000,
      accountId: accounts.rentalUserAId,
      orderId: orders.inUseOrderId,
      orderNo: 'TEST-ORDER-006',
      relatedType: 'order_incident_resolution_ledger',
      relatedId: 'test_incident_resolution_confirmed',
      channel: 'test_claim_channel',
      channelTransactionNo: 'TEST-CLAIM-CB-002',
      idempotencyKey: 'insurance_claim:test_claim_channel:TEST-CLAIM-CB-002',
      description: `${TEST_MARK} insurance claim callback posting`,
      callbackPayload: json({
        providerClaimNo: 'TEST-CLAIM-NO-002',
        claimStatus: 'approved'
      }),
      metadata: json({
        resolutionNo: 'TEST-RES-002',
        source: 'manual_verification_seed'
      })
    },
    {
      postingNo: 'TEST-POSTING-007',
      postingType: 'vendor_payment',
      direction: 'outbound',
      status: 'posted',
      amount: 48_000,
      accountId: accounts.rentalUserBId,
      orderId: orders.completedOrderId,
      orderNo: 'TEST-ORDER-007',
      relatedType: 'order_incident_vendor_settlement_ledger',
      relatedId: 'test_incident_vendor_settlement_paid',
      channel: 'bank_channel',
      channelTransactionNo: 'TEST-VENDOR-CB-003',
      idempotencyKey: 'vendor_payment:bank_channel:TEST-VENDOR-CB-003',
      description: `${TEST_MARK} vendor payment callback posting`,
      callbackPayload: json({
        paymentReferenceNo: 'TEST-VENDOR-PAY-003'
      }),
      metadata: json({
        settlementNo: 'TEST-VS-003',
        source: 'manual_verification_seed'
      })
    }
  ] as const

  for (const posting of aftersalePostings) {
    await prisma.financialPostingLedger.upsert({
      where: { postingNo: posting.postingNo },
      update: posting,
      create: posting
    })
  }
}

async function seedHostingOperationalData(
  prisma: PrismaClient,
  base: ManualSeedBaseContext,
  accounts: ManualSeedAccounts,
  resources: ManualSeedResources,
  orders: ManualSeedOrders
) {
  const purchaseApplications = [
    {
      id: 'test_hosting_purchase_pending',
      applicationNo: 'TEST-HPA-001',
      accountId: accounts.rentalUserAId,
      modelId: 'hosting_model_v90',
      source: 'miniprogram',
      contactName: `${TEST_MARK} Purchase Pending`,
      contactPhone: '13800010001',
      city: 'Hangzhou',
      purchaseMethod: 'full_payment',
      budget: 328_000_00,
      remark: `${TEST_MARK} pending hosting purchase review`,
      status: 'pending',
      reviewRemark: null,
      reviewedAt: null,
      reviewedById: null
    },
    {
      id: 'test_hosting_purchase_approved',
      applicationNo: 'TEST-HPA-002',
      accountId: accounts.investorUserId,
      modelId: 'hosting_model_euro_c',
      source: 'pc_admin',
      contactName: `${TEST_MARK} Purchase Approved`,
      contactPhone: '13800010004',
      city: 'Shanghai',
      purchaseMethod: 'loan',
      budget: 368_000_00,
      remark: `${TEST_MARK} approved hosting purchase sample`,
      status: 'approved',
      reviewRemark: `${TEST_MARK} approved for onboarding`,
      reviewedAt: date('2026-05-14T10:00:00.000Z'),
      reviewedById: base.pcAdminId
    },
    {
      id: 'test_hosting_purchase_rejected',
      applicationNo: 'TEST-HPA-003',
      accountId: accounts.communityUserId,
      modelId: 'hosting_model_v90',
      source: 'miniprogram',
      contactName: `${TEST_MARK} Purchase Rejected`,
      contactPhone: '13800010003',
      city: 'Nanjing',
      purchaseMethod: 'lease',
      budget: 260_000_00,
      remark: `${TEST_MARK} rejected purchase sample`,
      status: 'rejected',
      reviewRemark: `${TEST_MARK} budget and plan mismatch`,
      reviewedAt: date('2026-05-15T11:00:00.000Z'),
      reviewedById: base.pcAdminId
    }
  ] as const

  for (const application of purchaseApplications) {
    await prisma.hostingPurchaseApplication.upsert({
      where: { id: application.id },
      update: application,
      create: application
    })
  }

  await prisma.hostingVehicleBinding.upsert({
    where: { id: 'test_hosting_binding_hosted_001' },
    update: {
      accountId: accounts.investorUserId,
      vehicleId: resources.hostedVehicleId,
      status: 'active',
      sourceType: 'manual_seed',
      plateNumber: 'TEST-HOST-001',
      location: `${TEST_MARK} Qiandao Lake Store`,
      insuranceStatus: `${TEST_MARK} valid to 2026-12-31`,
      nextMaintenanceAt: date('2026-08-10T00:00:00.000Z'),
      contractNo: 'TEST-HOST-CONTRACT-001',
      contractStatus: 'active',
      contractSignedAt: date('2026-05-14T14:00:00.000Z'),
      contractStartDate: date('2026-05-15T00:00:00.000Z'),
      contractEndDate: date('2027-05-14T23:59:59.000Z'),
      contractFileUrl: testUrl('hosting/contract-001.pdf'),
      signatureAssetUrl: testUrl('hosting/contract-001-signature.png'),
      revenueSharePercent: 70
    },
    create: {
      id: 'test_hosting_binding_hosted_001',
      accountId: accounts.investorUserId,
      vehicleId: resources.hostedVehicleId,
      status: 'active',
      sourceType: 'manual_seed',
      plateNumber: 'TEST-HOST-001',
      location: `${TEST_MARK} Qiandao Lake Store`,
      insuranceStatus: `${TEST_MARK} valid to 2026-12-31`,
      nextMaintenanceAt: date('2026-08-10T00:00:00.000Z'),
      contractNo: 'TEST-HOST-CONTRACT-001',
      contractStatus: 'active',
      contractSignedAt: date('2026-05-14T14:00:00.000Z'),
      contractStartDate: date('2026-05-15T00:00:00.000Z'),
      contractEndDate: date('2027-05-14T23:59:59.000Z'),
      contractFileUrl: testUrl('hosting/contract-001.pdf'),
      signatureAssetUrl: testUrl('hosting/contract-001-signature.png'),
      revenueSharePercent: 70
    }
  })

  const ownerCarApplications = [
    {
      id: 'test_owner_car_application_pending',
      applicationNo: 'TEST-HOC-001',
      accountId: accounts.rentalUserAId,
      ownerName: `${TEST_MARK} Owner Pending`,
      phone: '13800010001',
      cityId: '330100',
      storeId: 'store_hz_001',
      licenseImage: testUrl('hosting/owner-pending-license.jpg'),
      photos: json([testUrl('hosting/owner-pending-photo-1.jpg')]),
      status: 'pending',
      reviewRemark: null,
      reviewedAt: null,
      reviewedById: null,
      assetStatus: 'pending',
      vin: null,
      vehicleId: null,
      bindingId: null,
      contractNo: null,
      contractFileUrl: null,
      signatureAssetUrl: null,
      onboardedAt: null,
      assetSnapshot: jsonNull
    },
    {
      id: 'test_owner_car_application_verify_pending',
      applicationNo: 'TEST-HOC-002',
      accountId: accounts.rentalUserBId,
      ownerName: `${TEST_MARK} Owner Verify Pending`,
      phone: '13800010002',
      cityId: '330100',
      storeId: 'store_hz_002',
      licenseImage: testUrl('hosting/owner-verify-license.jpg'),
      photos: json([testUrl('hosting/owner-verify-photo-1.jpg')]),
      status: 'verify_pending',
      reviewRemark: `${TEST_MARK} documents approved, waiting for on-site verification`,
      reviewedAt: date('2026-05-16T10:00:00.000Z'),
      reviewedById: base.pcAdminId,
      assetStatus: 'pending',
      vin: 'TESTOWNERVERIFYVIN20260517',
      vehicleId: null,
      bindingId: null,
      contractNo: null,
      contractFileUrl: null,
      signatureAssetUrl: null,
      onboardedAt: null,
      assetSnapshot: json({
        model: 'Maxus V90',
        seats: 6,
        source: TEST_MARK
      })
    },
    {
      id: 'test_owner_car_application_verified',
      applicationNo: 'TEST-HOC-003',
      accountId: accounts.investorUserId,
      ownerName: `${TEST_MARK} Owner Verified`,
      phone: '13800010004',
      cityId: '330100',
      storeId: 'store_hz_002',
      licenseImage: testUrl('hosting/owner-verified-license.jpg'),
      photos: json([testUrl('hosting/owner-verified-photo-1.jpg')]),
      status: 'verified',
      reviewRemark: `${TEST_MARK} onboarding completed`,
      reviewedAt: date('2026-05-17T11:00:00.000Z'),
      reviewedById: base.pcAdminId,
      assetStatus: 'onboarded',
      vin: 'TESTHOSTVIN20260517001',
      vehicleId: resources.hostedVehicleId,
      bindingId: 'test_hosting_binding_hosted_001',
      contractNo: 'TEST-HOST-CONTRACT-001',
      contractFileUrl: testUrl('hosting/contract-001.pdf'),
      signatureAssetUrl: testUrl('hosting/contract-001-signature.png'),
      onboardedAt: date('2026-05-17T14:00:00.000Z'),
      assetSnapshot: json({
        vehicleId: resources.hostedVehicleId,
        storeId: 'store_hz_002',
        status: 'available'
      })
    }
  ] as const

  for (const application of ownerCarApplications) {
    await prisma.hostingOwnerCarApplication.upsert({
      where: { id: application.id },
      update: application,
      create: application
    })
  }

  await prisma.fulfillmentTask.upsert({
    where: { id: 'test_task_hosting_verify' },
    update: {
      taskNo: 'TEST-TASK-014',
      orderId: null,
      hostingOwnerCarApplicationId: 'test_owner_car_application_verify_pending',
      taskType: 'hosting_verify',
      status: 'pending',
      dueAt: date('2026-05-18T10:00:00.000Z'),
      assigneeId: base.mobileAdminId,
      createdById: base.pcAdminId,
      acceptedAt: null,
      startedAt: null,
      completedAt: null,
      cancelledAt: null,
      lastNote: `${TEST_MARK} waiting for field verification`
    },
    create: {
      id: 'test_task_hosting_verify',
      taskNo: 'TEST-TASK-014',
      orderId: null,
      hostingOwnerCarApplicationId: 'test_owner_car_application_verify_pending',
      taskType: 'hosting_verify',
      status: 'pending',
      dueAt: date('2026-05-18T10:00:00.000Z'),
      assigneeId: base.mobileAdminId,
      createdById: base.pcAdminId,
      acceptedAt: null,
      startedAt: null,
      completedAt: null,
      cancelledAt: null,
      lastNote: `${TEST_MARK} waiting for field verification`
    }
  })

  await prisma.fulfillmentTaskLog.upsert({
    where: { id: 'test_task_log_014' },
    update: {
      taskId: 'test_task_hosting_verify',
      action: 'created',
      status: 'pending',
      note: `${TEST_MARK} owner-car verification created`,
      operatorId: base.pcAdminId
    },
    create: {
      id: 'test_task_log_014',
      taskId: 'test_task_hosting_verify',
      action: 'created',
      status: 'pending',
      note: `${TEST_MARK} owner-car verification created`,
      operatorId: base.pcAdminId
    }
  })

  const selfUseRequests = [
    {
      id: 'test_hosting_self_use_pending',
      applicationNo: 'TEST-HSU-001',
      accountId: accounts.investorUserId,
      bindingId: 'test_hosting_binding_hosted_001',
      vehicleId: resources.hostedVehicleId,
      pickupStoreId: 'store_hz_002',
      returnStoreId: 'store_hz_002',
      pickupTime: date('2026-06-10T09:00:00.000Z'),
      returnTime: date('2026-06-12T09:00:00.000Z'),
      insurancePlan: 'basic',
      differentLocation: false,
      serviceFee: 6_000,
      insuranceFee: 4_000,
      crossCityFee: 0,
      totalFee: 10_000,
      status: 'pending',
      reviewRemark: null,
      reviewedAt: null,
      reviewedById: null,
      orderId: null
    },
    {
      id: 'test_hosting_self_use_approved',
      applicationNo: 'TEST-HSU-002',
      accountId: accounts.investorUserId,
      bindingId: 'test_hosting_binding_hosted_001',
      vehicleId: resources.hostedVehicleId,
      pickupStoreId: 'store_hz_002',
      returnStoreId: 'store_hz_002',
      pickupTime: date('2026-06-24T09:00:00.000Z'),
      returnTime: date('2026-06-26T09:00:00.000Z'),
      insurancePlan: 'basic',
      differentLocation: false,
      serviceFee: 10_000,
      insuranceFee: 8_000,
      crossCityFee: 0,
      totalFee: 18_000,
      status: 'approved',
      reviewRemark: `${TEST_MARK} self-use approved and routed to TEST-ORDER-010`,
      reviewedAt: date('2026-05-26T09:30:00.000Z'),
      reviewedById: base.pcAdminId,
      orderId: orders.hostingSelfUseOrderId
    },
    {
      id: 'test_hosting_self_use_rejected',
      applicationNo: 'TEST-HSU-003',
      accountId: accounts.investorUserId,
      bindingId: 'test_hosting_binding_hosted_001',
      vehicleId: resources.hostedVehicleId,
      pickupStoreId: 'store_hz_002',
      returnStoreId: resources.partnerStoreId,
      pickupTime: date('2026-07-03T09:00:00.000Z'),
      returnTime: date('2026-07-06T09:00:00.000Z'),
      insurancePlan: 'premium',
      differentLocation: true,
      serviceFee: 10_000,
      insuranceFee: 12_000,
      crossCityFee: 8_000,
      totalFee: 30_000,
      status: 'rejected',
      reviewRemark: `${TEST_MARK} overlaps with peak holiday dispatch`,
      reviewedAt: date('2026-05-27T11:00:00.000Z'),
      reviewedById: base.pcAdminId,
      orderId: null
    }
  ] as const

  for (const request of selfUseRequests) {
    await prisma.hostingSelfUseRequest.upsert({
      where: { id: request.id },
      update: request,
      create: request
    })
  }
}

async function seedCrowdfundingOperationalData(prisma: PrismaClient, accounts: ManualSeedAccounts) {
  const projects = [
    {
      id: 'test_crowdfunding_project_pending',
      projectNo: 'TEST-CF-001',
      modelId: 'crowd_model_v90_family',
      initiatorId: accounts.investorUserId,
      title: `${TEST_MARK} Pending Crowdfunding Project`,
      description: `${TEST_MARK} pending review sample project`,
      images: json([testUrl('crowdfunding/project-pending-cover.jpg')]),
      totalShares: 10,
      pricePerShare: 3298_00,
      targetAmount: 32980_00,
      soldShares: 0,
      participantCount: 0,
      estimatedMonthlyIncome: 6800_00,
      estimatedAnnualReturn: 12.8,
      durationDays: 365,
      contactName: `${TEST_MARK} Pending Initiator`,
      contactPhone: '13800010004',
      status: 'pending',
      reviewRemark: null,
      reviewedAt: null,
      reviewedById: null,
      startTime: null,
      endTime: null
    },
    {
      id: 'test_crowdfunding_project_rejected',
      projectNo: 'TEST-CF-002',
      modelId: 'crowd_model_v90_family',
      initiatorId: accounts.communityUserId,
      title: `${TEST_MARK} Rejected Crowdfunding Project`,
      description: `${TEST_MARK} rejected review sample project`,
      images: json([testUrl('crowdfunding/project-rejected-cover.jpg')]),
      totalShares: 8,
      pricePerShare: 2800_00,
      targetAmount: 22400_00,
      soldShares: 0,
      participantCount: 0,
      estimatedMonthlyIncome: 5200_00,
      estimatedAnnualReturn: 10.2,
      durationDays: 300,
      contactName: `${TEST_MARK} Rejected Initiator`,
      contactPhone: '13800010003',
      status: 'rejected',
      reviewRemark: `${TEST_MARK} missing supporting documents`,
      reviewedAt: date('2026-05-13T10:30:00.000Z'),
      reviewedById: accounts.financeAdminId,
      startTime: null,
      endTime: null
    },
    {
      id: 'test_crowdfunding_project_funding',
      projectNo: 'TEST-CF-003',
      modelId: 'crowd_model_euroc_tour',
      initiatorId: accounts.investorUserId,
      title: `${TEST_MARK} Funding Crowdfunding Project`,
      description: `${TEST_MARK} active funding sample project`,
      images: json([testUrl('crowdfunding/project-funding-cover.jpg')]),
      totalShares: 12,
      pricePerShare: 3067_00,
      targetAmount: 36804_00,
      soldShares: 4,
      participantCount: 2,
      estimatedMonthlyIncome: 7600_00,
      estimatedAnnualReturn: 13.6,
      durationDays: 365,
      contactName: `${TEST_MARK} Funding Initiator`,
      contactPhone: '13800010004',
      status: 'funding',
      reviewRemark: `${TEST_MARK} launched`,
      reviewedAt: date('2026-05-12T09:00:00.000Z'),
      reviewedById: accounts.financeAdminId,
      startTime: date('2026-05-20T00:00:00.000Z'),
      endTime: date('2026-06-20T23:59:59.000Z')
    },
    {
      id: 'test_crowdfunding_project_success',
      projectNo: 'TEST-CF-004',
      modelId: 'crowd_model_v90_family',
      initiatorId: accounts.investorUserId,
      title: `${TEST_MARK} Success Crowdfunding Project`,
      description: `${TEST_MARK} completed funding sample project`,
      images: json([testUrl('crowdfunding/project-success-cover.jpg')]),
      totalShares: 10,
      pricePerShare: 3298_00,
      targetAmount: 32980_00,
      soldShares: 10,
      participantCount: 3,
      estimatedMonthlyIncome: 6800_00,
      estimatedAnnualReturn: 12.8,
      durationDays: 365,
      contactName: `${TEST_MARK} Success Initiator`,
      contactPhone: '13800010004',
      status: 'success',
      reviewRemark: `${TEST_MARK} fully subscribed`,
      reviewedAt: date('2026-04-18T08:00:00.000Z'),
      reviewedById: accounts.financeAdminId,
      startTime: date('2026-04-01T00:00:00.000Z'),
      endTime: date('2026-04-20T23:59:59.000Z')
    }
  ] as const

  for (const project of projects) {
    await prisma.crowdfundingProject.upsert({
      where: { id: project.id },
      update: project,
      create: project
    })
  }

  const subscriptions = [
    {
      id: 'test_crowdfunding_subscription_001',
      subscriptionNo: 'TEST-CFS-001',
      projectId: 'test_crowdfunding_project_funding',
      accountId: accounts.communityUserId,
      shareCount: 2,
      amount: 6134_00,
      contactName: `${TEST_MARK} Funding Holder A`,
      contactPhone: '13800010003',
      remark: `${TEST_MARK} active funding holder`
    },
    {
      id: 'test_crowdfunding_subscription_002',
      subscriptionNo: 'TEST-CFS-002',
      projectId: 'test_crowdfunding_project_funding',
      accountId: accounts.rentalUserAId,
      shareCount: 2,
      amount: 6134_00,
      contactName: `${TEST_MARK} Funding Holder B`,
      contactPhone: '13800010001',
      remark: `${TEST_MARK} active funding holder`
    },
    {
      id: 'test_crowdfunding_subscription_003',
      subscriptionNo: 'TEST-CFS-003',
      projectId: 'test_crowdfunding_project_success',
      accountId: accounts.investorUserId,
      shareCount: 4,
      amount: 13192_00,
      contactName: `${TEST_MARK} Success Holder A`,
      contactPhone: '13800010004',
      remark: `${TEST_MARK} success holder`
    },
    {
      id: 'test_crowdfunding_subscription_004',
      subscriptionNo: 'TEST-CFS-004',
      projectId: 'test_crowdfunding_project_success',
      accountId: accounts.rentalUserBId,
      shareCount: 3,
      amount: 9894_00,
      contactName: `${TEST_MARK} Success Holder B`,
      contactPhone: '13800010002',
      remark: `${TEST_MARK} success holder`
    },
    {
      id: 'test_crowdfunding_subscription_005',
      subscriptionNo: 'TEST-CFS-005',
      projectId: 'test_crowdfunding_project_success',
      accountId: accounts.communityUserId,
      shareCount: 3,
      amount: 9894_00,
      contactName: `${TEST_MARK} Success Holder C`,
      contactPhone: '13800010003',
      remark: `${TEST_MARK} success holder`
    }
  ] as const

  for (const subscription of subscriptions) {
    await prisma.crowdfundingSubscription.upsert({
      where: { id: subscription.id },
      update: subscription,
      create: subscription
    })
  }

  const shareListings = [
    {
      id: 'test_crowdfunding_listing_open',
      listingNo: 'TEST-CFL-001',
      subscriptionId: 'test_crowdfunding_subscription_004',
      projectId: 'test_crowdfunding_project_success',
      sellerId: accounts.rentalUserBId,
      buyerId: null,
      shares: 1,
      pricePerShare: 3400_00,
      referencePrice: 3298_00,
      totalAmount: 3400_00,
      status: 'listing',
      paymentMethod: null,
      listedAt: date('2026-05-16T10:00:00.000Z'),
      completedAt: null,
      cancelledAt: null
    },
    {
      id: 'test_crowdfunding_listing_completed',
      listingNo: 'TEST-CFL-002',
      subscriptionId: 'test_crowdfunding_subscription_005',
      projectId: 'test_crowdfunding_project_success',
      sellerId: accounts.communityUserId,
      buyerId: accounts.rentalUserAId,
      shares: 1,
      pricePerShare: 3350_00,
      referencePrice: 3298_00,
      totalAmount: 3350_00,
      status: 'completed',
      paymentMethod: 'bank_transfer',
      listedAt: date('2026-05-08T10:00:00.000Z'),
      completedAt: date('2026-05-09T15:00:00.000Z'),
      cancelledAt: null
    },
    {
      id: 'test_crowdfunding_listing_cancelled',
      listingNo: 'TEST-CFL-003',
      subscriptionId: 'test_crowdfunding_subscription_001',
      projectId: 'test_crowdfunding_project_funding',
      sellerId: accounts.communityUserId,
      buyerId: null,
      shares: 1,
      pricePerShare: 3200_00,
      referencePrice: 3067_00,
      totalAmount: 3200_00,
      status: 'cancelled',
      paymentMethod: null,
      listedAt: date('2026-05-21T09:00:00.000Z'),
      completedAt: null,
      cancelledAt: date('2026-05-22T11:00:00.000Z')
    }
  ] as const

  for (const listing of shareListings) {
    await prisma.crowdfundingShareListing.upsert({
      where: { id: listing.id },
      update: listing,
      create: listing
    })
  }

  const incomeRecords = [
    {
      id: 'test_crowdfunding_income_available',
      incomeNo: 'TEST-CFI-001',
      accountId: accounts.investorUserId,
      projectId: 'test_crowdfunding_project_success',
      listingId: null,
      amount: 52_000,
      withdrawnAmount: 0,
      pendingWithdrawalAmount: 0,
      type: 'monthly_dividend',
      status: 'available',
      title: `${TEST_MARK} monthly dividend available`,
      description: `${TEST_MARK} available income sample`
    },
    {
      id: 'test_crowdfunding_income_pending_withdrawal',
      incomeNo: 'TEST-CFI-002',
      accountId: accounts.rentalUserBId,
      projectId: 'test_crowdfunding_project_success',
      listingId: null,
      amount: 36_000,
      withdrawnAmount: 0,
      pendingWithdrawalAmount: 18_000,
      type: 'monthly_dividend',
      status: 'pending_withdrawal',
      title: `${TEST_MARK} income waiting for withdrawal review`,
      description: `${TEST_MARK} pending withdrawal amount sample`
    },
    {
      id: 'test_crowdfunding_income_withdrawn',
      incomeNo: 'TEST-CFI-003',
      accountId: accounts.communityUserId,
      projectId: 'test_crowdfunding_project_success',
      listingId: 'test_crowdfunding_listing_completed',
      amount: 24_000,
      withdrawnAmount: 24_000,
      pendingWithdrawalAmount: 0,
      type: 'share_transfer_income',
      status: 'withdrawn',
      title: `${TEST_MARK} withdrawn share transfer income`,
      description: `${TEST_MARK} withdrawn income sample`
    }
  ] as const

  for (const record of incomeRecords) {
    await prisma.crowdfundingIncomeRecord.upsert({
      where: { id: record.id },
      update: record,
      create: record
    })
  }

  await prisma.crowdfundingIncomeWithdrawal.upsert({
    where: { id: 'test_crowdfunding_income_withdrawal_pending' },
    update: {
      withdrawalNo: 'TEST-CFW-001',
      accountId: accounts.rentalUserBId,
      amount: 18_000,
      method: 'bank',
      accountInfo: 'bank-test-rental-b',
      status: 'pending'
    },
    create: {
      id: 'test_crowdfunding_income_withdrawal_pending',
      withdrawalNo: 'TEST-CFW-001',
      accountId: accounts.rentalUserBId,
      amount: 18_000,
      method: 'bank',
      accountInfo: 'bank-test-rental-b',
      status: 'pending'
    }
  })

  await prisma.crowdfundingSelfUseBooking.upsert({
    where: { id: 'test_crowdfunding_self_use_booking_pending' },
    update: {
      bookingNo: 'TEST-CFSU-001',
      accountId: accounts.investorUserId,
      projectId: 'test_crowdfunding_project_success',
      shareId: 'test_crowdfunding_subscription_003',
      storeId: 'store_hz_001',
      startDate: date('2026-07-05T00:00:00.000Z'),
      endDate: date('2026-07-08T00:00:00.000Z'),
      days: 3,
      purpose: `${TEST_MARK} investor self-use booking sample`,
      status: 'pending'
    },
    create: {
      id: 'test_crowdfunding_self_use_booking_pending',
      bookingNo: 'TEST-CFSU-001',
      accountId: accounts.investorUserId,
      projectId: 'test_crowdfunding_project_success',
      shareId: 'test_crowdfunding_subscription_003',
      storeId: 'store_hz_001',
      startDate: date('2026-07-05T00:00:00.000Z'),
      endDate: date('2026-07-08T00:00:00.000Z'),
      days: 3,
      purpose: `${TEST_MARK} investor self-use booking sample`,
      status: 'pending'
    }
  })
}

async function seedCampsiteAndTourOperationalData(prisma: PrismaClient, accounts: ManualSeedAccounts) {
  const campsiteBookings = [
    {
      id: 'test_campsite_booking_paid',
      orderNo: 'TEST-CAMP-ORDER-001',
      campsiteId: 'campsite_001',
      siteTypeId: 'campsite_site_001',
      accountId: accounts.rentalUserAId,
      checkInDate: date('2026-06-08T00:00:00.000Z'),
      checkOutDate: date('2026-06-10T00:00:00.000Z'),
      guests: 2,
      contactName: `${TEST_MARK} Campsite Paid`,
      contactPhone: '13800010001',
      remark: `${TEST_MARK} paid campsite booking sample`,
      couponId: null,
      contactId: null,
      insurancePlanId: 'test-campsite-basic',
      insurancePlanName: '测试营地基础险',
      additionalServices: json([
        { id: 'bbq', name: '营地BBQ套餐', quantity: 1, perPerson: false, price: 50 }
      ]),
      nights: 2,
      siteFee: 798_00,
      cleaningFee: 80_00,
      insuranceFee: 20_00,
      servicesFee: 50_00,
      couponDiscount: 0,
      totalAmount: 948_00,
      actualAmount: 948_00,
      status: 'paid',
      paymentDeadline: date('2026-06-07T23:59:59.000Z'),
      cancelledAt: null
    },
    {
      id: 'test_campsite_booking_pending',
      orderNo: 'TEST-CAMP-ORDER-002',
      campsiteId: 'campsite_002',
      siteTypeId: 'campsite_site_003',
      accountId: accounts.rentalUserBId,
      checkInDate: date('2026-06-21T00:00:00.000Z'),
      checkOutDate: date('2026-06-23T00:00:00.000Z'),
      guests: 4,
      contactName: `${TEST_MARK} Campsite Pending`,
      contactPhone: '13800010002',
      remark: `${TEST_MARK} pending campsite payment sample`,
      couponId: null,
      contactId: null,
      insurancePlanId: null,
      insurancePlanName: null,
      additionalServices: json([]),
      nights: 2,
      siteFee: 640_00,
      cleaningFee: 60_00,
      insuranceFee: 0,
      servicesFee: 0,
      couponDiscount: 0,
      totalAmount: 700_00,
      actualAmount: 700_00,
      status: 'pending_payment',
      paymentDeadline: date('2026-06-20T23:59:59.000Z'),
      cancelledAt: null
    },
    {
      id: 'test_campsite_booking_confirmed',
      orderNo: 'TEST-CAMP-ORDER-003',
      campsiteId: 'campsite_001',
      siteTypeId: 'campsite_site_002',
      accountId: accounts.communityUserId,
      checkInDate: date('2026-06-24T00:00:00.000Z'),
      checkOutDate: date('2026-06-26T00:00:00.000Z'),
      guests: 3,
      contactName: `${TEST_MARK} Campsite Confirmed`,
      contactPhone: '13800010003',
      remark: `${TEST_MARK} confirmed campsite booking sample`,
      couponId: null,
      contactId: null,
      insurancePlanId: null,
      insurancePlanName: null,
      additionalServices: json([]),
      nights: 2,
      siteFee: 840_00,
      cleaningFee: 80_00,
      insuranceFee: 0,
      servicesFee: 0,
      couponDiscount: 0,
      totalAmount: 920_00,
      actualAmount: 920_00,
      status: 'confirmed',
      paymentDeadline: date('2026-06-23T23:59:59.000Z'),
      cancelledAt: null
    },
    {
      id: 'test_campsite_booking_checked_in',
      orderNo: 'TEST-CAMP-ORDER-004',
      campsiteId: 'campsite_002',
      siteTypeId: 'campsite_site_003',
      accountId: accounts.rentalUserAId,
      checkInDate: date('2026-06-27T00:00:00.000Z'),
      checkOutDate: date('2026-06-29T00:00:00.000Z'),
      guests: 2,
      contactName: `${TEST_MARK} Campsite Checked In`,
      contactPhone: '13800010004',
      remark: `${TEST_MARK} checked-in campsite booking sample`,
      couponId: null,
      contactId: null,
      insurancePlanId: null,
      insurancePlanName: null,
      additionalServices: json([
        { id: 'firewood_bundle', name: '营地木柴补给', quantity: 1, perPerson: false, price: 30 }
      ]),
      nights: 2,
      siteFee: 640_00,
      cleaningFee: 60_00,
      insuranceFee: 0,
      servicesFee: 30_00,
      couponDiscount: 0,
      totalAmount: 730_00,
      actualAmount: 730_00,
      status: 'checked_in',
      paymentDeadline: date('2026-06-26T23:59:59.000Z'),
      cancelledAt: null
    },
    {
      id: 'test_campsite_booking_checked_out',
      orderNo: 'TEST-CAMP-ORDER-005',
      campsiteId: 'campsite_001',
      siteTypeId: 'campsite_site_001',
      accountId: accounts.rentalUserBId,
      checkInDate: date('2026-07-01T00:00:00.000Z'),
      checkOutDate: date('2026-07-03T00:00:00.000Z'),
      guests: 4,
      contactName: `${TEST_MARK} Campsite Checked Out`,
      contactPhone: '13800010005',
      remark: `${TEST_MARK} checked-out campsite booking sample`,
      couponId: null,
      contactId: null,
      insurancePlanId: 'test-campsite-basic',
      insurancePlanName: '测试营地基础险',
      additionalServices: json([
        { id: 'bbq', name: '营地BBQ套餐', quantity: 1, perPerson: false, price: 50 }
      ]),
      nights: 2,
      siteFee: 798_00,
      cleaningFee: 80_00,
      insuranceFee: 20_00,
      servicesFee: 50_00,
      couponDiscount: 0,
      totalAmount: 948_00,
      actualAmount: 948_00,
      status: 'checked_out',
      paymentDeadline: date('2026-06-30T23:59:59.000Z'),
      cancelledAt: null
    },
    {
      id: 'test_campsite_booking_completed',
      orderNo: 'TEST-CAMP-ORDER-006',
      campsiteId: 'campsite_002',
      siteTypeId: 'campsite_site_003',
      accountId: accounts.communityUserId,
      checkInDate: date('2026-07-05T00:00:00.000Z'),
      checkOutDate: date('2026-07-07T00:00:00.000Z'),
      guests: 2,
      contactName: `${TEST_MARK} Campsite Completed`,
      contactPhone: '13800010006',
      remark: `${TEST_MARK} completed campsite booking sample`,
      couponId: null,
      contactId: null,
      insurancePlanId: null,
      insurancePlanName: null,
      additionalServices: json([]),
      nights: 2,
      siteFee: 640_00,
      cleaningFee: 60_00,
      insuranceFee: 0,
      servicesFee: 0,
      couponDiscount: 0,
      totalAmount: 700_00,
      actualAmount: 700_00,
      status: 'completed',
      paymentDeadline: date('2026-07-04T23:59:59.000Z'),
      cancelledAt: null
    }
  ] as const

  for (const booking of campsiteBookings) {
    await prisma.campsiteBooking.upsert({
      where: { id: booking.id },
      update: booking,
      create: booking
    })
  }

  const campsitePayments = [
    {
      id: 'test_campsite_payment_paid',
      paymentNo: 'TEST-CAMP-PAY-001',
      bookingId: 'test_campsite_booking_paid',
      orderNo: 'TEST-CAMP-ORDER-001',
      paymentMethod: 'wechat',
      amount: 948_00,
      status: 'success',
      paymentParams: json({ channelTradeNo: 'WXCAMP0001' }),
      paidAt: date('2026-06-07T20:00:00.000Z')
    },
    {
      id: 'test_campsite_payment_confirmed',
      paymentNo: 'TEST-CAMP-PAY-003',
      bookingId: 'test_campsite_booking_confirmed',
      orderNo: 'TEST-CAMP-ORDER-003',
      paymentMethod: 'wechat',
      amount: 920_00,
      status: 'success',
      paymentParams: json({ channelTradeNo: 'WXCAMP0003' }),
      paidAt: date('2026-06-23T20:00:00.000Z')
    },
    {
      id: 'test_campsite_payment_checked_in',
      paymentNo: 'TEST-CAMP-PAY-004',
      bookingId: 'test_campsite_booking_checked_in',
      orderNo: 'TEST-CAMP-ORDER-004',
      paymentMethod: 'wechat',
      amount: 730_00,
      status: 'success',
      paymentParams: json({ channelTradeNo: 'WXCAMP0004' }),
      paidAt: date('2026-06-26T20:00:00.000Z')
    },
    {
      id: 'test_campsite_payment_checked_out',
      paymentNo: 'TEST-CAMP-PAY-005',
      bookingId: 'test_campsite_booking_checked_out',
      orderNo: 'TEST-CAMP-ORDER-005',
      paymentMethod: 'wechat',
      amount: 948_00,
      status: 'success',
      paymentParams: json({ channelTradeNo: 'WXCAMP0005' }),
      paidAt: date('2026-06-30T20:00:00.000Z')
    },
    {
      id: 'test_campsite_payment_completed',
      paymentNo: 'TEST-CAMP-PAY-006',
      bookingId: 'test_campsite_booking_completed',
      orderNo: 'TEST-CAMP-ORDER-006',
      paymentMethod: 'wechat',
      amount: 700_00,
      status: 'success',
      paymentParams: json({ channelTradeNo: 'WXCAMP0006' }),
      paidAt: date('2026-07-04T20:00:00.000Z')
    }
  ] as const

  for (const payment of campsitePayments) {
    const { id, ...paymentData } = payment
    await prisma.campsiteBookingPayment.upsert({
      where: { id },
      update: paymentData,
      create: payment
    })
  }

  await prisma.campsiteBookingRefund.upsert({
    where: { id: 'test_campsite_refund_pending' },
    update: {
      refundNo: 'TEST-CAMP-REFUND-001',
      bookingId: 'test_campsite_booking_paid',
      orderNo: 'TEST-CAMP-ORDER-001',
      paymentId: 'test_campsite_payment_paid',
      paymentNo: 'TEST-CAMP-PAY-001',
      accountId: accounts.rentalUserAId,
      amount: 948_00,
      reason: `${TEST_MARK} weather cancellation sample`,
      status: 'pending',
      reviewRemark: null,
      reviewedAt: null,
      reviewedById: null
    },
    create: {
      id: 'test_campsite_refund_pending',
      refundNo: 'TEST-CAMP-REFUND-001',
      bookingId: 'test_campsite_booking_paid',
      orderNo: 'TEST-CAMP-ORDER-001',
      paymentId: 'test_campsite_payment_paid',
      paymentNo: 'TEST-CAMP-PAY-001',
      accountId: accounts.rentalUserAId,
      amount: 948_00,
      reason: `${TEST_MARK} weather cancellation sample`,
      status: 'pending',
      reviewRemark: null,
      reviewedAt: null,
      reviewedById: null
    }
  })

  const tourBatches = [
    {
      id: 'test_tour_batch_confirmed',
      tourId: 'tour_001',
      departureDate: date('2026-07-16T09:00:00.000Z'),
      status: 'confirmed',
      currentPeople: 8,
      maxPeople: 12
    },
    {
      id: 'test_tour_batch_departed',
      tourId: 'tour_002',
      departureDate: date('2026-07-20T09:00:00.000Z'),
      status: 'departed',
      currentPeople: 9,
      maxPeople: 10
    },
    {
      id: 'test_tour_batch_completed',
      tourId: 'tour_001',
      departureDate: date('2026-07-24T09:00:00.000Z'),
      status: 'completed',
      currentPeople: 10,
      maxPeople: 12
    }
  ] as const

  for (const batch of tourBatches) {
    const { id, ...batchData } = batch
    await prisma.tourBatch.upsert({
      where: { id },
      update: batchData,
      create: batch
    })
  }

  const tourBookings = [
    {
      id: 'test_tour_booking_paid',
      orderNo: 'TEST-TOUR-ORDER-001',
      tourId: 'tour_001',
      batchId: 'tour_batch_001',
      accountId: accounts.communityUserId,
      adults: 2,
      children: 0,
      guests: 2,
      contactName: `${TEST_MARK} Tour Paid`,
      contactPhone: '13800010003',
      idCard: 'TESTIDTOUR00000001',
      emergencyContact: `${TEST_MARK} Tour Emergency A`,
      emergencyPhone: '13900020001',
      remark: `${TEST_MARK} paid tour booking sample`,
      couponId: null,
      contactId: null,
      insurancePlanId: 'test-tour-basic',
      insurancePlanName: '测试旅游基础险',
      additionalServices: json([
        { id: 'equipment_pack', name: '随车装备包', quantity: 1, perPerson: false, price: 120 }
      ]),
      adultFee: 9960_00,
      childFee: 0,
      insuranceFee: 80_00,
      servicesFee: 120_00,
      couponDiscount: 0,
      totalAmount: 10160_00,
      actualAmount: 10160_00,
      status: 'paid',
      paymentDeadline: date('2026-06-15T23:59:59.000Z'),
      cancelledAt: null
    },
    {
      id: 'test_tour_booking_pending',
      orderNo: 'TEST-TOUR-ORDER-002',
      tourId: 'tour_002',
      batchId: 'tour_batch_003',
      accountId: accounts.rentalUserAId,
      adults: 2,
      children: 1,
      guests: 3,
      contactName: `${TEST_MARK} Tour Pending`,
      contactPhone: '13800010001',
      idCard: 'TESTIDTOUR00000002',
      emergencyContact: `${TEST_MARK} Tour Emergency B`,
      emergencyPhone: '13900020002',
      remark: `${TEST_MARK} pending tour payment sample`,
      couponId: null,
      contactId: null,
      insurancePlanId: null,
      insurancePlanName: null,
      additionalServices: json([]),
      adultFee: 8560_00,
      childFee: 2180_00,
      insuranceFee: 0,
      servicesFee: 0,
      couponDiscount: 0,
      totalAmount: 10740_00,
      actualAmount: 10740_00,
      status: 'pending_payment',
      paymentDeadline: date('2026-06-19T23:59:59.000Z'),
      cancelledAt: null
    },
    {
      id: 'test_tour_booking_cancelled',
      orderNo: 'TEST-TOUR-ORDER-003',
      tourId: 'tour_002',
      batchId: 'tour_batch_004',
      accountId: accounts.rentalUserBId,
      adults: 1,
      children: 0,
      guests: 1,
      contactName: `${TEST_MARK} Tour Cancelled`,
      contactPhone: '13800010002',
      idCard: 'TESTIDTOUR00000003',
      emergencyContact: `${TEST_MARK} Tour Emergency C`,
      emergencyPhone: '13900020003',
      remark: `${TEST_MARK} cancelled tour booking sample`,
      couponId: null,
      contactId: null,
      insurancePlanId: null,
      insurancePlanName: null,
      additionalServices: json([]),
      adultFee: 4280_00,
      childFee: 0,
      insuranceFee: 0,
      servicesFee: 0,
      couponDiscount: 0,
      totalAmount: 4280_00,
      actualAmount: 4280_00,
      status: 'cancelled',
      paymentDeadline: date('2026-06-30T23:59:59.000Z'),
      cancelledAt: date('2026-06-01T10:00:00.000Z')
    },
    {
      id: 'test_tour_booking_confirmed',
      orderNo: 'TEST-TOUR-ORDER-004',
      tourId: 'tour_001',
      batchId: 'test_tour_batch_confirmed',
      accountId: accounts.rentalUserAId,
      adults: 2,
      children: 0,
      guests: 2,
      contactName: `${TEST_MARK} Tour Confirmed`,
      contactPhone: '13800010004',
      idCard: 'TESTIDTOUR00000004',
      emergencyContact: `${TEST_MARK} Tour Emergency D`,
      emergencyPhone: '13900020004',
      remark: `${TEST_MARK} confirmed tour booking sample`,
      couponId: null,
      contactId: null,
      insurancePlanId: null,
      insurancePlanName: null,
      additionalServices: json([]),
      adultFee: 9960_00,
      childFee: 0,
      insuranceFee: 80_00,
      servicesFee: 0,
      couponDiscount: 0,
      totalAmount: 10040_00,
      actualAmount: 10040_00,
      status: 'confirmed',
      paymentDeadline: date('2026-07-15T23:59:59.000Z'),
      cancelledAt: null
    },
    {
      id: 'test_tour_booking_departed',
      orderNo: 'TEST-TOUR-ORDER-005',
      tourId: 'tour_002',
      batchId: 'test_tour_batch_departed',
      accountId: accounts.rentalUserBId,
      adults: 2,
      children: 1,
      guests: 3,
      contactName: `${TEST_MARK} Tour Departed`,
      contactPhone: '13800010005',
      idCard: 'TESTIDTOUR00000005',
      emergencyContact: `${TEST_MARK} Tour Emergency E`,
      emergencyPhone: '13900020005',
      remark: `${TEST_MARK} departed tour booking sample`,
      couponId: null,
      contactId: null,
      insurancePlanId: 'test-tour-basic',
      insurancePlanName: '测试旅游基础险',
      additionalServices: json([
        { id: 'equipment_pack', name: '随车装备包', quantity: 1, perPerson: false, price: 120 }
      ]),
      adultFee: 8560_00,
      childFee: 2180_00,
      insuranceFee: 0,
      servicesFee: 120_00,
      couponDiscount: 0,
      totalAmount: 10860_00,
      actualAmount: 10860_00,
      status: 'departed',
      paymentDeadline: date('2026-07-19T23:59:59.000Z'),
      cancelledAt: null
    },
    {
      id: 'test_tour_booking_completed',
      orderNo: 'TEST-TOUR-ORDER-006',
      tourId: 'tour_001',
      batchId: 'test_tour_batch_completed',
      accountId: accounts.communityUserId,
      adults: 1,
      children: 1,
      guests: 2,
      contactName: `${TEST_MARK} Tour Completed`,
      contactPhone: '13800010006',
      idCard: 'TESTIDTOUR00000006',
      emergencyContact: `${TEST_MARK} Tour Emergency F`,
      emergencyPhone: '13900020006',
      remark: `${TEST_MARK} completed tour booking sample`,
      couponId: null,
      contactId: null,
      insurancePlanId: null,
      insurancePlanName: null,
      additionalServices: json([]),
      adultFee: 4980_00,
      childFee: 2490_00,
      insuranceFee: 80_00,
      servicesFee: 0,
      couponDiscount: 0,
      totalAmount: 7550_00,
      actualAmount: 7550_00,
      status: 'completed',
      paymentDeadline: date('2026-07-23T23:59:59.000Z'),
      cancelledAt: null
    }
  ] as const

  for (const booking of tourBookings) {
    await prisma.tourBooking.upsert({
      where: { id: booking.id },
      update: booking,
      create: booking
    })
  }

  const tourPayments = [
    {
      id: 'test_tour_payment_paid',
      paymentNo: 'TEST-TOUR-PAY-001',
      bookingId: 'test_tour_booking_paid',
      orderNo: 'TEST-TOUR-ORDER-001',
      paymentMethod: 'wechat',
      amount: 10160_00,
      status: 'success',
      paymentParams: json({ channelTradeNo: 'WXTOUR0001' }),
      paidAt: date('2026-06-14T18:00:00.000Z')
    },
    {
      id: 'test_tour_payment_confirmed',
      paymentNo: 'TEST-TOUR-PAY-004',
      bookingId: 'test_tour_booking_confirmed',
      orderNo: 'TEST-TOUR-ORDER-004',
      paymentMethod: 'wechat',
      amount: 10040_00,
      status: 'success',
      paymentParams: json({ channelTradeNo: 'WXTOUR0004' }),
      paidAt: date('2026-07-15T18:00:00.000Z')
    },
    {
      id: 'test_tour_payment_departed',
      paymentNo: 'TEST-TOUR-PAY-005',
      bookingId: 'test_tour_booking_departed',
      orderNo: 'TEST-TOUR-ORDER-005',
      paymentMethod: 'wechat',
      amount: 10860_00,
      status: 'success',
      paymentParams: json({ channelTradeNo: 'WXTOUR0005' }),
      paidAt: date('2026-07-19T18:00:00.000Z')
    },
    {
      id: 'test_tour_payment_completed',
      paymentNo: 'TEST-TOUR-PAY-006',
      bookingId: 'test_tour_booking_completed',
      orderNo: 'TEST-TOUR-ORDER-006',
      paymentMethod: 'wechat',
      amount: 7550_00,
      status: 'success',
      paymentParams: json({ channelTradeNo: 'WXTOUR0006' }),
      paidAt: date('2026-07-23T18:00:00.000Z')
    }
  ] as const

  for (const payment of tourPayments) {
    const { id, ...paymentData } = payment
    await prisma.tourBookingPayment.upsert({
      where: { id },
      update: paymentData,
      create: payment
    })
  }

  await prisma.tourBookingRefund.upsert({
    where: { id: 'test_tour_refund_pending' },
    update: {
      refundNo: 'TEST-TOUR-REFUND-001',
      bookingId: 'test_tour_booking_paid',
      orderNo: 'TEST-TOUR-ORDER-001',
      paymentId: 'test_tour_payment_paid',
      paymentNo: 'TEST-TOUR-PAY-001',
      accountId: accounts.communityUserId,
      amount: 10160_00,
      reason: `${TEST_MARK} schedule conflict refund sample`,
      status: 'pending',
      reviewRemark: null,
      reviewedAt: null,
      reviewedById: null
    },
    create: {
      id: 'test_tour_refund_pending',
      refundNo: 'TEST-TOUR-REFUND-001',
      bookingId: 'test_tour_booking_paid',
      orderNo: 'TEST-TOUR-ORDER-001',
      paymentId: 'test_tour_payment_paid',
      paymentNo: 'TEST-TOUR-PAY-001',
      accountId: accounts.communityUserId,
      amount: 10160_00,
      reason: `${TEST_MARK} schedule conflict refund sample`,
      status: 'pending',
      reviewRemark: null,
      reviewedAt: null,
      reviewedById: null
    }
  })
}

async function seedEnterpriseBookingOperationalData(
  prisma: PrismaClient,
  base: ManualSeedBaseContext,
  accounts: ManualSeedAccounts
) {
  const enterpriseBookings = [
    {
      id: 'test_enterprise_booking_pending',
      requestNo: 'TEST-ENT-001',
      accountId: accounts.rentalUserAId,
      companyName: `${TEST_MARK} 企业团建待评估公司`,
      contactName: `${TEST_MARK} 企业联系人 A`,
      contactPhone: '13800010001',
      contactEmail: 'enterprise-a@example.com',
      businessScenario: 'team_building',
      vehicleCount: 4,
      attendeeCount: 28,
      startTime: date('2026-08-01T09:00:00.000Z'),
      endTime: date('2026-08-03T18:00:00.000Z'),
      pickupCity: '杭州',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      itinerary: `${TEST_MARK} 杭州集合，莫干山团建，两晚三天`,
      budgetAmount: 68_000_00,
      contractRequired: true,
      invoiceRequired: true,
      creditRequired: true,
      settlementMethod: 'monthly_settlement',
      contractStatus: 'pending',
      invoiceStatus: 'pending',
      creditStatus: 'pending',
      settlementStatus: 'pending',
      status: 'pending',
      riskNotes: `${TEST_MARK} 待运营评估企业主体与付款安排`,
      reviewRemark: null,
      reviewedAt: null,
      reviewedById: null,
      approvedAt: null,
      rejectedAt: null,
      metadata: json({ source: 'manual_verification_seed', scenario: 'enterprise_booking_pending' })
    },
    {
      id: 'test_enterprise_booking_ready',
      requestNo: 'TEST-ENT-002',
      accountId: accounts.rentalUserBId,
      companyName: `${TEST_MARK} 企业长租已就绪公司`,
      contactName: `${TEST_MARK} 企业联系人 B`,
      contactPhone: '13800010002',
      contactEmail: 'enterprise-b@example.com',
      businessScenario: 'long_term_contract',
      vehicleCount: 8,
      attendeeCount: 40,
      startTime: date('2026-09-01T09:00:00.000Z'),
      endTime: date('2026-09-30T18:00:00.000Z'),
      pickupCity: '杭州',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      itinerary: `${TEST_MARK} 长期项目用车，按月对公结算`,
      budgetAmount: 188_000_00,
      contractRequired: true,
      invoiceRequired: true,
      creditRequired: true,
      settlementMethod: 'monthly_settlement',
      contractStatus: 'ready',
      invoiceStatus: 'ready',
      creditStatus: 'ready',
      settlementStatus: 'ready',
      status: 'approved',
      riskNotes: `${TEST_MARK} 企业主体、授信额度和对公账户均已核验`,
      reviewRemark: `${TEST_MARK} 合同、发票、授信和对公结算准备度已就绪`,
      reviewedAt: date('2026-05-30T10:00:00.000Z'),
      reviewedById: base.pcAdminId,
      approvedAt: date('2026-05-30T10:00:00.000Z'),
      rejectedAt: null,
      metadata: json({ source: 'manual_verification_seed', scenario: 'enterprise_booking_ready' })
    },
    {
      id: 'test_enterprise_booking_blocked',
      requestNo: 'TEST-ENT-003',
      accountId: accounts.communityUserId,
      companyName: `${TEST_MARK} 企业活动结算受阻公司`,
      contactName: `${TEST_MARK} 企业联系人 C`,
      contactPhone: '13800010003',
      contactEmail: 'enterprise-c@example.com',
      businessScenario: 'event_support',
      vehicleCount: 6,
      attendeeCount: 120,
      startTime: date('2026-10-12T09:00:00.000Z'),
      endTime: date('2026-10-14T18:00:00.000Z'),
      pickupCity: '上海',
      pickupStoreId: 'store_sh_001',
      returnStoreId: 'store_sh_001',
      itinerary: `${TEST_MARK} 会务保障用车，需现场调度与财务复核`,
      budgetAmount: 98_000_00,
      contractRequired: true,
      invoiceRequired: true,
      creditRequired: false,
      settlementMethod: 'offline_bank_transfer',
      contractStatus: 'ready',
      invoiceStatus: 'blocked',
      creditStatus: 'not_required',
      settlementStatus: 'blocked',
      status: 'reviewing',
      riskNotes: `${TEST_MARK} 开票主体与对公付款账户不一致，需财务确认`,
      reviewRemark: `${TEST_MARK} 不冒充开票或银行到账完成，保留受阻准备度`,
      reviewedAt: date('2026-05-30T11:00:00.000Z'),
      reviewedById: base.pcAdminId,
      approvedAt: null,
      rejectedAt: null,
      metadata: json({ source: 'manual_verification_seed', scenario: 'enterprise_booking_blocked' })
    }
  ] as const

  for (const booking of enterpriseBookings) {
    await prisma.enterpriseBookingRequest.upsert({
      where: { id: booking.id },
      update: booking,
      create: booking
    })
  }

  const auditLogs = [
    {
      id: 'test_audit_log_enterprise_ready',
      module: 'enterprise',
      action: 'enterprise.booking.review',
      actorId: base.pcAdminId,
      actorPhone: '13900000000',
      actorName: '13900000000',
      targetType: 'enterprise_booking_request',
      targetId: 'test_enterprise_booking_ready',
      reason: `${TEST_MARK} 企业团建就绪样例审核`,
      before: json({ status: 'reviewing', contractStatus: 'pending', settlementStatus: 'pending' }),
      after: json({ status: 'approved', contractStatus: 'ready', settlementStatus: 'ready' }),
      metadata: json({ source: 'manual_verification_seed' }),
      createdAt: date('2026-05-30T10:00:00.000Z')
    },
    {
      id: 'test_audit_log_enterprise_blocked',
      module: 'enterprise',
      action: 'enterprise.booking.review',
      actorId: base.pcAdminId,
      actorPhone: '13900000000',
      actorName: '13900000000',
      targetType: 'enterprise_booking_request',
      targetId: 'test_enterprise_booking_blocked',
      reason: `${TEST_MARK} 企业团建对公结算受阻样例`,
      before: json({ status: 'pending', invoiceStatus: 'pending', settlementStatus: 'pending' }),
      after: json({ status: 'reviewing', invoiceStatus: 'blocked', settlementStatus: 'blocked' }),
      metadata: json({ source: 'manual_verification_seed' }),
      createdAt: date('2026-05-30T11:00:00.000Z')
    }
  ] as const

  for (const log of auditLogs) {
    await prisma.adminAuditLog.upsert({
      where: { id: log.id },
      update: log,
      create: log
    })
  }
}

async function seedSystemAndMarketingOperationalData(
  prisma: PrismaClient,
  base: ManualSeedBaseContext,
  accounts: ManualSeedAccounts,
  resources: ManualSeedResources,
  orders: ManualSeedOrders
) {
  const contentPages = [
    {
      key: 'home',
      title: '首页装修',
      channel: 'miniprogram',
      description: `${TEST_MARK} 首页 Banner 与公告统一管理`,
      status: 'published',
      publishedVersionNo: 2,
      publishedAt: date('2026-05-17T09:20:00.000Z'),
      createdById: accounts.contentAdminId,
      updatedById: accounts.contentAdminId
    },
    {
      key: 'coupon_mall',
      title: '优惠券商城装修',
      channel: 'miniprogram',
      description: `${TEST_MARK} 优惠券商城轮播统一管理`,
      status: 'published',
      publishedVersionNo: 1,
      publishedAt: date('2026-05-17T09:40:00.000Z'),
      createdById: accounts.contentAdminId,
      updatedById: accounts.contentAdminId
    },
    {
      key: 'membership',
      title: '会员视觉配置',
      channel: 'miniprogram',
      description: `${TEST_MARK} 会员页背景与权益视觉统一管理`,
      status: 'draft',
      publishedVersionNo: 1,
      publishedAt: date('2026-05-16T18:00:00.000Z'),
      createdById: accounts.contentAdminId,
      updatedById: accounts.contentAdminId
    },
    {
      key: 'community',
      title: '社区业务入口配置',
      channel: 'miniprogram',
      description: `${TEST_MARK} 社区营地与旅游业务卡背景统一管理`,
      status: 'published',
      publishedVersionNo: 1,
      publishedAt: date('2026-05-17T10:10:00.000Z'),
      createdById: accounts.contentAdminId,
      updatedById: accounts.contentAdminId
    },
    {
      key: 'hosting',
      title: '托管中心装修',
      channel: 'miniprogram',
      description: `${TEST_MARK} 托管公告与空状态资源统一管理`,
      status: 'published',
      publishedVersionNo: 1,
      publishedAt: date('2026-05-16T17:30:00.000Z'),
      createdById: accounts.contentAdminId,
      updatedById: accounts.contentAdminId
    },
    {
      key: 'promotion_center',
      title: '推广海报模板',
      channel: 'miniprogram',
      description: `${TEST_MARK} 推广海报底图与文案统一管理`,
      status: 'published',
      publishedVersionNo: 1,
      publishedAt: date('2026-05-17T08:50:00.000Z'),
      createdById: accounts.contentAdminId,
      updatedById: accounts.contentAdminId
    }
  ] as const

  for (const page of contentPages) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "ContentPage" ("key", "title", "channel", "description", "status", "publishedVersionNo", "publishedAt", "createdById", "updatedById", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       ON CONFLICT ("key") DO UPDATE SET
         "title" = EXCLUDED."title",
         "channel" = EXCLUDED."channel",
         "description" = EXCLUDED."description",
         "status" = EXCLUDED."status",
         "publishedVersionNo" = EXCLUDED."publishedVersionNo",
         "publishedAt" = EXCLUDED."publishedAt",
         "createdById" = EXCLUDED."createdById",
         "updatedById" = EXCLUDED."updatedById",
         "updatedAt" = CURRENT_TIMESTAMP`,
      page.key,
      page.title,
      page.channel,
      page.description,
      page.status,
      page.publishedVersionNo,
      page.publishedAt,
      page.createdById,
      page.updatedById
    )
  }

  const contentPageVersions = [
    {
      id: 'test_content_version_home_v1',
      pageKey: 'home',
      versionNo: 1,
      status: 'archived',
      sourceVersionNo: null,
      remark: `${TEST_MARK} 首页初始投放版本`,
      createdById: accounts.contentAdminId,
      createdAt: date('2026-05-16T08:00:00.000Z'),
      snapshot: json({
        page: {
          key: 'home',
          title: '首页装修',
          channel: 'miniprogram',
          description: `${TEST_MARK} 首页 Banner 与公告统一管理`,
          status: 'published'
        },
        blocks: [
          {
            id: 'home-banner-1',
            type: 'banner',
            title: '首页 Banner 1',
            sort: 0,
            enabled: true,
            config: {
              image: testUrl('content/home-banner-v1.jpg'),
              link: '/pages/business/special-offer/list',
              title: `${TEST_MARK} 首页主视觉 V1`
            }
          },
          {
            id: 'home-notice-1',
            type: 'notice',
            title: '首页公告 1',
            sort: 10,
            enabled: true,
            config: {
              content: `${TEST_MARK} 首页公告初版`,
              link: '/pages/business/coupon-mall/index'
            }
          }
        ]
      })
    },
    {
      id: 'test_content_version_home_v2',
      pageKey: 'home',
      versionNo: 2,
      status: 'published',
      sourceVersionNo: 1,
      remark: `${TEST_MARK} 首页 Banner 调整并增加公告`,
      createdById: accounts.contentAdminId,
      createdAt: date('2026-05-17T09:20:00.000Z'),
      snapshot: json({
        page: {
          key: 'home',
          title: '首页装修',
          channel: 'miniprogram',
          description: `${TEST_MARK} 首页 Banner 与公告统一管理`,
          status: 'published'
        },
        blocks: [
          {
            id: 'home-banner-1',
            type: 'banner',
            title: '首页 Banner 1',
            sort: 0,
            enabled: true,
            config: {
              image: testUrl('content/home-banner-v2.jpg'),
              link: '/pages/business/special-offer/list',
              title: `${TEST_MARK} 首页主视觉 V2`
            }
          },
          {
            id: 'home-banner-2',
            type: 'banner',
            title: '首页 Banner 2',
            sort: 1,
            enabled: true,
            config: {
              image: testUrl('content/home-membership-banner.jpg'),
              link: '/pages/business/membership/index',
              title: `${TEST_MARK} PLUS 会员 Banner`
            }
          },
          {
            id: 'home-notice-1',
            type: 'notice',
            title: '首页公告 1',
            sort: 10,
            enabled: true,
            config: {
              content: `${TEST_MARK} 首页公告二次发布`,
              link: '/pages/business/coupon-mall/index'
            }
          }
        ]
      })
    },
    {
      id: 'test_content_version_coupon_mall_v1',
      pageKey: 'coupon_mall',
      versionNo: 1,
      status: 'published',
      sourceVersionNo: null,
      remark: `${TEST_MARK} 优惠券商城首版轮播`,
      createdById: accounts.contentAdminId,
      createdAt: date('2026-05-17T09:40:00.000Z'),
      snapshot: json({
        page: {
          key: 'coupon_mall',
          title: '优惠券商城装修',
          channel: 'miniprogram',
          description: `${TEST_MARK} 优惠券商城轮播统一管理`,
          status: 'published'
        },
        blocks: [
          {
            id: 'coupon-banner-1',
            type: 'banner',
            title: '优惠券商城 Banner 1',
            sort: 0,
            enabled: true,
            config: {
              image: testUrl('content/coupon-banner-1.jpg'),
              link: '/pages/business/coupon-mall/index',
              title: `${TEST_MARK} 优惠券商城轮播 1`
            }
          },
          {
            id: 'coupon-banner-2',
            type: 'banner',
            title: '优惠券商城 Banner 2',
            sort: 1,
            enabled: true,
            config: {
              image: testUrl('content/coupon-banner-2.jpg'),
              link: '/pages/business/coupon-mall/index',
              title: `${TEST_MARK} 优惠券商城轮播 2`
            }
          }
        ]
      })
    },
    {
      id: 'test_content_version_membership_v1',
      pageKey: 'membership',
      versionNo: 1,
      status: 'published',
      sourceVersionNo: null,
      remark: `${TEST_MARK} 会员首版视觉投放`,
      createdById: accounts.contentAdminId,
      createdAt: date('2026-05-16T18:00:00.000Z'),
      snapshot: json({
        page: {
          key: 'membership',
          title: '会员视觉配置',
          channel: 'miniprogram',
          description: `${TEST_MARK} 会员页背景与权益视觉统一管理`,
          status: 'published'
        },
        blocks: [
          {
            id: 'membership-hero-1',
            type: 'visual_hero',
            title: 'PLUS 会员背景',
            sort: 0,
            enabled: true,
            config: {
              image: testUrl('content/membership-hero.jpg'),
              title: `${TEST_MARK} PLUS 会员`,
              subtitle: `${TEST_MARK} 房车出行专属权益`
            }
          }
        ]
      })
    },
    {
      id: 'test_content_version_community_v1',
      pageKey: 'community',
      versionNo: 1,
      status: 'published',
      sourceVersionNo: null,
      remark: `${TEST_MARK} 社区入口卡首版发布`,
      createdById: accounts.contentAdminId,
      createdAt: date('2026-05-17T10:10:00.000Z'),
      snapshot: json({
        page: {
          key: 'community',
          title: '社区业务入口配置',
          channel: 'miniprogram',
          description: `${TEST_MARK} 社区营地与旅游业务卡背景统一管理`,
          status: 'published'
        },
        blocks: [
          {
            id: 'community-campsite-card',
            type: 'feature_card',
            title: '营地预订入口',
            sort: 0,
            enabled: true,
            config: {
              key: 'campsite',
              image: testUrl('content/community-campsite-card.jpg'),
              title: `${TEST_MARK} 营地预订`,
              subtitle: `${TEST_MARK} 精选全国营地`,
              link: '/pages/business/campsite/index'
            }
          },
          {
            id: 'community-tour-card',
            type: 'feature_card',
            title: '房车旅游入口',
            sort: 1,
            enabled: true,
            config: {
              key: 'tour',
              image: testUrl('content/community-tour-card.jpg'),
              title: `${TEST_MARK} 房车旅游`,
              subtitle: `${TEST_MARK} 跟团自驾深度体验`,
              link: '/pages/business/tour/index'
            }
          }
        ]
      })
    },
    {
      id: 'test_content_version_hosting_v1',
      pageKey: 'hosting',
      versionNo: 1,
      status: 'published',
      sourceVersionNo: null,
      remark: `${TEST_MARK} 托管公告与空状态首版`,
      createdById: accounts.contentAdminId,
      createdAt: date('2026-05-16T17:30:00.000Z'),
      snapshot: json({
        page: {
          key: 'hosting',
          title: '托管中心装修',
          channel: 'miniprogram',
          description: `${TEST_MARK} 托管公告与空状态资源统一管理`,
          status: 'published'
        },
        blocks: [
          {
            id: 'hosting-notice-1',
            type: 'notice',
            title: '托管公告 1',
            sort: 0,
            enabled: true,
            config: {
              content: `${TEST_MARK} 托管公告测试样例`,
              link: '/pages/hosting/index'
            }
          },
          {
            id: 'hosting-empty-state',
            type: 'empty_state',
            title: '托管空状态',
            sort: 1,
            enabled: true,
            config: {
              image: testUrl('content/hosting-empty-state.png'),
              title: `${TEST_MARK} 您还没有托管车辆`,
              subtitle: `${TEST_MARK} 完成托管审核后这里会展示真实车辆`,
              buttonText: '去申请托管',
              link: '/pages/hosting/index'
            }
          }
        ]
      })
    },
    {
      id: 'test_content_version_promotion_center_v1',
      pageKey: 'promotion_center',
      versionNo: 1,
      status: 'published',
      sourceVersionNo: null,
      remark: `${TEST_MARK} 推广海报模板首版`,
      createdById: accounts.contentAdminId,
      createdAt: date('2026-05-17T08:50:00.000Z'),
      snapshot: json({
        page: {
          key: 'promotion_center',
          title: '推广海报模板',
          channel: 'miniprogram',
          description: `${TEST_MARK} 推广海报底图与文案统一管理`,
          status: 'published'
        },
        blocks: [
          {
            id: 'promotion-poster-1',
            type: 'poster_template',
            title: '推广海报底图',
            sort: 0,
            enabled: true,
            config: {
              image: testUrl('content/promotion-poster.jpg'),
              title: `${TEST_MARK} 邀请好友，共享优惠`,
              subtitle: `${TEST_MARK} 注册即送新人专享券`
            }
          }
        ]
      })
    }
  ] as const

  for (const version of contentPageVersions) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "ContentPageVersion" ("id", "pageKey", "versionNo", "status", "sourceVersionNo", "snapshot", "remark", "createdById", "createdAt")
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9)
       ON CONFLICT ("id") DO UPDATE SET
         "pageKey" = EXCLUDED."pageKey",
         "versionNo" = EXCLUDED."versionNo",
         "status" = EXCLUDED."status",
         "sourceVersionNo" = EXCLUDED."sourceVersionNo",
         "snapshot" = EXCLUDED."snapshot",
         "remark" = EXCLUDED."remark",
         "createdById" = EXCLUDED."createdById",
         "createdAt" = EXCLUDED."createdAt"`,
      version.id,
      version.pageKey,
      version.versionNo,
      version.status,
      version.sourceVersionNo,
      JSON.stringify(version.snapshot),
      version.remark,
      version.createdById,
      version.createdAt
    )
  }

  const contentPagePublications = [
    {
      id: 'test_content_publication_home',
      pageKey: 'home',
      versionId: 'test_content_version_home_v2',
      versionNo: 2,
      status: 'published',
      publishedById: accounts.contentAdminId,
      publishedAt: date('2026-05-17T09:20:00.000Z'),
      metadata: json({ sourceVersionNo: 1, releaseNote: `${TEST_MARK} 首页改版上线` })
    },
    {
      id: 'test_content_publication_coupon_mall',
      pageKey: 'coupon_mall',
      versionId: 'test_content_version_coupon_mall_v1',
      versionNo: 1,
      status: 'published',
      publishedById: accounts.contentAdminId,
      publishedAt: date('2026-05-17T09:40:00.000Z'),
      metadata: json({ sourceVersionNo: null, releaseNote: `${TEST_MARK} 优惠券商城首发` })
    },
    {
      id: 'test_content_publication_membership',
      pageKey: 'membership',
      versionId: 'test_content_version_membership_v1',
      versionNo: 1,
      status: 'published',
      publishedById: accounts.contentAdminId,
      publishedAt: date('2026-05-16T18:00:00.000Z'),
      metadata: json({ sourceVersionNo: null, releaseNote: `${TEST_MARK} 会员视觉已上线` })
    },
    {
      id: 'test_content_publication_community',
      pageKey: 'community',
      versionId: 'test_content_version_community_v1',
      versionNo: 1,
      status: 'published',
      publishedById: accounts.contentAdminId,
      publishedAt: date('2026-05-17T10:10:00.000Z'),
      metadata: json({ sourceVersionNo: null, releaseNote: `${TEST_MARK} 社区入口卡投放` })
    },
    {
      id: 'test_content_publication_hosting',
      pageKey: 'hosting',
      versionId: 'test_content_version_hosting_v1',
      versionNo: 1,
      status: 'published',
      publishedById: accounts.contentAdminId,
      publishedAt: date('2026-05-16T17:30:00.000Z'),
      metadata: json({ sourceVersionNo: null, releaseNote: `${TEST_MARK} 托管页资源上线` })
    },
    {
      id: 'test_content_publication_promotion_center',
      pageKey: 'promotion_center',
      versionId: 'test_content_version_promotion_center_v1',
      versionNo: 1,
      status: 'published',
      publishedById: accounts.contentAdminId,
      publishedAt: date('2026-05-17T08:50:00.000Z'),
      metadata: json({ sourceVersionNo: null, releaseNote: `${TEST_MARK} 推广海报模板上线` })
    }
  ] as const

  for (const publication of contentPagePublications) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "ContentPagePublication" ("id", "pageKey", "versionId", "versionNo", "status", "publishedById", "publishedAt", "metadata")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
       ON CONFLICT ("pageKey") DO UPDATE SET
         "id" = EXCLUDED."id",
         "versionId" = EXCLUDED."versionId",
         "versionNo" = EXCLUDED."versionNo",
         "status" = EXCLUDED."status",
         "publishedById" = EXCLUDED."publishedById",
         "publishedAt" = EXCLUDED."publishedAt",
         "metadata" = EXCLUDED."metadata"`,
      publication.id,
      publication.pageKey,
      publication.versionId,
      publication.versionNo,
      publication.status,
      publication.publishedById,
      publication.publishedAt,
      JSON.stringify(publication.metadata)
    )
  }

  const agreementVersions = [
    {
      type: 'user_agreement',
      version: 'v2026.05-test-1',
      title: `${TEST_MARK} 用户协议测试版`,
      summary: `${TEST_MARK} 用户注册、下单与平台使用规则`,
      content:
        `# ${TEST_MARK} 用户协议测试版\n\n1. 用户注册与账号使用必须基于真实信息。\n2. 下单、支付、取消与评价应遵守平台交易规则。\n3. 平台可基于风控与服务规则处理异常账号。`,
      status: 'published',
      effectiveAt: date('2026-05-17T00:00:00.000Z'),
      publishedAt: date('2026-05-17T09:00:00.000Z'),
      createdById: accounts.contentAdminId,
      updatedById: accounts.contentAdminId
    },
    {
      type: 'privacy_policy',
      version: 'v2026.05-test-1',
      title: `${TEST_MARK} 隐私政策测试版`,
      summary: `${TEST_MARK} 个人信息收集、使用与保护说明`,
      content:
        `# ${TEST_MARK} 隐私政策测试版\n\n- 平台仅在提供服务所需范围内处理个人信息。\n- 登录、订单、支付与客服场景会使用必要数据。\n- 用户可通过平台申请查询、更正或删除资料。`,
      status: 'published',
      effectiveAt: date('2026-05-17T00:00:00.000Z'),
      publishedAt: date('2026-05-17T09:10:00.000Z'),
      createdById: accounts.contentAdminId,
      updatedById: accounts.contentAdminId
    },
    {
      type: 'rental_rules',
      version: 'v2026.05-test-draft',
      title: `${TEST_MARK} 租车规则草稿版`,
      summary: `${TEST_MARK} 待运营确认的租车补充规则`,
      content:
        `# ${TEST_MARK} 租车规则草稿版\n\n1. 节假日前需要二次确认库存与交付。\n2. 异地还车费用以系统统一增值费配置为准。`,
      status: 'draft',
      effectiveAt: null,
      publishedAt: null,
      createdById: accounts.contentAdminId,
      updatedById: accounts.contentAdminId
    }
  ] as const

  for (const agreement of agreementVersions) {
    await prisma.agreementVersion.upsert({
      where: {
        type_version: {
          type: agreement.type,
          version: agreement.version
        }
      },
      update: agreement,
      create: agreement
    })
  }

  const communityTopics = [
    {
      name: `${TEST_MARK} 新手租车`,
      description: `${TEST_MARK} 适合首次租房车用户的攻略话题`,
      sort: 1,
      active: true
    },
    {
      name: `${TEST_MARK} 托管车主`,
      description: `${TEST_MARK} 托管合作、收益与交付经验`,
      sort: 2,
      active: true
    },
    {
      name: `${TEST_MARK} 售后案例`,
      description: `${TEST_MARK} 事故、维修、理赔与交付复盘`,
      sort: 3,
      active: false
    }
  ] as const

  for (const topic of communityTopics) {
    await prisma.communityTopic.upsert({
      where: { name: topic.name },
      update: topic,
      create: topic
    })
  }

  const communityRecommendations = [
    {
      slot: 'home_top',
      postId: 'post_seed_hz_guide',
      title: `${TEST_MARK} 首页攻略推荐`,
      reason: `${TEST_MARK} 新手租车高频阅读内容`,
      sort: 1,
      active: true,
      startsAt: date('2026-05-17T08:00:00.000Z'),
      endsAt: null
    },
    {
      slot: 'community_featured',
      postId: 'post_seed_sh_experience',
      title: `${TEST_MARK} 社区精选体验`,
      reason: `${TEST_MARK} 亲子出行体验内容推荐`,
      sort: 2,
      active: true,
      startsAt: date('2026-05-17T08:10:00.000Z'),
      endsAt: null
    },
    {
      slot: 'service_help',
      postId: 'post_seed_qa_storage',
      title: `${TEST_MARK} 还车问答推荐`,
      reason: `${TEST_MARK} 交付与还车答疑聚合`,
      sort: 3,
      active: false,
      startsAt: date('2026-05-17T08:20:00.000Z'),
      endsAt: null
    }
  ] as const

  for (const recommendation of communityRecommendations) {
    await prisma.communityRecommendation.upsert({
      where: {
        slot_postId: {
          slot: recommendation.slot,
          postId: recommendation.postId
        }
      },
      update: recommendation,
      create: recommendation
    })
  }

  const approvalFlows = [
    {
      id: 'test_approval_flow_mobile_admin',
      roleCode: 'mobile_admin',
      roleName: requireRole('mobile_admin').name,
      targetUserType: 'mobile_admin',
      enabled: true,
      version: 1,
      consensusType: 'all',
      slaHours: 24,
      escalationRoleCode: 'pc_admin',
      createdById: base.pcAdminId,
      updatedById: base.pcAdminId
    },
    {
      id: 'test_approval_flow_store_operator',
      roleCode: 'store_operator',
      roleName: requireRole('store_operator').name,
      targetUserType: 'pc_admin',
      enabled: true,
      version: 1,
      consensusType: 'all',
      slaHours: 24,
      escalationRoleCode: 'pc_admin',
      createdById: base.pcAdminId,
      updatedById: base.pcAdminId
    },
    {
      id: 'test_approval_flow_finance_admin',
      roleCode: 'finance_admin',
      roleName: requireRole('finance_admin').name,
      targetUserType: 'pc_admin',
      enabled: true,
      version: 1,
      consensusType: 'all',
      slaHours: 48,
      escalationRoleCode: 'pc_admin',
      createdById: base.pcAdminId,
      updatedById: base.pcAdminId
    },
    {
      id: 'test_approval_flow_content_admin',
      roleCode: 'content_admin',
      roleName: requireRole('content_admin').name,
      targetUserType: 'pc_admin',
      enabled: true,
      version: 1,
      consensusType: 'all',
      slaHours: 24,
      escalationRoleCode: 'pc_admin',
      createdById: base.pcAdminId,
      updatedById: base.pcAdminId
    }
  ] as const

  for (const flow of approvalFlows) {
    await prisma.approvalFlow.upsert({
      where: { roleCode: flow.roleCode },
      update: flow,
      create: flow
    })
  }

  const flowNodes = [
    {
      id: 'test_approval_flow_node_mobile_001',
      flowId: 'test_approval_flow_mobile_admin',
      stepCode: 'identity_review',
      stepName: 'Identity Review',
      sequence: 1,
      approverRoleCode: 'pc_admin',
      approverRoleCodes: json(['pc_admin']),
      required: true,
      requiredApprovals: 1,
      consensusType: 'all',
      slaHours: 24
    },
    {
      id: 'test_approval_flow_node_store_001',
      flowId: 'test_approval_flow_store_operator',
      stepCode: 'store_binding_review',
      stepName: 'Store Binding Review',
      sequence: 1,
      approverRoleCode: 'pc_admin',
      approverRoleCodes: json(['pc_admin']),
      required: true,
      requiredApprovals: 1,
      consensusType: 'all',
      slaHours: 24
    },
    {
      id: 'test_approval_flow_node_finance_001',
      flowId: 'test_approval_flow_finance_admin',
      stepCode: 'finance_role_review',
      stepName: 'Finance Role Review',
      sequence: 1,
      approverRoleCode: 'pc_admin',
      approverRoleCodes: json(['pc_admin']),
      required: true,
      requiredApprovals: 1,
      consensusType: 'all',
      slaHours: 48
    },
    {
      id: 'test_approval_flow_node_content_001',
      flowId: 'test_approval_flow_content_admin',
      stepCode: 'content_role_review',
      stepName: 'Content Role Review',
      sequence: 1,
      approverRoleCode: 'pc_admin',
      approverRoleCodes: json(['pc_admin']),
      required: true,
      requiredApprovals: 1,
      consensusType: 'all',
      slaHours: 24
    }
  ] as const

  for (const node of flowNodes) {
    await prisma.approvalFlowNode.deleteMany({
      where: {
        flowId: node.flowId,
        stepCode: node.stepCode,
        NOT: {
          id: node.id
        }
      }
    })
    await prisma.approvalFlowNode.upsert({
      where: { id: node.id },
      update: node,
      create: node
    })
  }

  const applications = [
    {
      id: 'test_staff_application_mobile_pending',
      applicationNo: 'TEST-STAFF-001',
      accountId: accounts.mobileApplicantId,
      targetUserType: 'mobile_admin',
      roleCode: 'mobile_admin',
      applicantName: `${TEST_MARK} Mobile Applicant`,
      applicantPhone: '13800010005',
      storeId: null,
      identityDocumentNo: 'TESTSTAFFID0001',
      identityDocumentFront: testUrl('system/mobile-applicant-id-front.jpg'),
      identityDocumentBack: testUrl('system/mobile-applicant-id-back.jpg'),
      businessLicenseImage: null,
      reason: `${TEST_MARK} field fulfillment onboarding application`,
      status: 'pending',
      reviewRemark: null,
      reviewedAt: null,
      reviewedById: null
    },
    {
      id: 'test_staff_application_store_approved',
      applicationNo: 'TEST-STAFF-002',
      accountId: accounts.storeApplicantId,
      targetUserType: 'pc_admin',
      roleCode: 'store_operator',
      applicantName: `${TEST_MARK} Store Applicant`,
      applicantPhone: '13800010006',
      storeId: 'store_hz_001',
      identityDocumentNo: 'TESTSTAFFID0002',
      identityDocumentFront: testUrl('system/store-applicant-id-front.jpg'),
      identityDocumentBack: testUrl('system/store-applicant-id-back.jpg'),
      businessLicenseImage: testUrl('system/store-applicant-license.jpg'),
      reason: `${TEST_MARK} store operator application`,
      status: 'approved',
      reviewRemark: `${TEST_MARK} approved and bound to Hangzhou store`,
      reviewedAt: date('2026-05-16T16:00:00.000Z'),
      reviewedById: base.pcAdminId
    },
    {
      id: 'test_staff_application_finance_rejected',
      applicationNo: 'TEST-STAFF-003',
      accountId: accounts.financeApplicantId,
      targetUserType: 'pc_admin',
      roleCode: 'finance_admin',
      applicantName: `${TEST_MARK} Finance Applicant`,
      applicantPhone: '13800010007',
      storeId: null,
      identityDocumentNo: 'TESTSTAFFID0003',
      identityDocumentFront: testUrl('system/finance-applicant-id-front.jpg'),
      identityDocumentBack: testUrl('system/finance-applicant-id-back.jpg'),
      businessLicenseImage: null,
      reason: `${TEST_MARK} finance reviewer application`,
      status: 'rejected',
      reviewRemark: `${TEST_MARK} missing audit experience proof`,
      reviewedAt: date('2026-05-16T18:00:00.000Z'),
      reviewedById: base.pcAdminId
    }
  ] as const

  for (const application of applications) {
    await prisma.staffAccountApplication.upsert({
      where: { id: application.id },
      update: application,
      create: application
    })
  }

  const approvalInstances = [
    {
      id: 'test_approval_instance_mobile_pending',
      flowId: 'test_approval_flow_mobile_admin',
      roleCode: 'mobile_admin',
      roleName: requireRole('mobile_admin').name,
      targetUserType: 'mobile_admin',
      flowVersion: 1,
      businessType: 'staff_account_application',
      businessId: 'test_staff_application_mobile_pending',
      status: 'pending',
      startedById: base.pcAdminId,
      completedAt: null,
      slaDueAt: date('2026-05-18T10:00:00.000Z'),
      metadata: json({ applicationNo: 'TEST-STAFF-001' })
    },
    {
      id: 'test_approval_instance_store_approved',
      flowId: 'test_approval_flow_store_operator',
      roleCode: 'store_operator',
      roleName: requireRole('store_operator').name,
      targetUserType: 'pc_admin',
      flowVersion: 1,
      businessType: 'staff_account_application',
      businessId: 'test_staff_application_store_approved',
      status: 'approved',
      startedById: base.pcAdminId,
      completedAt: date('2026-05-16T16:00:00.000Z'),
      slaDueAt: date('2026-05-17T16:00:00.000Z'),
      metadata: json({ applicationNo: 'TEST-STAFF-002' })
    },
    {
      id: 'test_approval_instance_finance_rejected',
      flowId: 'test_approval_flow_finance_admin',
      roleCode: 'finance_admin',
      roleName: requireRole('finance_admin').name,
      targetUserType: 'pc_admin',
      flowVersion: 1,
      businessType: 'staff_account_application',
      businessId: 'test_staff_application_finance_rejected',
      status: 'rejected',
      startedById: base.pcAdminId,
      completedAt: date('2026-05-16T18:00:00.000Z'),
      slaDueAt: date('2026-05-18T18:00:00.000Z'),
      metadata: json({ applicationNo: 'TEST-STAFF-003' })
    }
  ] as const

  for (const instance of approvalInstances) {
    await prisma.approvalFlowInstance.upsert({
      where: { id: instance.id },
      update: instance,
      create: instance
    })
  }

  const instanceNodes = [
    {
      id: 'test_approval_instance_node_mobile_001',
      instanceId: 'test_approval_instance_mobile_pending',
      flowNodeId: 'test_approval_flow_node_mobile_001',
      stepCode: 'identity_review',
      stepName: 'Identity Review',
      sequence: 1,
      approverRoleCode: 'pc_admin',
      approverRoleCodes: json(['pc_admin']),
      required: true,
      requiredApprovals: 1,
      consensusType: 'all',
      slaHours: 24,
      status: 'pending',
      approvalCount: 0,
      rejectedCount: 0,
      dueAt: date('2026-05-18T10:00:00.000Z'),
      completedAt: null
    },
    {
      id: 'test_approval_instance_node_store_001',
      instanceId: 'test_approval_instance_store_approved',
      flowNodeId: 'test_approval_flow_node_store_001',
      stepCode: 'store_binding_review',
      stepName: 'Store Binding Review',
      sequence: 1,
      approverRoleCode: 'pc_admin',
      approverRoleCodes: json(['pc_admin']),
      required: true,
      requiredApprovals: 1,
      consensusType: 'all',
      slaHours: 24,
      status: 'approved',
      approvalCount: 1,
      rejectedCount: 0,
      dueAt: date('2026-05-17T16:00:00.000Z'),
      completedAt: date('2026-05-16T16:00:00.000Z')
    },
    {
      id: 'test_approval_instance_node_finance_001',
      instanceId: 'test_approval_instance_finance_rejected',
      flowNodeId: 'test_approval_flow_node_finance_001',
      stepCode: 'finance_role_review',
      stepName: 'Finance Role Review',
      sequence: 1,
      approverRoleCode: 'pc_admin',
      approverRoleCodes: json(['pc_admin']),
      required: true,
      requiredApprovals: 1,
      consensusType: 'all',
      slaHours: 48,
      status: 'rejected',
      approvalCount: 0,
      rejectedCount: 1,
      dueAt: date('2026-05-18T18:00:00.000Z'),
      completedAt: date('2026-05-16T18:00:00.000Z')
    }
  ] as const

  for (const node of instanceNodes) {
    await prisma.approvalFlowInstanceNode.upsert({
      where: { id: node.id },
      update: node,
      create: node
    })
  }

  const instanceApprovals = [
    {
      id: 'test_approval_action_store_001',
      instanceId: 'test_approval_instance_store_approved',
      instanceNodeId: 'test_approval_instance_node_store_001',
      action: 'approve',
      actorId: base.pcAdminId,
      actorPhone: BASE_ACCOUNT_PHONES.pcAdmin,
      actorName: `${TEST_MARK} PC Admin`,
      remark: `${TEST_MARK} approved store operator application`
    },
    {
      id: 'test_approval_action_finance_001',
      instanceId: 'test_approval_instance_finance_rejected',
      instanceNodeId: 'test_approval_instance_node_finance_001',
      action: 'reject',
      actorId: base.pcAdminId,
      actorPhone: BASE_ACCOUNT_PHONES.pcAdmin,
      actorName: `${TEST_MARK} PC Admin`,
      remark: `${TEST_MARK} rejected finance applicant`
    }
  ] as const

  for (const action of instanceApprovals) {
    await prisma.approvalFlowInstanceApproval.upsert({
      where: { id: action.id },
      update: action,
      create: action
    })
  }

  const notifications = [
    {
      id: 'test_notification_unread',
      templateId: 'notification-template-order-created',
      recipientAccountId: accounts.rentalUserAId,
      storeId: null,
      type: 'order_created',
      channel: 'in_app',
      title: `${TEST_MARK} unread order notification`,
      content: `${TEST_MARK} order created notification sample`,
      status: 'sent',
      readAt: null,
      sentAt: date('2026-05-17T09:00:00.000Z'),
      metadata: json({ orderNo: 'TEST-ORDER-001' })
    },
    {
      id: 'test_notification_read',
      templateId: 'notification-template-return-reminder',
      recipientAccountId: accounts.rentalUserBId,
      storeId: 'store_sh_001',
      type: 'return',
      channel: 'service',
      title: `${TEST_MARK} read return reminder`,
      content: `${TEST_MARK} return reminder sample`,
      status: 'sent',
      readAt: date('2026-05-17T10:00:00.000Z'),
      sentAt: date('2026-05-17T09:30:00.000Z'),
      metadata: json({ orderNo: 'TEST-ORDER-007' })
    },
    {
      id: 'test_notification_failed',
      templateId: 'notification-template-pickup-reminder',
      recipientAccountId: null,
      storeId: 'store_hz_001',
      type: 'pickup',
      channel: 'sms',
      title: `${TEST_MARK} failed pickup alert`,
      content: `${TEST_MARK} notification failure sample`,
      status: 'failed',
      readAt: null,
      sentAt: date('2026-05-17T11:00:00.000Z'),
      metadata: json({ failureReason: 'sms gateway timeout', retryCount: 2 })
    }
  ] as const

  for (const notification of notifications) {
    await prisma.notificationMessage.upsert({
      where: { id: notification.id },
      update: notification,
      create: notification
    })
  }

  const feedbackTickets = [
    {
      id: 'test_feedback_pending',
      accountId: accounts.rentalUserAId,
      source: 'miniprogram',
      category: 'help_article',
      title: `${TEST_MARK} pending feedback ticket`,
      content: `${TEST_MARK} feedback waiting for content ops review`,
      contactPhone: '13800010001',
      images: json([testUrl('feedback/pending-feedback-001.jpg')]),
      status: 'pending',
      priority: 'high',
      assigneeId: accounts.contentAdminId,
      tags: json([TEST_MARK, 'help']),
      linkedOrderId: orders.bankPendingOrderId,
      linkedVehicleId: null,
      linkedAftersaleId: null,
      firstResponseDueAt: date('2026-05-18T10:00:00.000Z'),
      firstRespondedAt: null,
      quickReplyId: null,
      handledById: null,
      handledAt: null,
      handleRemark: null
    },
    {
      id: 'test_feedback_resolved',
      accountId: accounts.communityUserId,
      source: 'miniprogram',
      category: 'booking',
      title: `${TEST_MARK} resolved feedback ticket`,
      content: `${TEST_MARK} resolved feedback sample`,
      contactPhone: '13800010003',
      images: json([]),
      status: 'resolved',
      priority: 'normal',
      assigneeId: accounts.contentAdminId,
      tags: json([TEST_MARK, 'booking']),
      linkedOrderId: orders.completedOrderId,
      linkedVehicleId: null,
      linkedAftersaleId: null,
      firstResponseDueAt: date('2026-05-11T10:00:00.000Z'),
      firstRespondedAt: date('2026-05-11T09:30:00.000Z'),
      quickReplyId: null,
      handledById: accounts.contentAdminId,
      handledAt: date('2026-05-11T11:00:00.000Z'),
      handleRemark: `${TEST_MARK} resolved by content ops`
    }
  ] as const

  for (const ticket of feedbackTickets) {
    await prisma.userFeedbackTicket.upsert({
      where: { id: ticket.id },
      update: ticket,
      create: ticket
    })
  }

  const shareRecords = [
    {
      id: 'test_share_record_001',
      accountId: accounts.rentalUserAId,
      scene: 'invite_poster',
      method: 'wechat_session',
      businessId: 'invite-rule-register-default',
      shareTime: date('2026-05-15T09:00:00.000Z'),
      viewCount: 12,
      conversionCount: 2
    },
    {
      id: 'test_share_record_002',
      accountId: accounts.communityUserId,
      scene: 'community_post',
      method: 'wechat_moments',
      businessId: 'post_seed_hz_guide',
      shareTime: date('2026-05-16T18:30:00.000Z'),
      viewCount: 26,
      conversionCount: 4
    }
  ] as const

  for (const record of shareRecords) {
    await prisma.shareRecord.upsert({
      where: { id: record.id },
      update: record,
      create: record
    })
  }

  const shareViewLogs = [
    {
      id: 'test_share_view_log_001',
      shareRecordId: 'test_share_record_001',
      viewerAccountId: accounts.rentalUserBId,
      scene: 'invite_poster',
      businessId: 'invite-rule-register-default',
      shareFromId: accounts.rentalUserAId,
      viewTime: date('2026-05-15T09:30:00.000Z')
    },
    {
      id: 'test_share_view_log_002',
      shareRecordId: 'test_share_record_002',
      viewerAccountId: accounts.rentalUserAId,
      scene: 'community_post',
      businessId: 'post_seed_hz_guide',
      shareFromId: accounts.communityUserId,
      viewTime: date('2026-05-16T19:00:00.000Z')
    }
  ] as const

  for (const log of shareViewLogs) {
    await prisma.shareViewLog.upsert({
      where: { id: log.id },
      update: log,
      create: log
    })
  }

  const inviteRewards = [
    {
      id: 'test_invite_reward_pending',
      inviterAccountId: accounts.rentalUserAId,
      invitedAccountId: accounts.communityUserId,
      rewardAmount: 500,
      rewardStatus: 'pending',
      rewardSource: 'register',
      rewardType: 'cash',
      ruleId: 'invite-rule-register-default',
      couponId: null,
      orderId: null,
      orderNo: null,
      settledAt: null,
      riskStatus: 'clear'
    },
    {
      id: 'test_invite_reward_approved',
      inviterAccountId: accounts.rentalUserAId,
      invitedAccountId: accounts.investorUserId,
      rewardAmount: 800,
      rewardStatus: 'approved',
      rewardSource: 'invite_activity',
      rewardType: 'cash',
      ruleId: null,
      couponId: null,
      orderId: null,
      orderNo: null,
      settledAt: null,
      riskStatus: 'clear'
    },
    {
      id: 'test_invite_reward_granted',
      inviterAccountId: accounts.rentalUserAId,
      invitedAccountId: accounts.rentalUserBId,
      rewardAmount: 500,
      rewardStatus: 'granted',
      rewardSource: 'first_order_completed',
      rewardType: 'cash',
      ruleId: 'invite-rule-register-default',
      couponId: null,
      orderId: orders.completedOrderId,
      orderNo: 'TEST-ORDER-007',
      settledAt: date('2026-05-13T09:00:00.000Z'),
      riskStatus: 'clear'
    },
    {
      id: 'test_invite_reward_frozen',
      inviterAccountId: accounts.communityUserId,
      invitedAccountId: accounts.mobileApplicantId,
      rewardAmount: 500,
      rewardStatus: 'frozen',
      rewardSource: 'manual_risk_review',
      rewardType: 'cash',
      ruleId: null,
      couponId: null,
      orderId: null,
      orderNo: null,
      settledAt: null,
      riskStatus: 'reviewing'
    },
    {
      id: 'test_invite_reward_revoked',
      inviterAccountId: accounts.communityUserId,
      invitedAccountId: accounts.storeApplicantId,
      rewardAmount: 0,
      rewardStatus: 'revoked',
      rewardSource: 'manual_revoke',
      rewardType: 'coupon',
      ruleId: null,
      couponId: 'coupon_seed_new_user',
      orderId: null,
      orderNo: null,
      settledAt: date('2026-05-12T08:00:00.000Z'),
      riskStatus: 'blocked'
    }
  ] as const

  for (const reward of inviteRewards) {
    await prisma.inviteRewardLedger.upsert({
      where: { id: reward.id },
      update: reward,
      create: reward
    })
  }

  const communityReports = [
    {
      id: 'test_community_report_pending',
      reporterId: accounts.rentalUserAId,
      targetType: 'post',
      targetId: 'post_seed_hz_guide',
      reason: `${TEST_MARK} pending report reason`,
      description: `${TEST_MARK} waiting for moderator review`,
      status: 'pending',
      handledAction: null,
      handledRemark: null,
      handledAt: null,
      handledById: null
    },
    {
      id: 'test_community_report_handled',
      reporterId: accounts.rentalUserBId,
      targetType: 'comment',
      targetId: 'comment_seed_hz_guide_1',
      reason: `${TEST_MARK} handled report reason`,
      description: `${TEST_MARK} comment moderation sample`,
      status: 'handled',
      handledAction: 'hide_comment',
      handledRemark: `${TEST_MARK} comment hidden`,
      handledAt: date('2026-05-16T14:00:00.000Z'),
      handledById: base.pcAdminId
    },
    {
      id: 'test_community_report_rejected',
      reporterId: accounts.communityUserId,
      targetType: 'post',
      targetId: 'post_seed_sh_experience',
      reason: `${TEST_MARK} rejected report reason`,
      description: `${TEST_MARK} false alarm report sample`,
      status: 'rejected',
      handledAction: 'dismissed',
      handledRemark: `${TEST_MARK} report rejected after review`,
      handledAt: date('2026-05-16T15:00:00.000Z'),
      handledById: base.pcAdminId
    }
  ] as const

  for (const report of communityReports) {
    await prisma.communityReport.upsert({
      where: { id: report.id },
      update: report,
      create: report
    })
  }

  const auditLogs = [
    {
      id: 'test_audit_log_system_account_status',
      module: 'system',
      action: 'system.account.status.update',
      actorId: base.pcAdminId,
      actorPhone: BASE_ACCOUNT_PHONES.pcAdmin,
      actorName: `${TEST_MARK} PC Admin`,
      targetType: 'account',
      targetId: accounts.mobileApplicantId,
      reason: `${TEST_MARK} 停用测试账号样例`,
      before: json({ status: 'active' }),
      after: json({ status: 'disabled' }),
      metadata: json({ accountPhone: '13800010005', source: 'manual_verification_seed' }),
      createdAt: date('2026-05-17T11:00:00.000Z')
    },
    {
      id: 'test_audit_log_system_role_permissions',
      module: 'system',
      action: 'system.role.permissions.update',
      actorId: base.pcAdminId,
      actorPhone: BASE_ACCOUNT_PHONES.pcAdmin,
      actorName: `${TEST_MARK} PC Admin`,
      targetType: 'role',
      targetId: 'pc_admin',
      reason: `${TEST_MARK} 调整 PC 管理端动作权限`,
      before: json({ permissions: ['dashboard.view', 'system.accounts.manage'] }),
      after: json({ permissions: ['dashboard.view', 'system.accounts.manage', 'system.settings.manage', 'system.audit.view'] }),
      metadata: json({ roleCode: 'pc_admin', source: 'manual_verification_seed' }),
      createdAt: date('2026-05-17T11:05:00.000Z')
    },
    {
      id: 'test_audit_log_system_settings',
      module: 'system',
      action: 'system.settings.update',
      actorId: base.pcAdminId,
      actorPhone: BASE_ACCOUNT_PHONES.pcAdmin,
      actorName: `${TEST_MARK} PC Admin`,
      targetType: 'system_setting',
      targetId: 'map',
      reason: `${TEST_MARK} 更新地图解析配置`,
      before: json({ provider: 'amap', geocodeEnabled: false }),
      after: json({ provider: 'amap', geocodeEnabled: true }),
      metadata: json({ category: 'map', source: 'manual_verification_seed' }),
      createdAt: date('2026-05-17T11:10:00.000Z')
    },
    {
      id: 'test_audit_log_system_audit_export',
      module: 'system',
      action: 'system.audit_logs.export',
      actorId: base.pcAdminId,
      actorPhone: BASE_ACCOUNT_PHONES.pcAdmin,
      actorName: `${TEST_MARK} PC Admin`,
      targetType: 'admin_audit_log_export',
      targetId: 'TEST-AUDIT-EXPORT-001',
      reason: 'audit log export',
      before: Prisma.JsonNull,
      after: json({ exportBatchNo: 'TEST-AUDIT-EXPORT-001' }),
      metadata: json({ module: 'system', pageSize: 1000, source: 'manual_verification_seed' }),
      createdAt: date('2026-05-17T11:12:00.000Z')
    },
    {
      id: 'test_audit_log_content_page_publish',
      module: 'content',
      action: 'content.page.publish',
      actorId: accounts.contentAdminId,
      actorPhone: '13900010002',
      actorName: `${TEST_MARK} Content Admin`,
      targetType: 'content_page',
      targetId: 'home',
      reason: `${TEST_MARK} 首页发布测试样例`,
      before: json({ status: 'draft', publishedVersionNo: 1 }),
      after: json({ status: 'published', publishedVersionNo: 2 }),
      metadata: json({ pageKey: 'home', versionNo: 2, source: 'manual_verification_seed' }),
      createdAt: date('2026-05-17T09:20:00.000Z')
    },
    {
      id: 'test_audit_log_content_agreement',
      module: 'content',
      action: 'content.agreement.update',
      actorId: accounts.contentAdminId,
      actorPhone: '13900010002',
      actorName: `${TEST_MARK} Content Admin`,
      targetType: 'agreement_version',
      targetId: 'user_agreement:v2026.05-test-1',
      reason: `${TEST_MARK} 用户协议测试版更新`,
      before: json({ status: 'draft' }),
      after: json({ status: 'published' }),
      metadata: json({ type: 'user_agreement', version: 'v2026.05-test-1', source: 'manual_verification_seed' }),
      createdAt: date('2026-05-17T09:00:00.000Z')
    },
    {
      id: 'test_audit_log_community_topic',
      module: 'community',
      action: 'community.topic.update',
      actorId: accounts.contentAdminId,
      actorPhone: '13900010002',
      actorName: `${TEST_MARK} Content Admin`,
      targetType: 'community_topic',
      targetId: `${TEST_MARK} 新手租车`,
      reason: `${TEST_MARK} 调整话题排序`,
      before: json({ sort: 3, active: true }),
      after: json({ sort: 1, active: true }),
      metadata: json({ name: `${TEST_MARK} 新手租车`, source: 'manual_verification_seed' }),
      createdAt: date('2026-05-17T10:30:00.000Z')
    },
    {
      id: 'test_audit_log_notifications_retry',
      module: 'notifications',
      action: 'notifications.message.retry',
      actorId: accounts.contentAdminId,
      actorPhone: '13900010002',
      actorName: `${TEST_MARK} Content Admin`,
      targetType: 'notification_message',
      targetId: 'test_notification_failed',
      reason: `${TEST_MARK} 重试短信通知`,
      before: json({ status: 'failed', retryCount: 2 }),
      after: json({ status: 'sent', retryCount: 3 }),
      metadata: json({ channel: 'sms', source: 'manual_verification_seed' }),
      createdAt: date('2026-05-17T11:20:00.000Z')
    },
    {
      id: 'test_audit_log_finance_guarantee',
      module: 'finance',
      action: 'finance.guarantee.create',
      actorId: accounts.financeAdminId,
      actorPhone: '13900010001',
      actorName: `${TEST_MARK} Finance Admin`,
      targetType: 'order_guarantee_ledger',
      targetId: 'test_guarantee_frozen',
      reason: `${TEST_MARK} 创建保证金台账`,
      before: Prisma.JsonNull,
      after: json({ guaranteeNo: 'TEST-GUA-001', status: 'frozen' }),
      metadata: json({ orderNo: 'TEST-ORDER-006', source: 'manual_verification_seed' }),
      createdAt: date('2026-05-17T11:25:00.000Z')
    },
    {
      id: 'test_audit_log_vehicle_status',
      module: 'vehicles',
      action: 'vehicles.status.update',
      actorId: accounts.storeOperatorId,
      actorPhone: '13900010003',
      actorName: `${TEST_MARK} Store Operator`,
      targetType: 'vehicle',
      targetId: resources.partnerVehicleId ?? 'vehicle_001',
      reason: `${TEST_MARK} 调整车辆状态为维护`,
      before: json({ status: 'available' }),
      after: json({ status: 'maintenance' }),
      metadata: json({ source: 'manual_verification_seed' }),
      createdAt: date('2026-05-17T11:28:00.000Z')
    }
  ] as const

  for (const log of auditLogs) {
    await prisma.adminAuditLog.upsert({
      where: { id: log.id },
      update: log,
      create: log
    })
  }
}

export async function seedManualVerificationData(prisma: PrismaClient, base: ManualSeedBaseContext) {
  assertTestDataMutationAllowed()
  const accounts = await seedManualAccounts(prisma)
  await seedSystemSettings(prisma, base.pcAdminId)
  const resources = await seedOperationalResources(prisma, accounts)
  await seedMembershipOperationalData(prisma, accounts)
  const orders = await seedOrdersFinanceAndFulfillmentOperationalData(prisma, base, accounts, resources)
  await seedOrderAftersaleOperationalData(prisma, base, accounts, resources, orders)
  await seedHostingOperationalData(prisma, base, accounts, resources, orders)
  await seedCrowdfundingOperationalData(prisma, accounts)
  await seedCampsiteAndTourOperationalData(prisma, accounts)
  await seedEnterpriseBookingOperationalData(prisma, base, accounts)
  await seedSystemAndMarketingOperationalData(prisma, base, accounts, resources, orders)
}

async function main() {
  assertTestDataMutationAllowed()
  const prisma = new PrismaClient()

  try {
    const base = await resolveBaseContext(prisma)
    await seedManualVerificationData(prisma, base)
    const [orders, payments, fulfillmentTasks] = await Promise.all([
      prisma.order.count({ where: { orderNo: { startsWith: 'TEST-ORDER-' } } }),
      prisma.payment.count({ where: { paymentNo: { startsWith: 'TEST-PAY-' } } }),
      prisma.fulfillmentTask.count({ where: { taskNo: { startsWith: 'TEST-TASK-' } } })
    ])
    console.log(
      JSON.stringify({
        status: 'manual-verification-seed-complete',
        orders,
        payments,
        fulfillmentTasks
      })
    )
  } finally {
    await prisma.$disconnect()
  }
}

const isDirectRun =
  process.argv[1] !== undefined &&
  path.resolve(process.cwd(), process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectRun) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  })
}

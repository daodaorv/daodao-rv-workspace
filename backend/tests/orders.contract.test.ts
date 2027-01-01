import { couponValidity } from './helpers/contract-dates.js'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import type { Prisma } from '@prisma/client'
import { memoryOss } from './fixtures/oss-config-mock.js'

vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))

let app: Awaited<ReturnType<typeof createApp>>
let customerAccountId = ''
let accessToken = ''
let adminToken = ''
async function createOcrToken(name = '张三') {
  const ids = await Promise.all(['front', 'back'].map(async side => (await prisma.fileAsset.create({ data: { kind: 'image', url: `https://example.com/${side}.jpg`, path: `${side}.jpg`, filename: `${side}.jpg`, mimeType: 'image/jpeg', size: 100, uploadedBy: customerAccountId, storageProvider: 'oss', objectKey: `private/users/${customerAccountId}/driver-license/${side}.jpg` } })).id))
  const session = await prisma.driverLicenseOcrSession.create({ data: { accountId: customerAccountId, frontAssetId: ids[0]!, backAssetId: ids[1]!, licenseNo: '330102199001011234', name, carClass: 'C1', validTo: new Date('2030-12-31T00:00:00.000Z'), expiresAt: new Date(Date.now() + 600000) } })
  return session.id
}
const ORDER_NO_PATTERN = /^DD\d{8}[A-Z0-9]{6}$/
const RENTAL_INSURANCE_PLAN_NAME = '测试租赁基础险'
const RENTAL_ADDITIONAL_SERVICE = {
  id: 'gps_navigation',
  name: 'GPS导航',
  quantity: 1,
  perDay: true,
  price: 20
}


async function login(phone = '13800000000') {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: {
      phone,
      password: 'Passw0rd!'
    }
  })

  expect(response.statusCode).toBe(200)
  const payload = response.json()
  expect(payload.code).toBe(0)
  return payload.data.token as string
}

async function snapshotOrderTransactionRecords(orderId: string) {
  const [orderCount, paymentCount, paymentRefundCount, orderStatusLogCount, fulfillmentTaskCount] = await Promise.all([
    prisma.order.count({ where: { id: orderId } }),
    prisma.payment.count({ where: { orderId } }),
    prisma.paymentRefund.count({ where: { orderId } }),
    prisma.orderStatusLog.count({ where: { orderId } }),
    prisma.fulfillmentTask.count({ where: { orderId } })
  ])

  return {
    orderCount,
    paymentCount,
    paymentRefundCount,
    orderStatusLogCount,
    fulfillmentTaskCount
  }
}

async function snapshotOrderHideProtectedRecords(orderId: string, orderNo: string) {
  const [order, payments, paymentRefunds, orderStatusLogs, fulfillmentTasks, vehicleLocks] = await Promise.all([
    prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      select: {
        id: true,
        orderNo: true,
        accountId: true,
        vehicleId: true,
        pickupStoreId: true,
        returnStoreId: true,
        pickupTime: true,
        returnTime: true,
        status: true,
        totalAmount: true,
        actualAmount: true,
        insuranceType: true,
        insurancePlanName: true,
        additionalServices: true,
        serviceFee: true,
        couponId: true,
        remarks: true,
        contactName: true,
        contactPhone: true,
        contactIdCard: true,
        contactDriverLicense: true,
        archivedAt: true,
        archivedById: true,
        archiveReason: true,
        createdAt: true
      }
    }),
    prisma.payment.findMany({ where: { orderId }, orderBy: { id: 'asc' } }),
    prisma.paymentRefund.findMany({ where: { orderId }, orderBy: { id: 'asc' } }),
    prisma.orderStatusLog.findMany({ where: { orderId }, orderBy: { id: 'asc' } }),
    prisma.fulfillmentTask.findMany({ where: { orderId }, orderBy: { id: 'asc' } }),
    prisma.vehicleLock.findMany({ where: { orderNo }, orderBy: { id: 'asc' } })
  ])

  return {
    order,
    payments,
    paymentRefunds,
    orderStatusLogs,
    fulfillmentTasks,
    vehicleLocks
  }
}

async function withTestTimeout<T>(promise: Promise<T>, message: string, timeoutMs = 3000) {
  let timeoutId: ReturnType<typeof setTimeout> | undefined

  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error(message)), timeoutMs)
      })
    ])
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId)
    }
  }
}

const discountCoupon = { id: 'coupon_vehicle_discount_50' }
const couponDates = { validFrom: true, validTo: true, updatedAt: true }

async function withActiveDiscountCoupon(run: () => Promise<void>) {
  const original = await prisma.coupon.findUniqueOrThrow({ where: discountCoupon, select: couponDates })
  try {
    await prisma.coupon.update({ where: discountCoupon, data: couponValidity() })
    await run()
  } finally {
    const restored = await prisma.coupon.update({ where: discountCoupon, data: original, select: couponDates })
    expect(restored).toEqual(original)
  }
}

async function cleanupOrdersForAccount(accountId: string) {
  const orders = await prisma.order.findMany({
    where: { accountId, orderNo: { not: { startsWith: 'TEST-ACCEPTANCE-' } } },
    select: {
      id: true,
      orderNo: true
    }
  })

  if (orders.length > 0) {
    const orderIds = orders.map((order) => order.id)
    const orderNos = orders.map((order) => order.orderNo)

    const incidents = await prisma.orderIncidentReport.findMany({
      where: { orderId: { in: orderIds } },
      select: { id: true }
    })
    if (incidents.length > 0) {
      await prisma.fileAssetReference.deleteMany({
        where: {
          ownerType: 'order_incident_report',
          ownerId: { in: incidents.map((incident) => incident.id) }
        }
      })
    }

    await prisma.orderIncidentReport.deleteMany({
      where: {
        orderId: {
          in: orderIds
        }
      }
    })

    await prisma.orderExtensionRequest.deleteMany({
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

    await prisma.paymentRefund.deleteMany({
      where: {
        orderId: {
          in: orderIds
        }
      }
    })

    await prisma.orderGuaranteeLedger.deleteMany({
      where: {
        orderId: {
          in: orderIds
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

    await prisma.fileAsset.deleteMany({
      where: {
        uploadedBy: accountId,
        objectKey: { startsWith: 'private/aftersale/' }
      }
    })
  }

  await prisma.vehicleOperationRecord.deleteMany({
    where: {
      createdById: accountId,
      title: {
        contains: 'Order detail timeline'
      }
    }
  })

  await prisma.userCoupon.upsert({
    where: {
      accountId_couponId: {
        accountId,
        couponId: 'coupon_vehicle_discount_50'
      }
    },
    update: {
      status: 'available',
      claimedAt: new Date(),
      usedAt: null,
      orderId: null,
      orderNo: null
    },
    create: {
      accountId,
      couponId: 'coupon_vehicle_discount_50',
      status: 'available',
      claimedAt: new Date()
    }
  })

  await prisma.account.update({
    where: { id: accountId },
    data: {
      status: 'active',
    }
  })

  await prisma.vehicleLock.deleteMany({
    where: { accountId }
  })
}

async function cleanupTestAccountByPhone(phone: string) {
  const account = await prisma.account.findUnique({
    where: { phone },
    select: { id: true }
  })

  if (!account) {
    return
  }

  await cleanupOrdersForAccount(account.id)
  await prisma.session.deleteMany({ where: { accountId: account.id } })
  await prisma.userCoupon.deleteMany({ where: { accountId: account.id } })
  await prisma.account.delete({ where: { id: account.id } })
}

async function registerTestCustomer(phone: string) {
  await cleanupTestAccountByPhone(phone)

  const codeResponse = await app.inject({ method: 'POST', url: '/api/v1/auth/send-code', payload: { phone, type: 'register' } })
  const code = codeResponse.json().data.code

  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: {
      phone,
      code,
      password: 'Passw0rd!',
      nickname: `测试用户${phone.slice(-4)}`
    }
  })

  expect(response.statusCode).toBe(200)
  expect(response.json()).toMatchObject({
    code: 0,
    data: {
      token: expect.any(String)
    }
  })

  const account = await prisma.account.findUniqueOrThrow({
    where: { phone },
    select: { id: true }
  })

  return {
    accountId: account.id,
    token: response.json().data.token as string
  }
}

let orderFixtureSequence = 0

async function createOrderFixture(options: {
  accountId?: string
  status?: string
  customerHiddenAt?: Date | null
  createdAt?: Date
} = {}) {
  orderFixtureSequence += 1

  return prisma.order.create({
    data: {
      orderNo: `DDHIDE${Date.now()}${orderFixtureSequence}`,
      accountId: options.accountId ?? customerAccountId,
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: new Date('2026-04-20T02:00:00.000Z'),
      returnTime: new Date('2026-04-22T02:00:00.000Z'),
      status: options.status ?? 'cancelled',
      totalAmount: 10000,
      actualAmount: 10000,
      insuranceType: 'basic',
      insurancePlanName: RENTAL_INSURANCE_PLAN_NAME,
      additionalServices: [],
      serviceFee: 0,
      contactName: '订单隐藏测试用户',
      contactPhone: '13800000000',
      customerHiddenAt: options.customerHiddenAt ?? null,
      ...(options.createdAt ? { createdAt: options.createdAt } : {})
    }
  })
}

describe('客户租赁交易记录', () => {
  it('逐笔展示渠道和退款，以稳定游标分页并隔离其他用户', async () => {
    const order = await createOrderFixture({ status: 'cancelled', customerHiddenAt: new Date() })
    const other = await prisma.account.findFirstOrThrow({
      where: { id: { not: customerAccountId } },
      select: { id: true }
    })
    const otherOrder = await createOrderFixture({ accountId: other.id })
    const createdAt = new Date('2099-01-01T00:00:00.000Z')
    const [walletPayment, wechatPayment] = await Promise.all([
      prisma.payment.create({ data: { orderId: order.id, orderNo: order.orderNo, paymentNo: `${order.orderNo}-balance`, paymentMethod: 'balance', amount: 2000, status: 'success', paidAt: createdAt, createdAt } }),
      prisma.payment.create({ data: { orderId: order.id, orderNo: order.orderNo, paymentNo: `${order.orderNo}-wechat`, paymentMethod: 'wechat', amount: 8000, status: 'success', paidAt: createdAt, createdAt } }),
      prisma.payment.create({ data: { orderId: order.id, orderNo: order.orderNo, paymentNo: `${order.orderNo}-failed`, paymentMethod: 'wechat', amount: 10000, status: 'failed', createdAt } }),
      prisma.payment.create({ data: { orderId: otherOrder.id, orderNo: otherOrder.orderNo, paymentNo: `${otherOrder.orderNo}-wechat`, paymentMethod: 'wechat', amount: 10000, status: 'success', paidAt: createdAt, createdAt } })
    ])
    const refund = await prisma.paymentRefund.create({ data: {
      orderId: order.id, orderNo: order.orderNo, accountId: customerAccountId, paymentId: wechatPayment.id,
      paymentNo: wechatPayment.paymentNo, refundNo: `${order.orderNo}-refund`, amount: 5000, status: 'succeeded',
      reason: '隔离测试退款', succeededAt: createdAt, createdAt
    } })
    const balanceBefore = await prisma.account.findUniqueOrThrow({ where: { id: customerAccountId }, select: { balance: true } })
    const headers = { authorization: `Bearer ${accessToken}` }
    const first = await app.inject({ method: 'GET', url: '/api/v1/wallet/order-transactions?limit=2', headers })
    expect(first.statusCode).toBe(200)
    const firstPage = first.json().data
    expect(firstPage.list).toHaveLength(2)
    expect(firstPage.nextCursor).toEqual(expect.any(String))
    const second = await app.inject({ method: 'GET', url: `/api/v1/wallet/order-transactions?limit=2&cursor=${firstPage.nextCursor}`, headers })
    expect(second.statusCode).toBe(200)
    const entries = [...firstPage.list, ...second.json().data.list].filter(item => item.orderNo === order.orderNo)
    expect(entries).toHaveLength(3)
    expect(entries).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'payment', paymentNo: walletPayment.paymentNo, method: 'balance', amountCents: 2000 }),
      expect.objectContaining({ kind: 'payment', paymentNo: wechatPayment.paymentNo, method: 'wechat', amountCents: 8000 }),
      expect.objectContaining({ kind: 'refund', paymentNo: wechatPayment.paymentNo, refundNo: refund.refundNo, method: 'wechat', amountCents: 5000, status: 'succeeded' })
    ]))
    expect([...firstPage.list, ...second.json().data.list].some(item => item.orderNo === otherOrder.orderNo)).toBe(false)
    const invalidCursor = await app.inject({ method: 'GET', url: '/api/v1/wallet/order-transactions?cursor=invalid', headers })
    expect(invalidCursor.statusCode).toBe(400)

    const detail = await app.inject({ method: 'GET', url: `/api/v1/orders/${order.orderNo}`, headers })
    expect(detail.statusCode).toBe(200)
    expect(detail.json().data.paymentItems).toHaveLength(2)
    expect(detail.json().data.refundItems).toMatchObject([{ refundNo: refund.refundNo, method: 'wechat', amountCents: 5000 }])
    expect(await prisma.account.findUniqueOrThrow({ where: { id: customerAccountId }, select: { balance: true } })).toEqual(balanceBefore)
  })
})

async function createPendingOrder(shareTicket?: string) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/orders',
    headers: {
      authorization: `Bearer ${accessToken}`
    },
    payload: {
      shareTicket,
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: '2026-04-20 10:00:00',
      returnTime: '2026-04-22 10:00:00',
      insuranceType: 'basic',
      rentalNoticeVersion: '2026.04.17',
      rentalNoticeAccepted: true,
      insurancePlanName: RENTAL_INSURANCE_PLAN_NAME,
      additionalServices: [RENTAL_ADDITIONAL_SERVICE],
      couponId: '',
      remarks: '租车人：张三，电话：13800000000',
      contactInfo: {
        name: '张三',
        phone: '13800000000',
        idCard: '330102199001011234',
        ocrToken: await createOcrToken()
      }
    }
  })

  expect(response.statusCode).toBe(200)
  const payload = response.json()
  expect(payload).toMatchObject({
    code: 0,
    message: 'success',
    data: {
      id: expect.any(String),
      orderNo: expect.stringMatching(ORDER_NO_PATTERN),
      status: {
        code: 'pending',
        name: '待支付'
      },
      vehicle: {
        id: 'vehicle_001'
      },
      pickupStore: {
        id: 'store_hz_001'
      },
      returnStore: {
        id: 'store_hz_001'
      },
      couponId: null,
      insurancePlanName: RENTAL_INSURANCE_PLAN_NAME,
      insurancePlan: {
        id: 'basic',
        name: RENTAL_INSURANCE_PLAN_NAME,
        fee: 100
      },
      additionalServices: [
        {
          id: 'gps_navigation',
          name: 'GPS导航',
          quantity: 1,
          perDay: true,
          price: 20,
          totalPrice: 40
        }
      ],
      serviceFee: 40,
      actualAmount: expect.any(Number)
    }
  })

  return payload.data as {
    id: string
    orderNo: string
    actualAmount: number
  }
}

async function createIncidentAssets(orderId: string, count = 6) {
  return Promise.all(Array.from({ length: count }, (_, index) => prisma.fileAsset.create({
    data: {
      kind: `order-incident-${orderId}`,
      url: '',
      path: `private/aftersale/${orderId}/evidence/test-${index}.jpg`,
      objectKey: `private/aftersale/${orderId}/evidence/test-${index}.jpg`,
      filename: `test-${index}.jpg`,
      mimeType: 'image/jpeg',
      size: 128,
      uploadedBy: customerAccountId,
      storageProvider: 'oss',
      mirrorStatus: 'synced'
    }
  })))
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()

  await prisma.vehicleRentalPriceRule.deleteMany({ where: { OR: [{ id: { startsWith: 'orders-' } }, { id: { startsWith: 'payments-' } }, { id: { startsWith: 'fulfillment-' } }, { id: { startsWith: 'pub-' } }] } })

  const rentalVehicles = await prisma.vehicle.findMany({ where: { businessForms: { array_contains: ['rental'] } }, include: { store: true, brandModelProfile: true } })
  const cityIds = [...new Set(rentalVehicles.map(vehicle => vehicle.store.cityId))]
  const cityModels = [...new Map(rentalVehicles.map(vehicle => [`${vehicle.store.cityId}:${vehicle.brandModelProfileId}`, { cityId: vehicle.store.cityId, brandModelProfileId: vehicle.brandModelProfileId! }])).values()]
  const shared = { active: true, reason: '订单隔离测试', createdById: 'test' }
  await prisma.vehicleRentalPriceRule.create({ data: { id: 'orders-time', name: '订单时段', kind: 'time_factor', factorBasisPoints: 10000,
    amountCents: null, startDate: '2026-01-01', endDate: '2028-12-31', ...shared } })
  await prisma.vehicleRentalPriceRule.create({ data: { id: 'orders-city', name: '订单城市', kind: 'city_factor', factorBasisPoints: 10000,
    amountCents: null, startDate: null, endDate: null, ...shared,
    targets: { create: cityIds.map((cityId, index) => ({ id: `orders-city-target-${index}`, targetKey: `orders-city-${index}`,
      cityId })) } } })
  await prisma.vehicleRentalPriceRule.create({ data: { id: 'orders-add', name: '订单车型调整', kind: 'city_add', factorBasisPoints: null,
    amountCents: 0, startDate: '2026-01-01', endDate: '2028-12-31', ...shared,
    targets: { create: cityModels.map((target, index) => ({ id: `orders-add-target-${index}`, targetKey: `orders-add-${index}`, ...target })) } } })
  await prisma.vehicleRentalPriceRule.create({ data: { id: 'orders-vehicle', name: '订单车辆差额', kind: 'vehicle_add', factorBasisPoints: null,
    amountCents: 0, startDate: '2026-01-01', endDate: '2028-12-31', ...shared,
    targets: { create: rentalVehicles.map((vehicle, index) => ({ id: `orders-vehicle-target-${index}`,
      targetKey: `orders-vehicle-${index}`, vehicleId: vehicle.id })) } } })
  const account = await prisma.account.findUnique({
    where: { phone: '13800000000' }
  })

  if (!account) {
    throw new Error('seeded customer account missing')
  }

  customerAccountId = account.id
  await prisma.vehicle.updateMany({ where: { businessForms: { array_contains: ['rental'] } }, data: { parameters: { licenseTypes: ['C1'] } } })
  accessToken = await login()
  adminToken = await login('13900000000')
})

beforeEach(async () => {
  await cleanupOrdersForAccount(customerAccountId)
})

afterAll(async () => {
  await prisma.vehicleRentalPriceRule.deleteMany({ where: { id: { in: ['orders-time', 'orders-city', 'orders-add', 'orders-vehicle'] } } })
  await cleanupOrdersForAccount(customerAccountId)
  await app.close()
})

describe('orders contract', () => {
  it('正式租车下单与外部委托并发时只有一个入口能占车', async () => {
    vi.stubEnv('HANDOFF_SERVICES_ENABLED','true')
    const pilot = await createApp()
    try {
      const vehicle=await prisma.vehicle.findUniqueOrThrow({where:{id:'vehicle_001'}})
      expect(vehicle.licensePlate).toBeTruthy()
      const storeId=vehicle.storeId, code='order_race_external', notice=await prisma.rentalRuleDocument.findUniqueOrThrow({where:{productType:'vehicle'}})
      await prisma.handoffProject.create({data:{code,currentVersion:1,revisions:{create:{version:1,name:'整备',acceptance:'验收',unit:'occurrence',trigger:'before_pickup_24h',externalCents:200,storeCents:100,actorId:customerAccountId}}}})
      const contactInfo={name:'张三',phone:'13800000000',ocrToken:await createOcrToken()}
      const [rental,external]=await Promise.all([
        pilot.inject({method:'POST',url:'/api/v1/orders',headers:{authorization:`Bearer ${accessToken}`},payload:{vehicleId:vehicle.id,pickupStoreId:storeId,returnStoreId:storeId,pickupTime:'2027-05-20 10:00:00',returnTime:'2027-05-22 10:00:00',rentalNoticeVersion:notice.version,rentalNoticeAccepted:true,insuranceType:'basic',contactInfo}}),
        pilot.inject({method:'POST',url:'/api/admin/v1/handoff-services/orders',headers:{authorization:`Bearer ${adminToken}`},payload:{requestKey:'formal-order-race-external',externalOrderNo:'race-external',vehiclePlate:vehicle.licensePlate,payer:{type:'temporary',name:'委托人',contact:'测试'},plannedPickupAt:'2027-05-20T10:00:00+08:00',inventoryEndAt:'2027-05-22T10:00:00+08:00',lines:[{code,version:1,storeId}]}})
      ])
      expect([rental.statusCode,external.statusCode].sort(),[rental.body,external.body].join(' / ')).toEqual([200,409])
    } finally { await pilot.close(); vi.unstubAllEnvs() }
  })
  it('正式租车下单与门店维修抢占同一车辆时只能成功一笔', async () => {
    const start='2027-04-20T10:00:00+08:00', end='2027-04-22T10:00:00+08:00'
    const headers={authorization:`Bearer ${accessToken}`}
    const vehicleId='vehicle_001', storeId='store_hz_001'
    const notice=await prisma.rentalRuleDocument.findUniqueOrThrow({where:{productType:'vehicle'}})
    const contactInfo={name:'张三',phone:'13800000000',idCard:'330102199001011234',ocrToken:await createOcrToken()}
    const rental=()=>app.inject({method:'POST',url:'/api/v1/orders',headers,payload:{vehicleId,pickupStoreId:storeId,returnStoreId:storeId,pickupTime:'2027-04-20 10:00:00',returnTime:'2027-04-22 10:00:00',rentalNoticeVersion:notice.version,rentalNoticeAccepted:true,insuranceType:'basic',contactInfo}})
    const ops={authorization:`Bearer ${adminToken}`}
    const repair=()=>app.inject({method:'POST',url:'/api/admin/v1/service-work-orders',headers:ops,payload:{serviceType:'repair',vehicleId,publishedAmountCents:0,executorAmountCents:0,inventoryStartAt:start,inventoryEndAt:end}})
    const [order,work]=await Promise.all([rental(),repair()])
    try {
      expect([order.statusCode,work.statusCode].sort(),[order.body,work.body].join(' / ')).toEqual([200,409])
      if(order.statusCode===200) expect((await repair()).statusCode).toBe(409)
      else {
        const retry=await rental()
        expect(retry.statusCode).toBe(409)
        expect(retry.json().message).toContain('库存已锁定')
      }
    } finally {
      if(work.statusCode===200) await app.inject({method:'POST',url:`/api/admin/v1/service-work-orders/${work.json().data.id}/cancel`,headers:ops,payload:{note:'结束库存并发测试'}})
    }
  })
  it('rejects unaccepted, outdated or empty rental notices without creating an order', async () => {
    const notice = await prisma.rentalRuleDocument.findUniqueOrThrow({ where: { productType: 'vehicle' } })
    const before = await prisma.order.count({ where: { accountId: customerAccountId } })
    const payload = {
      vehicleId: 'vehicle_001', pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_001',
      pickupTime: '2026-04-20 10:00:00', returnTime: '2026-04-22 10:00:00',
      rentalNoticeVersion: notice.version, rentalNoticeAccepted: true,
      contactInfo: { name: '须知测试', phone: '13800000000', ocrToken: await createOcrToken('须知测试') }
    }
    const submit = (overrides = {}) => app.inject({
      method: 'POST', url: '/api/v1/orders', headers: { authorization: `Bearer ${accessToken}` },
      payload: { ...payload, ...overrides }
    })
    expect((await submit({ rentalNoticeAccepted: false })).statusCode).toBe(400)
    const stale = await submit({ rentalNoticeVersion: notice.version + '-stale' })
    expect(stale.statusCode, stale.body).toBe(409)
    expect(stale.json().message).toContain('须知版本已更新')
    try {
      await prisma.rentalRuleDocument.update({ where: { id: notice.id }, data: { version: '   ' } })
      const blankVersion = await submit()
      expect(blankVersion.statusCode, blankVersion.body).toBe(409)
      expect(blankVersion.json().message).toContain('须知暂不可用')
      await prisma.rentalRuleDocument.update({ where: { id: notice.id }, data: { version: notice.version, sections: [] } })
      const empty = await submit()
      expect(empty.statusCode, empty.body).toBe(409)
      expect(empty.json().message).toContain('须知暂不可用')
    } finally {
      await prisma.rentalRuleDocument.update({ where: { id: notice.id }, data: { version: notice.version, sections: notice.sections as Prisma.InputJsonValue } })
    }
    expect(await prisma.order.count({ where: { accountId: customerAccountId } })).toBe(before)
  })

  it('caps daily insurance and service charges and keeps their order snapshots after rule changes', async () => {
    const insurance = await prisma.valueFee.findUniqueOrThrow({ where: { code: 'rental-insurance-basic' } })
    const service = await prisma.valueFee.findUniqueOrThrow({ where: { code: 'rental-service-gps-navigation' } })
    try {
      await prisma.valueFee.update({ where: { id: insurance.id }, data: { priceCents: 5000, maxDays: 1 } })
      await prisma.valueFee.update({ where: { id: service.id }, data: { priceCents: 2000, maxDays: 1 } })
      const response = await app.inject({ method: 'POST', url: '/api/v1/orders', headers: { authorization: `Bearer ${accessToken}` }, payload: {
        vehicleId: 'vehicle_001', pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_001',
        pickupTime: '2026-04-20 10:00:00', returnTime: '2026-04-22 10:00:00',
        insuranceType: 'basic', additionalServices: [RENTAL_ADDITIONAL_SERVICE], rentalNoticeVersion: '2026.04.17', rentalNoticeAccepted: true,
        contactInfo: { name: '封顶测试', phone: '13800000000', ocrToken: await createOcrToken('封顶测试') }
      } })
      expect(response.statusCode).toBe(200)
      const id = response.json().data.id as string
      const stored = await prisma.order.findUniqueOrThrow({ where: { id } })
      expect(stored.rentalNoticeVersion).toBe('2026.04.17')
      expect(stored.rentalNoticeAcceptedAt).toEqual(expect.any(Date))
      expect(stored.rentalNoticeAcceptedById).toBe(customerAccountId)
      expect(stored.serviceFee).toBe(2000)
      expect(stored.pricingSnapshot).toMatchObject({ valueFees: { insurance: { maxDays: 1, rentalDays: 2, billableDays: 1, amountCents: 5000 } } })
      await prisma.valueFee.update({ where: { id: insurance.id }, data: { priceCents: 9900, maxDays: null } })
      const detail = await app.inject({ method: 'GET', url: `/api/v1/orders/${id}`, headers: { authorization: `Bearer ${accessToken}` } })
      expect(detail.statusCode).toBe(200)
      expect(detail.json().data.insuranceFee).toBe(50)
      expect(detail.json().data.additionalServices[0]).toMatchObject({ totalPrice: 20, maxDays: 1, billableDays: 1 })
      const adminDetail = await app.inject({ method: 'GET', url: `/api/admin/v1/orders/${id}`, headers: { authorization: `Bearer ${adminToken}` } })
      expect(adminDetail.statusCode).toBe(200)
      expect(adminDetail.json().data.insuranceFee).toBe(50)
      await prisma.order.update({ where: { id }, data: { pricingSnapshot: { valueFees: { insurance: { amountCents: 5000, pricingUnit: 'per_day' }, services: [{ name: '历史服务', amountCents: 2000 }] } } } })
      const legacyDetail = await app.inject({ method: 'GET', url: `/api/v1/orders/${id}`, headers: { authorization: `Bearer ${accessToken}` } })
      expect(legacyDetail.statusCode).toBe(200)
      expect(legacyDetail.json().data.feeItems).toEqual(expect.arrayContaining([
        expect.objectContaining({ feeType: '保障服务', amountCents: 5000 }),
        expect.objectContaining({ name: '历史服务', amountCents: 2000 })
      ]))
      const legacyAdminDetail = await app.inject({ method: 'GET', url: `/api/admin/v1/orders/${id}`, headers: { authorization: `Bearer ${adminToken}` } })
      expect(legacyAdminDetail.statusCode).toBe(200)
      expect(legacyAdminDetail.json().data.feeItems).toEqual(expect.arrayContaining([
        expect.objectContaining({ feeType: '保障服务', amountCents: 5000 }),
        expect.objectContaining({ name: '历史服务', amountCents: 2000 })
      ]))
    } finally {
      await prisma.valueFee.update({ where: { id: insurance.id }, data: { priceCents: insurance.priceCents, maxDays: insurance.maxDays } })
      await prisma.valueFee.update({ where: { id: service.id }, data: { priceCents: service.priceCents, maxDays: service.maxDays } })
    }
  })

  it('rejects the removed flat contact input and requires contactInfo', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/orders',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        vehicleId: 'vehicle_001',
        pickupStoreId: 'store_hz_001',
        returnStoreId: 'store_hz_001',
        pickupTime: '2026-04-20 10:00:00',
        returnTime: '2026-04-22 10:00:00',
        contactName: '旧扁平联系人',
        contactPhone: '13800000000'
      }
    })

    expect(response.statusCode).toBe(400)
    expect(response.json().data).toBeNull()
  })

  it('calculates order price using miniprogram-compatible payload', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/orders/calculate-price',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        vehicleId: 'vehicle_001',
        pickupTime: '2026-04-20 10:00:00',
        returnTime: '2026-04-22 10:00:00',
        insuranceType: 'basic',
        insurancePlanName: RENTAL_INSURANCE_PLAN_NAME,
        additionalServices: [RENTAL_ADDITIONAL_SERVICE]
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        rentalFee: expect.any(Number),
        insuranceFee: 100,
        serviceFee: 40,
        insurancePlan: {
          id: 'basic',
          name: RENTAL_INSURANCE_PLAN_NAME,
          fee: 100
        },
        additionalServices: [
          {
            id: 'gps_navigation',
            name: 'GPS导航',
            quantity: 1,
            perDay: true,
            price: 20,
            totalPrice: 40
          }
        ],
        depositAmount: expect.any(Number),
        totalAmount: expect.any(Number),
        actualAmount: expect.any(Number)
      }
    })
  })

  it('does not charge cross-city return fees for two stores in the same city', async () => {
    const returnStore = await prisma.store.findUniqueOrThrow({ where: { id: 'store_hz_002' } })
    expect(returnStore.cityId).toBe('330100')
    const response = await app.inject({
      method: 'POST', url: '/api/v1/orders/calculate-price',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { vehicleId: 'vehicle_001', pickupStoreId: 'store_hz_001', returnStoreId: returnStore.id,
        pickupTime: '2026-04-20 10:00:00', returnTime: '2026-04-22 10:00:00', insuranceType: 'basic' }
    })
    expect(response.statusCode, response.body).toBe(200)
    expect(response.json().data.crossStoreReturnFee).toBe(0)
  })

  it('attributes a real rental order to the ticket for its vehicle', async () => {
    const sharer = await prisma.account.findFirstOrThrow({ where: { id: { not: customerAccountId } } })
    const ticket = await prisma.shareRecord.create({ data: { id: 'test_vehicle_share_00001', method: 'poster', businessId: 'vehicle_001', scene: 'vehicle', accountId: sharer.id } })
    try {
      const created = await createPendingOrder(ticket.id)
      const order = await prisma.order.findUniqueOrThrow({ where: { id: created.id } })
      expect(order.attributionSnapshot).toMatchObject({ shareTicket: ticket.id, sharerAccountId: sharer.id })
      expect((await prisma.shareRecord.findUniqueOrThrow({ where: { id: ticket.id } })).conversionCount).toBe(1)
    } finally { await prisma.shareRecord.delete({ where: { id: ticket.id } }) }
  })

  it('freezes each vehicle rental fee item for commission calculation', async () => {
    const created = await createPendingOrder()
    const stored = await prisma.order.findUniqueOrThrow({ where: { id: created.id } })
    const snapshot = Array.isArray(stored.commissionFeeSnapshot) ? stored.commissionFeeSnapshot as Array<Record<string, unknown>> : []

    expect(snapshot).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'rental_fee', feeType: 'rental_fee', amountCents: expect.any(Number) }),
      expect.objectContaining({ id: 'insurance_fee', feeType: 'insurance_fee', amountCents: 10000 }),
      expect.objectContaining({ id: 'service_fee:gps_navigation', feeType: 'service_fee', name: 'GPS导航', amountCents: 4000 })
    ]))
    expect(snapshot.filter(item => item.feeType === 'service_fee')).toHaveLength(1)
  })

  it('restores shared coupon dates when the order scenario fails', async () => {
    const original = await prisma.coupon.findUniqueOrThrow({ where: discountCoupon, select: couponDates })
    const failure = new Error('模拟下单失败')
    await expect(withActiveDiscountCoupon(async () => { throw failure })).rejects.toBe(failure)
    expect(await prisma.coupon.findUniqueOrThrow({ where: discountCoupon, select: couponDates })).toEqual(original)
  })

  it('applies a claimed coupon during price calculation', () => withActiveDiscountCoupon(async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/orders/calculate-price',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        vehicleId: 'vehicle_001',
        pickupTime: '2026-04-20 10:00:00',
        returnTime: '2026-04-22 10:00:00',
        insuranceType: 'basic',
        couponId: 'coupon_vehicle_discount_50'
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        couponDiscount: 50,
        totalAmount: expect.any(Number),
        actualAmount: expect.any(Number)
      }
    })
  }))

  it('concurrent orders reserve a claimed coupon once and roll back the rejected order', () => withActiveDiscountCoupon(async () => {
    const submit = (ocrToken: string, index: number) => app.inject({
      method: 'POST',
      url: '/api/v1/orders',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        vehicleId: 'vehicle_001',
        pickupStoreId: 'store_hz_001',
        returnStoreId: 'store_hz_001',
        pickupTime: index ? '2026-04-24 10:00:00' : '2026-04-20 10:00:00',
        returnTime: index ? '2026-04-26 10:00:00' : '2026-04-22 10:00:00',
        insuranceType: 'basic',
        rentalNoticeVersion: '2026.04.17',
        rentalNoticeAccepted: true,
        couponId: 'coupon_vehicle_discount_50',
        remarks: '租车人：张三，电话：13800000000',
        contactInfo: {
          name: '张三',
          phone: '13800000000',
          idCard: '330102199001011234',
          ocrToken
        }
      }
    })

    const tokens = [await createOcrToken(), await createOcrToken()]
    const responses = await Promise.all(tokens.map(submit))
    const response = responses.find(result => result.statusCode === 200)
    const rejected = responses.find(result => [400, 409].includes(result.statusCode))
    expect(responses.map(result => result.statusCode)).toContain(200)
    expect(rejected?.json().message).toContain('优惠券')
    if (!response || !rejected) throw new Error('优惠券并发应只成功一单')
    expect(await prisma.order.count({ where: { accountId: customerAccountId, couponId: 'coupon_vehicle_discount_50' } })).toBe(1)
    expect(await prisma.driverLicenseOcrSession.count({ where: { id: { in: tokens } } })).toBe(1)
    const payload = response.json()
    expect(payload).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        orderNo: expect.stringMatching(ORDER_NO_PATTERN),
        couponId: 'coupon_vehicle_discount_50',
        totalAmount: expect.any(Number),
        actualAmount: expect.any(Number)
      }
    })

    const orderNo = payload.data.orderNo as string
    const userCoupon = await prisma.userCoupon.findUnique({
      where: {
        accountId_couponId: {
          accountId: customerAccountId,
          couponId: 'coupon_vehicle_discount_50'
        }
      }
    })

    expect(userCoupon).toMatchObject({
      status: 'used',
      orderNo
    })
  }))

  it('creates an unpaid unconfirmed order without a vehicle lock and returns list/detail/status dictionaries', async () => {
    const createdOrder = await createPendingOrder()

    const lock = await prisma.vehicleLock.findFirst({
      where: {
        accountId: customerAccountId,
        orderNo: createdOrder.orderNo,
        releasedAt: null
      }
    })

    expect(lock).toBeNull()

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/orders',
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        orders: [
          {
            id: createdOrder.id,
            orderNo: createdOrder.orderNo,
            status: {
              code: 'pending',
              name: '待支付'
            },
            vehicle: {
              id: 'vehicle_001',
              name: expect.any(String)
            },
            pickupStore: {
              id: 'store_hz_001'
            },
            returnStore: {
              id: 'store_hz_001'
            },
            insurancePlanName: RENTAL_INSURANCE_PLAN_NAME,
            insurancePlan: {
              id: 'basic',
              name: RENTAL_INSURANCE_PLAN_NAME,
              fee: 100
            },
            additionalServices: [
              {
                id: 'gps_navigation',
                name: 'GPS导航',
                quantity: 1,
                perDay: true,
                price: 20,
                totalPrice: 40
              }
            ],
            serviceFee: 40,
            totalAmount: expect.any(Number),
            actualAmount: expect.any(Number)
          }
        ],
        pagination: {
          current: 1,
          pageSize: 20,
          total: 1,
          pages: 1
        }
      }
    })

    const detailByIdResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/orders/${createdOrder.id}`,
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(detailByIdResponse.statusCode).toBe(200)
    expect(detailByIdResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: createdOrder.id,
        orderNo: createdOrder.orderNo,
        status: {
          code: 'pending',
          name: '待支付'
        },
        vehicle: {
          id: 'vehicle_001'
        },
        pickupStore: {
          id: 'store_hz_001'
        },
        returnStore: {
          id: 'store_hz_001'
        },
        insurancePlanName: RENTAL_INSURANCE_PLAN_NAME,
        insurancePlan: {
          id: 'basic',
          name: RENTAL_INSURANCE_PLAN_NAME,
          fee: 100
        },
        additionalServices: [
          {
            id: 'gps_navigation',
            name: 'GPS导航',
            quantity: 1,
            perDay: true,
            price: 20,
            totalPrice: 40
          }
        ],
        serviceFee: 40,
        pickupTime: expect.any(String),
        returnTime: expect.any(String),
        createdAt: expect.any(String)
      }
    })

    const detailByOrderNoResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/orders/${createdOrder.orderNo}`,
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(detailByOrderNoResponse.statusCode).toBe(200)
    expect(detailByOrderNoResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: createdOrder.id,
        orderNo: createdOrder.orderNo
      }
    })

    const statusesResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/orders/statuses',
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(statusesResponse.statusCode).toBe(200)
    expect(statusesResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: [
        { code: 'pending', name: '待支付' },
        { code: 'paid', name: '已支付，待确认' },
        { code: 'confirmed', name: '已确认' },
        { code: 'ready', name: '已确认，待取车' },
        { code: 'in_use', name: '使用中' },
        { code: 'suspended', name: '还车异常处理中' },
        { code: 'settled_pending_payment', name: '异常费用待补款' },
        { code: 'completed', name: '已完成' },
        { code: 'cancelled', name: '已取消' },
        { code: 'refunded', name: '已退款' }
      ]
    })
  })

  it('hides only the current customer\'s terminal order', async () => {
    const otherCustomerPhone = '13600000004'
    const otherCustomer = await registerTestCustomer(otherCustomerPhone)

    try {
      const ownTerminalOrders = await Promise.all(
        ['cancelled', 'completed', 'refunded'].map((status) => createOrderFixture({ status }))
      )

      for (const order of ownTerminalOrders) {
        const response = await app.inject({
          method: 'POST',
          url: `/api/v1/orders/${order.id}/hide`,
          headers: {
            authorization: `Bearer ${accessToken}`
          }
        })

        expect(response.statusCode).toBe(200)
        const payload = response.json()
        expect(payload).toMatchObject({
          code: 0,
          message: 'success',
          data: {
            id: order.id,
            hidden: true,
            customerHiddenAt: expect.any(String)
          }
        })

        const persisted = await prisma.order.findUniqueOrThrow({
          where: { id: order.id },
          select: { customerHiddenAt: true }
        })
        expect(persisted.customerHiddenAt?.toISOString()).toBe(payload.data.customerHiddenAt)
      }

      const otherOrder = await createOrderFixture({
        accountId: otherCustomer.accountId,
        status: 'completed'
      })
      const inaccessibleOrderIds = [otherOrder.id, 'unknown-customer-order-id']

      for (const action of ['hide', 'unhide']) {
        for (const orderId of inaccessibleOrderIds) {
          const response = await app.inject({
            method: 'POST',
            url: `/api/v1/orders/${orderId}/${action}`,
            headers: {
              authorization: `Bearer ${accessToken}`
            }
          })

          expect(response.statusCode).toBe(404)
          expect(response.json()).toMatchObject({
            code: 404,
            data: null
          })
        }
      }

      await expect(prisma.order.findUniqueOrThrow({
        where: { id: otherOrder.id },
        select: { customerHiddenAt: true }
      })).resolves.toEqual({ customerHiddenAt: null })

      const mobileAdminToken = await login('13700000000')
      const originalOrderFindFirst = prisma.order.findFirst
      const orderLookupSpy = vi.spyOn(prisma.order, 'findFirst').mockRejectedValue(
        new Error('customer hide actions must reject admins before looking up the order')
      )

      try {
        for (const actorToken of [adminToken, mobileAdminToken]) {
          for (const action of ['hide', 'unhide']) {
            const response = await app.inject({
              method: 'POST',
              url: `/api/v1/orders/${ownTerminalOrders[0].id}/${action}`,
              headers: {
                authorization: `Bearer ${actorToken}`
              }
            })

            expect(response.statusCode).toBe(403)
            expect(response.json()).toMatchObject({
              code: 403,
              data: null
            })
          }
        }

        expect(orderLookupSpy).not.toHaveBeenCalled()
      } finally {
        vi.restoreAllMocks()
        prisma.order.findFirst = originalOrderFindFirst
      }
    } finally {
      await cleanupTestAccountByPhone(otherCustomerPhone)
    }
  })

  it('rejects hiding an active order with 409', async () => {
    const createdOrder = await createPendingOrder()
    const beforeOrder = await prisma.order.findUniqueOrThrow({ where: { id: createdOrder.id } })
    const beforeProtectedRecords = await snapshotOrderHideProtectedRecords(
      createdOrder.id,
      createdOrder.orderNo
    )

    const hideResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/orders/${createdOrder.id}/hide`,
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(hideResponse.statusCode).toBe(409)
    expect(hideResponse.json()).toMatchObject({
      code: 409,
      data: null
    })
    await expect(prisma.order.findUniqueOrThrow({
      where: { id: createdOrder.id }
    })).resolves.toEqual(beforeOrder)
    await expect(snapshotOrderHideProtectedRecords(
      createdOrder.id,
      createdOrder.orderNo
    )).resolves.toEqual(beforeProtectedRecords)

    await prisma.order.update({
      where: { id: createdOrder.id },
      data: { customerHiddenAt: new Date('2026-07-14T06:00:00.000Z') }
    })

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const unhideResponse = await app.inject({
        method: 'POST',
        url: `/api/v1/orders/${createdOrder.id}/unhide`,
        headers: {
          authorization: `Bearer ${accessToken}`
        }
      })

      expect(unhideResponse.statusCode).toBe(200)
      expect(unhideResponse.json()).toMatchObject({
        code: 0,
        data: {
          id: createdOrder.id,
          hidden: false,
          customerHiddenAt: null
        }
      })
    }

    await expect(prisma.order.findUniqueOrThrow({
      where: { id: createdOrder.id },
      select: { status: true, customerHiddenAt: true }
    })).resolves.toEqual({ status: 'pending', customerHiddenAt: null })
  })

  it('keeps hide and unhide idempotent without touching transaction children', async () => {
    const createdOrder = await createPendingOrder()
    const originalHiddenAt = new Date('2026-07-14T06:30:00.000Z')
    await prisma.order.update({
      where: { id: createdOrder.id },
      data: {
        status: 'completed',
        customerHiddenAt: originalHiddenAt
      }
    })

    const payment = await prisma.payment.create({
      data: {
        paymentNo: `PMHIDE${createdOrder.orderNo}`,
        orderId: createdOrder.id,
        orderNo: createdOrder.orderNo,
        paymentMethod: 'balance',
        amount: 10000,
        status: 'success',
        paidAt: new Date('2026-07-14T05:00:00.000Z')
      }
    })
    await prisma.paymentRefund.create({
      data: {
        refundNo: `RFHIDE${createdOrder.orderNo}`,
        paymentId: payment.id,
        paymentNo: payment.paymentNo,
        orderId: createdOrder.id,
        orderNo: createdOrder.orderNo,
        accountId: customerAccountId,
        amount: 1000,
        reason: '订单隐藏幂等合同测试',
        status: 'succeeded',
        reviewedAt: new Date('2026-07-14T05:30:00.000Z'),
        reviewedById: customerAccountId
      }
    })
    await prisma.fulfillmentTask.create({
      data: {
        taskNo: `TKHIDE${createdOrder.orderNo}`,
        orderId: createdOrder.id,
        taskType: 'return',
        status: 'completed',
        createdById: customerAccountId,
        completedAt: new Date('2026-07-14T05:45:00.000Z'),
        lastNote: '订单隐藏幂等合同测试'
      }
    })

    const beforeSnapshot = await snapshotOrderHideProtectedRecords(
      createdOrder.id,
      createdOrder.orderNo
    )
    expect(beforeSnapshot.payments).toHaveLength(1)
    expect(beforeSnapshot.paymentRefunds).toHaveLength(1)
    expect(beforeSnapshot.orderStatusLogs.length).toBeGreaterThan(0)
    expect(beforeSnapshot.fulfillmentTasks).toHaveLength(1)
    expect(beforeSnapshot.vehicleLocks).toHaveLength(0)

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const hideResponse = await app.inject({
        method: 'POST',
        url: `/api/v1/orders/${createdOrder.id}/hide`,
        headers: {
          authorization: `Bearer ${accessToken}`
        }
      })

      expect(hideResponse.statusCode).toBe(200)
      expect(hideResponse.json()).toMatchObject({
        code: 0,
        data: {
          id: createdOrder.id,
          hidden: true,
          customerHiddenAt: originalHiddenAt.toISOString()
        }
      })
    }

    await expect(prisma.order.findUniqueOrThrow({
      where: { id: createdOrder.id },
      select: { customerHiddenAt: true }
    })).resolves.toEqual({ customerHiddenAt: originalHiddenAt })

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const unhideResponse = await app.inject({
        method: 'POST',
        url: `/api/v1/orders/${createdOrder.id}/unhide`,
        headers: {
          authorization: `Bearer ${accessToken}`
        }
      })

      expect(unhideResponse.statusCode).toBe(200)
      expect(unhideResponse.json()).toMatchObject({
        code: 0,
        data: {
          id: createdOrder.id,
          hidden: false,
          customerHiddenAt: null
        }
      })
    }

    await expect(snapshotOrderHideProtectedRecords(
      createdOrder.id,
      createdOrder.orderNo
    )).resolves.toEqual(beforeSnapshot)
    await expect(prisma.order.findUniqueOrThrow({
      where: { id: createdOrder.id },
      select: { status: true, customerHiddenAt: true }
    })).resolves.toEqual({ status: 'completed', customerHiddenAt: null })

    const originalOrderUpdateMany = prisma.order.updateMany
    let updateManySpy: { mockRestore: () => void } | null = null
    let rowLockTransaction: Promise<unknown> | null = null
    const pendingConcurrentHideRequests: Promise<unknown>[] = []
    let releaseRowLock = () => {}
    let signalRowLocked = () => {}
    const rowLocked = new Promise<void>((resolve) => {
      signalRowLocked = resolve
    })
    const rowLockRelease = new Promise<void>((resolve) => {
      releaseRowLock = resolve
    })

    try {
      rowLockTransaction = prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT \`id\` FROM \`Order\` WHERE \`id\` = ${createdOrder.id} FOR UPDATE`
        signalRowLocked()
        await rowLockRelease
      })
      await withTestTimeout(rowLocked, 'timed out acquiring the order row lock')

      let updateManyCallCount = 0
      let signalFirstUpdateManyStarted: (requestedHiddenAt: Date | null) => void = () => {}
      let signalBothUpdateManyStarted = () => {}
      const firstUpdateManyStarted = new Promise<Date | null>((resolve) => {
        signalFirstUpdateManyStarted = resolve
      })
      const bothUpdateManyStarted = new Promise<void>((resolve) => {
        signalBothUpdateManyStarted = resolve
      })

      updateManySpy = vi.spyOn(prisma.order, 'updateMany').mockImplementation((args) => {
        updateManyCallCount += 1
        if (updateManyCallCount === 1) {
          signalFirstUpdateManyStarted(
            args.data.customerHiddenAt instanceof Date ? args.data.customerHiddenAt : null
          )
        }
        if (updateManyCallCount === 2) {
          signalBothUpdateManyStarted()
        }
        return originalOrderUpdateMany(args)
      })

      const firstConcurrentHide = app.inject({
        method: 'POST',
        url: `/api/v1/orders/${createdOrder.id}/hide`,
        headers: {
          authorization: `Bearer ${accessToken}`
        }
      })
      pendingConcurrentHideRequests.push(firstConcurrentHide)
      const firstRequestedHiddenAt = await withTestTimeout(
        firstUpdateManyStarted,
        'first hide did not reach order.updateMany'
      )
      if (!firstRequestedHiddenAt) {
        throw new Error('first hide did not provide a customerHiddenAt timestamp')
      }

      const firstRequestedHiddenAtMs = firstRequestedHiddenAt.getTime()
      await withTestTimeout(new Promise<void>((resolve) => {
        const waitForNextClockTick = () => {
          if (Date.now() > firstRequestedHiddenAtMs) {
            resolve()
            return
          }
          setImmediate(waitForNextClockTick)
        }
        waitForNextClockTick()
      }), 'system clock did not advance past the first hide timestamp')

      const secondConcurrentHide = app.inject({
        method: 'POST',
        url: `/api/v1/orders/${createdOrder.id}/hide`,
        headers: {
          authorization: `Bearer ${accessToken}`
        }
      })
      pendingConcurrentHideRequests.push(secondConcurrentHide)
      const pendingConcurrentHideResponses = Promise.all([firstConcurrentHide, secondConcurrentHide])

      await withTestTimeout(bothUpdateManyStarted, 'concurrent hides did not both reach order.updateMany')
      releaseRowLock()
      await rowLockTransaction

      const concurrentHideResponses = await withTestTimeout(
        pendingConcurrentHideResponses,
        'concurrent hide requests did not settle'
      )
      expect(concurrentHideResponses.map((response) => response.statusCode)).toEqual([200, 200])
      const concurrentlyPersistedOrder = await prisma.order.findUniqueOrThrow({
        where: { id: createdOrder.id },
        select: { customerHiddenAt: true }
      })
      const persistedHiddenAt = concurrentlyPersistedOrder.customerHiddenAt?.toISOString()
      expect(new Set(concurrentHideResponses.map((response) => response.json().data.customerHiddenAt)))
        .toEqual(new Set([persistedHiddenAt]))
    } finally {
      releaseRowLock()
      if (rowLockTransaction) {
        await Promise.allSettled([rowLockTransaction])
      }
      await Promise.allSettled(pendingConcurrentHideRequests)
      updateManySpy?.mockRestore()
      prisma.order.updateMany = originalOrderUpdateMany
    }

    const finalUnhideResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/orders/${createdOrder.id}/unhide`,
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })
    expect(finalUnhideResponse.statusCode).toBe(200)
    await expect(snapshotOrderHideProtectedRecords(
      createdOrder.id,
      createdOrder.orderNo
    )).resolves.toEqual(beforeSnapshot)
  })

  it('filters visible hidden and all order lists for the current customer', async () => {
    const otherCustomerPhone = '13600000005'
    const otherCustomer = await registerTestCustomer(otherCustomerPhone)

    try {
      const visibleOrder = await createOrderFixture({
        status: 'cancelled',
        createdAt: new Date('2026-07-10T08:00:00.000Z')
      })
      const hiddenCompletedOrder = await createOrderFixture({
        status: 'completed',
        customerHiddenAt: new Date('2026-07-11T08:00:00.000Z'),
        createdAt: new Date('2026-07-11T08:00:00.000Z')
      })
      const hiddenRefundedOrder = await createOrderFixture({
        status: 'refunded',
        customerHiddenAt: new Date('2026-07-12T08:00:00.000Z'),
        createdAt: new Date('2026-07-12T08:00:00.000Z')
      })
      const otherCustomerOrder = await createOrderFixture({
        accountId: otherCustomer.accountId,
        status: 'completed',
        createdAt: new Date('2026-07-13T08:00:00.000Z')
      })

      for (const url of ['/api/v1/orders', '/api/v1/orders?visibility=visible']) {
        const response = await app.inject({
          method: 'GET',
          url,
          headers: {
            authorization: `Bearer ${accessToken}`
          }
        })

        expect(response.statusCode).toBe(200)
        expect(response.json()).toMatchObject({
          code: 0,
          data: {
            orders: [{ id: visibleOrder.id, customerHiddenAt: null }],
            list: [{ id: visibleOrder.id, customerHiddenAt: null }],
            pagination: {
              current: 1,
              pageSize: 20,
              total: 1,
              pages: 1
            }
          }
        })
      }

      const hiddenResponse = await app.inject({
        method: 'GET',
        url: '/api/v1/orders?visibility=hidden',
        headers: {
          authorization: `Bearer ${accessToken}`
        }
      })
      expect(hiddenResponse.statusCode).toBe(200)
      expect(hiddenResponse.json()).toMatchObject({
        code: 0,
        data: {
          orders: [
            {
              id: hiddenRefundedOrder.id,
              customerHiddenAt: hiddenRefundedOrder.customerHiddenAt?.toISOString()
            },
            {
              id: hiddenCompletedOrder.id,
              customerHiddenAt: hiddenCompletedOrder.customerHiddenAt?.toISOString()
            }
          ],
          pagination: {
            total: 2,
            pages: 1
          }
        }
      })

      const allResponse = await app.inject({
        method: 'GET',
        url: '/api/v1/orders?visibility=all',
        headers: {
          authorization: `Bearer ${accessToken}`
        }
      })
      expect(allResponse.statusCode).toBe(200)
      const allPayload = allResponse.json()
      expect(allPayload.data.orders.map((order: { id: string }) => order.id)).toEqual([
        hiddenRefundedOrder.id,
        hiddenCompletedOrder.id,
        visibleOrder.id
      ])
      expect(allPayload.data.list.map((order: { id: string }) => order.id)).toEqual([
        hiddenRefundedOrder.id,
        hiddenCompletedOrder.id,
        visibleOrder.id
      ])
      expect(allPayload.data.orders).not.toContainEqual(
        expect.objectContaining({ id: otherCustomerOrder.id })
      )
      expect(allPayload.data.pagination).toEqual({
        current: 1,
        pageSize: 20,
        total: 3,
        pages: 1
      })

      const paginatedHiddenResponse = await app.inject({
        method: 'GET',
        url: '/api/v1/orders?visibility=hidden&page=2&pageSize=1',
        headers: {
          authorization: `Bearer ${accessToken}`
        }
      })
      expect(paginatedHiddenResponse.statusCode).toBe(200)
      expect(paginatedHiddenResponse.json()).toMatchObject({
        code: 0,
        data: {
          orders: [{ id: hiddenCompletedOrder.id }],
          list: [{ id: hiddenCompletedOrder.id }],
          pagination: {
            current: 2,
            pageSize: 1,
            total: 2,
            pages: 2
          }
        }
      })

      const invalidResponse = await app.inject({
        method: 'GET',
        url: '/api/v1/orders?visibility=archived',
        headers: {
          authorization: `Bearer ${accessToken}`
        }
      })
      expect(invalidResponse.statusCode).toBe(400)
      expect(invalidResponse.json()).toMatchObject({ code: 400 })
    } finally {
      await cleanupTestAccountByPhone(otherCustomerPhone)
    }
  })

  it('cancels an order but rejects physical deletion without changing transaction records', async () => {
    const createdOrder = await createPendingOrder()

    const cancelResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/orders/${createdOrder.id}/cancel`,
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        reason: '行程调整'
      }
    })

    expect(cancelResponse.statusCode).toBe(200)
    expect(cancelResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        success: true,
        orderNo: createdOrder.orderNo,
        status: 'cancelled'
      }
    })

    const releasedLock = await prisma.vehicleLock.findFirst({
      where: {
        orderNo: createdOrder.orderNo
      }
    })

    expect(releasedLock).toBeNull()

    const payment = await prisma.payment.create({
      data: {
        paymentNo: `PMDELETE${createdOrder.orderNo}`,
        orderId: createdOrder.id,
        orderNo: createdOrder.orderNo,
        paymentMethod: 'balance',
        amount: 10000,
        status: 'success',
        paidAt: new Date()
      }
    })

    await prisma.paymentRefund.create({
      data: {
        refundNo: `RFDELETE${createdOrder.orderNo}`,
        paymentId: payment.id,
        paymentNo: payment.paymentNo,
        orderId: createdOrder.id,
        orderNo: createdOrder.orderNo,
        accountId: customerAccountId,
        amount: 1000,
        reason: '订单删除保护合同测试',
        status: 'succeeded',
        reviewedAt: new Date(),
        reviewedById: customerAccountId
      }
    })

    await prisma.fulfillmentTask.create({
      data: {
        taskNo: `TKDELETE${createdOrder.orderNo}`,
        orderId: createdOrder.id,
        taskType: 'pickup',
        status: 'cancelled',
        createdById: customerAccountId,
        cancelledAt: new Date(),
        lastNote: '订单删除保护合同测试'
      }
    })

    const mobileAdminToken = await login('13700000000')
    const beforeSnapshot = await snapshotOrderTransactionRecords(createdOrder.id)
    expect(Object.values(beforeSnapshot).every((count) => count > 0)).toBe(true)

    const originalOrderFindFirst = prisma.order.findFirst
    const originalTransaction = prisma.$transaction
    const orderLookupSpy = vi.spyOn(prisma.order, 'findFirst').mockRejectedValue(
      new Error('physical deletion must not look up an order')
    )
    const transactionSpy = vi.spyOn(prisma, '$transaction').mockRejectedValue(
      new Error('physical deletion must not open a transaction')
    )

    try {
      const attempts = [
        { token: accessToken, orderId: createdOrder.id },
        { token: mobileAdminToken, orderId: createdOrder.id },
        { token: accessToken, orderId: 'unknown-order-delete-disabled' }
      ]

      for (const attempt of attempts) {
        const deleteResponse = await app.inject({
          method: 'DELETE',
          url: `/api/v1/orders/${attempt.orderId}`,
          headers: {
            authorization: `Bearer ${attempt.token}`
          }
        })

        expect(deleteResponse.statusCode).toBe(404)
        await expect(snapshotOrderTransactionRecords(createdOrder.id)).resolves.toEqual(beforeSnapshot)
      }

      expect(orderLookupSpy).not.toHaveBeenCalled()
      expect(transactionSpy).not.toHaveBeenCalled()
    } finally {
      vi.restoreAllMocks()
      // Prisma proxy method descriptors contain undefined, so Vitest cannot restore them by descriptor alone.
      prisma.order.findFirst = originalOrderFindFirst
      prisma.$transaction = originalTransaction
    }
  })

  it('rejects renewal quotes, renewal applications and incident reports outside active rental stages', async () => {
    const fixture = await createPendingOrder()
    const attempts = [
      { endpoint: 'renewal/calculate', payload: { days: 2 } },
      { endpoint: 'renewal', payload: { days: 2 } },
      { endpoint: 'incidents', payload: { reportType: 'accident', description: '门禁测试：车辆前保险杠碰撞受损。',
        assetIds: ['fixture-1', 'fixture-2', 'fixture-3'], contactPhone: '13800000000', location: { address: '杭州市滨江区' } } }
    ]
    const beforeLogs = await prisma.orderStatusLog.count({ where: { orderId: fixture.id } })
    for (const status of ['pending', 'paid', 'confirmed', 'suspended', 'settled_pending_payment', 'completed', 'cancelled', 'unknown_fixture']) {
      const order = await prisma.order.update({ where: { id: fixture.id }, data: { status } })
      for (const { endpoint, payload } of attempts) {
        const response = await app.inject({ method: 'POST', url: `/api/v1/orders/${order.id}/${endpoint}`,
          headers: { authorization: `Bearer ${accessToken}` }, payload })
        expect(response.statusCode, `${status} / ${endpoint}: ${response.body}`).toBe(409)
        expect(response.json().message).toContain('当前订单状态不可')
      }
      expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toEqual(order)
      expect(await prisma.orderExtensionRequest.count({ where: { orderId: order.id } })).toBe(0)
      expect(await prisma.orderIncidentReport.count({ where: { orderId: order.id } })).toBe(0)
      expect(await prisma.orderStatusLog.count({ where: { orderId: order.id } })).toBe(beforeLogs)
    }
  })

  it('blocks renewal quote and application when another lock overlaps the extension', async () => {
    const fixture = await createPendingOrder()
    const order = await prisma.order.update({ where: { id: fixture.id }, data: { status: 'in_use' } })
    const lock = await prisma.vehicleLock.create({ data: {
      vehicleId: order.vehicleId, accountId: order.accountId,
      startDate: order.returnTime, endDate: new Date(order.returnTime.getTime() + 86400000),
      expiresAt: new Date(Date.now() + 60000), lockType: 'customer_temporary'
    } })
    try {
      for (const endpoint of ['renewal/calculate', 'renewal']) {
        const response = await app.inject({
          method: 'POST', url: `/api/v1/orders/${order.id}/${endpoint}`,
          headers: { authorization: `Bearer ${accessToken}` }, payload: { days: 1 }
        })
        expect(response.statusCode, response.body).toBe(409)
        expect(response.json().message).toContain('续租档期已被占用')
      }
      expect(await prisma.orderExtensionRequest.count({ where: { orderId: order.id } })).toBe(0)
    } finally {
      await prisma.vehicleLock.delete({ where: { id: lock.id } })
      await prisma.order.update({ where: { id: order.id }, data: { status: 'pending' } })
    }
  })

  it('calculates and creates a renewal request for an active order', async () => {
    const pendingOrder = await createPendingOrder()

    await prisma.order.update({
      where: { id: pendingOrder.id },
      data: { status: 'in_use' }
    })

    const calculateResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/orders/${pendingOrder.id}/renewal/calculate`,
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        days: 2
      }
    })

    expect(calculateResponse.statusCode).toBe(200)
    expect(calculateResponse.json()).toMatchObject({
      code: 0,
      data: {
        orderId: pendingOrder.id,
        orderNo: pendingOrder.orderNo,
        requestedDays: 2,
        dailyPrice: expect.any(Number),
        totalAmount: expect.any(Number)
      }
    })

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/orders/${pendingOrder.id}/renewal`,
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        days: 2
      }
    })

    expect(createResponse.statusCode).toBe(200)
    const createPayload = createResponse.json()
    expect(createPayload).toMatchObject({
      code: 0,
      data: {
        extensionNo: expect.stringMatching(/^RN\d{8}[A-Z0-9]{6}$/),
        orderId: pendingOrder.id,
        orderNo: pendingOrder.orderNo,
        requestedDays: 2,
        status: 'pending'
      }
    })

    const extension = await prisma.orderExtensionRequest.findUnique({
      where: { extensionNo: createPayload.data.extensionNo }
    })
    expect(extension).not.toBeNull()
    expect(extension?.requestedDays).toBe(2)
  })

  it.each([
    { endpoint: 'renewal', stale: 'status' },
    { endpoint: 'renewal', stale: 'returnTime' },
    { endpoint: 'incidents', stale: 'status' }
  ] as const)('rejects $endpoint when $stale changes after lookup', async ({ endpoint, stale }) => {
    const order = await createPendingOrder()
    await prisma.order.update({ where: { id: order.id }, data: { status: 'in_use' } })
    const assets = endpoint === 'incidents' ? await createIncidentAssets(order.id) : []
    const beforeLogs = await prisma.orderStatusLog.count({ where: { orderId: order.id } })
    const findFirst = prisma.order.findFirst
    const lookup = vi.spyOn(prisma.order, 'findFirst').mockImplementationOnce((async (args: Parameters<typeof findFirst>[0]) => {
      const row = await findFirst(args)
      if (!row) throw new Error('Missing test order')
      await prisma.order.update({ where: { id: order.id }, data: stale === 'status'
        ? { status: 'completed' }
        : { returnTime: new Date(row.returnTime.getTime() + 86400000) } })
      return row
    }) as unknown as typeof findFirst)
    try {
      const response = await app.inject({
        method: 'POST', url: `/api/v1/orders/${order.id}/${endpoint}`,
        headers: { authorization: `Bearer ${accessToken}` },
        payload: endpoint === 'renewal' ? { days: 2 } : {
          reportType: 'accident', description: '高速路段追尾，前保险杠受损，车辆可以缓慢移动。',
          assetIds: assets.map(asset => asset.id), contactPhone: '13800000000', location: { address: '杭州市滨江区江南大道 100 号' }
        }
      })
      expect(response.statusCode, response.body).toBe(409)
      expect(await prisma.orderExtensionRequest.count({ where: { orderId: order.id } })).toBe(0)
      expect(await prisma.orderIncidentReport.count({ where: { orderId: order.id } })).toBe(0)
      expect(await prisma.orderStatusLog.count({ where: { orderId: order.id } })).toBe(beforeLogs)
    } finally {
      lookup.mockRestore()
      prisma.order.findFirst = findFirst
    }
  })

  it('creates an incident report for an active order', async () => {
    const pendingOrder = await createPendingOrder()

    await prisma.order.update({
      where: { id: pendingOrder.id },
      data: { status: 'in_use' }
    })

    const incidentAssets = await createIncidentAssets(pendingOrder.id)

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/orders/${pendingOrder.id}/incidents`,
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        reportType: 'accident',
        description: '高速路段追尾，前保险杠受损，车辆可以缓慢移动。',
        assetIds: incidentAssets.map((asset) => asset.id),
        contactPhone: '13800000000',
        location: {
          address: '杭州市滨江区江南大道 100 号',
          latitude: 30.2084,
          longitude: 120.2121
        }
      }
    })

    expect(response.statusCode).toBe(200)
    const payload = response.json()
    expect(payload).toMatchObject({
      code: 0,
      data: {
        reportNo: expect.stringMatching(/^IR\d{8}[A-Z0-9]{6}$/),
        orderId: pendingOrder.id,
        orderNo: pendingOrder.orderNo,
        reportType: 'accident',
        status: 'reported',
        assetIds: incidentAssets.map((asset) => asset.id),
        contactPhone: '13800000000',
        location: {
          address: '杭州市滨江区江南大道 100 号',
          latitude: 30.2084,
          longitude: 120.2121
        }
      }
    })

    const report = await prisma.orderIncidentReport.findUnique({
      where: { reportNo: payload.data.reportNo }
    })
    expect(report).not.toBeNull()
    expect(report?.reportType).toBe('accident')
    expect(report?.imageUrls).toEqual(incidentAssets.map((asset) => asset.id))

    const references = await prisma.fileAssetReference.findMany({
      where: { ownerType: 'order_incident_report', ownerId: report?.id ?? '' },
      orderBy: { sort: 'asc' }
    })
    expect(references.map((reference) => reference.assetId)).toEqual(incidentAssets.map((asset) => asset.id))
  })

  it('creates expanded incident report types for an active order', async () => {
    const pendingOrder = await createPendingOrder()

    await prisma.order.update({
      where: { id: pendingOrder.id },
      data: { status: 'in_use' }
    })

    const incidentAssets = await createIncidentAssets(pendingOrder.id)

    const incidentTypes = [
      { reportType: 'rescue', label: '救援', description: '车辆无法继续行驶，需要平台协助安排救援。' },
      { reportType: 'violation', label: '违章', description: '收到违章提示，需要平台协助核查处理。' },
      { reportType: 'dispute', label: '争议', description: '费用结算存在争议，需要客服介入协商。' }
    ]

    for (const incidentType of incidentTypes) {
      const response = await app.inject({
        method: 'POST',
        url: `/api/v1/orders/${pendingOrder.id}/incidents`,
        headers: {
          authorization: `Bearer ${accessToken}`
        },
        payload: {
          reportType: incidentType.reportType,
          description: incidentType.description,
          assetIds: incidentAssets.map((asset) => asset.id),
          contactPhone: '13800000000',
          location: {
            address: '杭州市滨江区江南大道 200 号',
            latitude: 30.2085,
            longitude: 120.2122
          }
        }
      })

      expect(response.statusCode).toBe(200)
      const payload = response.json()
      expect(payload).toMatchObject({
        code: 0,
        data: {
          orderId: pendingOrder.id,
          orderNo: pendingOrder.orderNo,
          reportType: incidentType.reportType,
          status: 'reported'
        }
      })

      const report = await prisma.orderIncidentReport.findUnique({
        where: { reportNo: payload.data.reportNo }
      })
      expect(report?.reportType).toBe(incidentType.reportType)

      const statusLog = await prisma.orderStatusLog.findFirst({
        where: {
          orderId: pendingOrder.id,
          message: { contains: `${incidentType.label}申报` }
        }
      })
      expect(statusLog).not.toBeNull()
    }
  })

  it('does not retain an incident attachment if the rental ends while the upload finishes', async () => {
    const order = await createPendingOrder()
    await prisma.order.update({ where: { id: order.id }, data: { status: 'in_use' } })
    const put = memoryOss.put.bind(memoryOss)
    const upload = vi.spyOn(memoryOss, 'put').mockImplementationOnce(async (...args) => {
      const result = await put(...args)
      await prisma.order.update({ where: { id: order.id }, data: { status: 'completed' } })
      return result
    })
    const boundary = 'incident-attachment-state-contract'
    const payload = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="evidence.png"\r\nContent-Type: image/png\r\n\r\n`),
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      Buffer.from(`\r\n--${boundary}--\r\n`)
    ])
    try {
      const response = await app.inject({
        method: 'POST', url: `/api/v1/orders/${order.id}/incidents/assets`,
        headers: { authorization: `Bearer ${accessToken}`, 'content-type': `multipart/form-data; boundary=${boundary}` },
        payload
      })
      expect(upload).toHaveBeenCalledOnce()
      expect(response.statusCode, response.body).toBe(409)
      expect(await prisma.fileAsset.count({ where: { kind: `order-incident-${order.id}` } })).toBe(0)
      expect(memoryOss.keys().some(key => key.includes(order.id))).toBe(false)
      await prisma.order.update({ where: { id: order.id }, data: { status: 'in_use' } })
      const accepted = await app.inject({
        method: 'POST', url: `/api/v1/orders/${order.id}/incidents/assets`,
        headers: { authorization: `Bearer ${accessToken}`, 'content-type': `multipart/form-data; boundary=${boundary}` },
        payload
      })
      expect(accepted.statusCode, accepted.body).toBe(200)
      const asset = await prisma.fileAsset.findUniqueOrThrow({ where: { id: accepted.json().data.assetId } })
      expect(asset).toMatchObject({ kind: `order-incident-${order.id}`, url: '', storageProvider: 'oss' })
      expect(memoryOss.keys()).toContain(asset.objectKey)
    } finally {
      upload.mockRestore()
    }
  })

  it('rejects public incident image URLs without private asset IDs', async () => {
    const pendingOrder = await createPendingOrder()

    await prisma.order.update({
      where: { id: pendingOrder.id },
      data: { status: 'in_use' }
    })

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/orders/${pendingOrder.id}/incidents`,
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        reportType: 'accident',
        description: '不应接受公开图片地址作为异常申报凭证。',
        images: [
          'https://example.com/report/1.jpg',
          'https://example.com/report/2.jpg',
          'https://example.com/report/3.jpg'
        ],
        contactPhone: '13800000000',
        location: {
          address: '杭州市滨江区江南大道 300 号'
        }
      }
    })

    expect(response.statusCode).toBe(400)
  })

  it('exposes expanded incident type labels on order detail timeline', async () => {
    const pendingOrder = await createPendingOrder()

    await prisma.order.update({
      where: { id: pendingOrder.id },
      data: { status: 'in_use' }
    })

    const reportedAt = new Date('2026-05-06T08:15:00.000Z')
    const incidentAssets = await createIncidentAssets(pendingOrder.id, 3)
    await prisma.orderIncidentReport.create({
      data: {
        orderId: pendingOrder.id,
        reportNo: 'IRORDERDETAIL02',
        reportType: 'violation',
        description: '用户收到违章提醒，等待平台核查。',
        imageUrls: incidentAssets.map((asset) => asset.id),
        contactPhone: '13800000000',
        address: '杭州市滨江区江南大道 200 号',
        status: 'processing',
        createdAt: reportedAt
      }
    })

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/orders/${pendingOrder.id}`,
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    const detailPayload = detailResponse.json()
    expect(detailPayload.data.aftersaleSummary.incidents.latest).toMatchObject({
      reportNo: 'IRORDERDETAIL02',
      reportType: 'violation',
      status: 'processing'
    })
    expect(detailPayload.data.aftersaleTimeline).toContainEqual(expect.objectContaining({
      category: 'incident_reported',
      title: '违章申报已提交',
      status: 'processing',
      occurredAt: reportedAt.toISOString(),
      meta: expect.objectContaining({
        reportNo: 'IRORDERDETAIL02'
      })
    }))
  })

  it('exposes a sanitized aftersale summary on order detail', async () => {
    const pendingOrder = await createPendingOrder()

    await prisma.order.update({
      where: { id: pendingOrder.id },
      data: { status: 'in_use' }
    })

    const now = new Date()
    const reportedAt = new Date('2026-05-06T08:00:00.000Z')
    const taskLoggedAt = new Date('2026-05-06T09:00:00.000Z')
    const operationAt = new Date('2026-05-06T10:00:00.000Z')
    const resolutionAt = new Date('2026-05-06T11:00:00.000Z')
    const expenseAt = new Date('2026-05-06T12:00:00.000Z')
    const guaranteeAt = new Date('2026-05-06T13:00:00.000Z')
    const settlementAt = new Date('2026-05-06T14:00:00.000Z')
    const incidentAssets = await createIncidentAssets(pendingOrder.id, 3)

    await prisma.orderStatusLog.create({
      data: {
        orderId: pendingOrder.id,
        status: 'in_use',
        message: '订单进入使用中',
        createdAt: new Date('2026-05-06T07:30:00.000Z')
      }
    })

    const incident = await prisma.orderIncidentReport.create({
      data: {
        orderId: pendingOrder.id,
        reportNo: 'IRORDERDETAIL01',
        reportType: 'accident',
        description: '前保险杠剐蹭，等待售后处理。',
        imageUrls: incidentAssets.map((asset) => asset.id),
        contactPhone: '13800000000',
        address: '杭州市滨江区江南大道 100 号',
        status: 'processing',
        createdAt: reportedAt
      }
    })

    const operationRecord = await prisma.vehicleOperationRecord.create({
      data: {
        vehicleId: 'vehicle_001',
        recordType: 'repair',
        title: 'Order detail timeline repair completed',
        status: 'completed',
        occurredAt: operationAt,
        costCents: 38000,
        mileage: 12000,
        handlerName: 'Internal handler should stay private',
        description: '维修处理完成，车辆可继续使用。',
        attachments: ['https://example.com/internal/operation.pdf'],
        createdById: customerAccountId
      }
    })

    const followUpTask = await prisma.fulfillmentTask.create({
      data: {
        taskNo: 'TKORDERDETAIL01',
        orderId: pendingOrder.id,
        taskType: 'repair',
        status: 'completed',
        startedAt: taskLoggedAt,
        completedAt: taskLoggedAt,
        assigneeId: customerAccountId,
        createdById: customerAccountId,
        lastNote: 'internal repair task note'
      }
    })

    await prisma.fulfillmentTaskLog.create({
      data: {
        taskId: followUpTask.id,
        action: 'completed',
        status: 'completed',
        note: '现场跟进已完成',
        operatorId: customerAccountId,
        createdAt: taskLoggedAt
      }
    })

    await prisma.orderIncidentReport.update({
      where: { id: incident.id },
      data: {
        followUpTaskId: followUpTask.id,
        operationRecordId: operationRecord.id
      }
    })

    await prisma.orderExtensionRequest.create({
      data: {
        orderId: pendingOrder.id,
        extensionNo: 'RNORDERDETAIL01',
        requestedDays: 2,
        originalReturnTime: new Date('2026-04-22T10:00:00.000Z'),
        newReturnTime: new Date('2026-04-24T10:00:00.000Z'),
        dailyPrice: 50000,
        totalAmount: 100000,
        status: 'approved',
        createdAt: new Date('2026-05-06T07:45:00.000Z')
      }
    })

    await prisma.orderIncidentResolutionLedger.create({
      data: {
        resolutionNo: 'RSORDERDETAIL01',
        incidentId: incident.id,
        reportNo: incident.reportNo,
        orderId: pendingOrder.id,
        orderNo: pendingOrder.orderNo,
        accountId: customerAccountId,
        responsibility: 'shared',
        claimStatus: 'approved',
        claimAmount: 80000,
        approvedClaimAmount: 60000,
        compensationType: 'wallet_credit',
        compensationAmount: 12000,
        deductGuaranteeAmount: 5000,
        resolution: '已确认保险理赔，平台补偿将按处理结果发放。',
        negotiationSummary: 'internal negotiation summary should stay private',
        attachments: ['https://example.com/internal/resolution.pdf'],
        status: 'settled',
        settledAt: resolutionAt,
        createdAt: resolutionAt
      }
    })

    const expense = await prisma.orderIncidentExpenseReview.create({
      data: {
        expenseNo: 'EXORDERDETAIL01',
        incidentId: incident.id,
        reportNo: incident.reportNo,
        orderId: pendingOrder.id,
        orderNo: pendingOrder.orderNo,
        accountId: customerAccountId,
        expenseType: 'repair_invoice',
        vendorName: 'Sensitive Repair Vendor',
        invoiceNo: 'INV-SENSITIVE-001',
        amount: 38000,
        taxAmount: 1200,
        taxValidationStatus: 'valid',
        taxValidationRemark: 'internal tax remark',
        taxValidationAttachments: ['https://example.com/internal/tax-proof.pdf'],
        description: 'front bumper repair',
        attachments: ['https://example.com/internal/invoice.pdf'],
        status: 'approved',
        reviewedAt: expenseAt,
        createdAt: expenseAt
      }
    })

    await prisma.orderIncidentVendorSettlementLedger.create({
      data: {
        settlementNo: 'VSORDERDETAIL01',
        expenseId: expense.id,
        expenseNo: expense.expenseNo,
        incidentId: incident.id,
        reportNo: incident.reportNo,
        orderId: pendingOrder.id,
        orderNo: pendingOrder.orderNo,
        accountId: customerAccountId,
        expenseType: expense.expenseType,
        vendorName: expense.vendorName,
        invoiceNo: expense.invoiceNo,
        payableAmount: 38000,
        taxAmount: 1200,
        payeeAccountName: 'Sensitive Payee',
        payeeAccountNo: '6222000000000000',
        payeeBankName: 'Sensitive Bank',
        paymentMethod: 'bank_transfer',
        paymentReferenceNo: 'BANK-SECRET-REF',
        paymentProofAttachments: ['https://example.com/internal/payment-proof.pdf'],
        paidAmount: 38000,
        paymentRemark: 'internal payment remark',
        paidAt: settlementAt,
        attachments: ['https://example.com/internal/settlement.pdf'],
        status: 'paid',
        settledAt: settlementAt,
        createdAt: settlementAt
      }
    })

    await prisma.orderGuaranteeLedger.create({
      data: {
        guaranteeNo: 'GGORDERDETAIL01',
        orderId: pendingOrder.id,
        orderNo: pendingOrder.orderNo,
        accountId: customerAccountId,
        guaranteeType: 'violation_deposit',
        status: 'partially_deducted',
        amount: 200000,
        frozenAmount: 150000,
        deductedAmount: 5000,
        releasedAmount: 45000,
        reason: '违章保证金',
        createdAt: guaranteeAt
      }
    })

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/orders/${pendingOrder.id}`,
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    const detailPayload = detailResponse.json()
    expect(detailPayload).toMatchObject({
      code: 0,
      data: {
        orderNo: pendingOrder.orderNo,
        aftersaleSummary: {
          hasAftersale: true,
          renewals: {
            total: 1,
            latest: {
              extensionNo: 'RNORDERDETAIL01',
              status: 'approved',
              requestedDays: 2,
              totalAmount: 1000
            }
          },
          incidents: {
            total: 1,
            latest: {
              reportNo: 'IRORDERDETAIL01',
              reportType: 'accident',
              status: 'processing'
            }
          },
          resolutions: {
            total: 1,
            totalApprovedClaimAmount: 600,
            totalCompensationAmount: 120,
            totalDeductGuaranteeAmount: 50,
            latest: {
              responsibility: 'shared',
              claimStatus: 'approved',
              compensationType: 'wallet_credit',
              compensationAmount: 120,
              resolution: '已确认保险理赔，平台补偿将按处理结果发放。'
            }
          },
          expenses: {
            total: 1,
            approvedCount: 1,
            approvedAmount: 380,
            taxAmount: 12
          },
          guarantees: {
            total: 1,
            frozenAmount: 1500,
            deductedAmount: 50,
            releasedAmount: 450
          },
          vendorSettlements: {
            total: 1,
            paidCount: 1,
            payableAmount: 380,
            paidAmount: 380
          }
        }
      }
    })
    expect(detailPayload.data.aftersaleTimeline).toEqual([
      expect.objectContaining({
        category: 'vendor_settlement',
        title: '售后费用已处理',
        status: 'paid',
        occurredAt: settlementAt.toISOString(),
        amount: 380,
        meta: expect.objectContaining({
          settlementNo: 'VSORDERDETAIL01',
          expenseType: 'repair_invoice'
        })
      }),
      expect.objectContaining({
        category: 'guarantee',
        title: '保证金处理',
        status: 'partially_deducted',
        occurredAt: guaranteeAt.toISOString(),
        amount: 2000
      }),
      expect.objectContaining({
        category: 'expense_review',
        title: '费用凭证已审核',
        status: 'approved',
        occurredAt: expenseAt.toISOString(),
        amount: 380
      }),
      expect.objectContaining({
        category: 'resolution',
        title: '理赔/赔付方案已结清',
        status: 'settled',
        occurredAt: resolutionAt.toISOString(),
        amount: 120
      }),
      expect.objectContaining({
        category: 'vehicle_operation',
        title: '车辆处理记录',
        status: 'completed',
        occurredAt: operationAt.toISOString(),
        amount: 380,
        meta: expect.objectContaining({
          recordType: 'repair'
        })
      }),
      expect.objectContaining({
        category: 'fulfillment_task',
        title: '维修处理记录已完成',
        status: 'completed',
        occurredAt: taskLoggedAt.toISOString(),
        meta: expect.objectContaining({
          taskNo: 'TKORDERDETAIL01',
          taskType: 'repair'
        })
      }),
      expect.objectContaining({
        category: 'incident_reported',
        title: '事故申报已提交',
        status: 'processing',
        occurredAt: reportedAt.toISOString(),
        meta: expect.objectContaining({
          reportNo: 'IRORDERDETAIL01'
        })
      }),
      expect.objectContaining({
        category: 'renewal',
        title: '续租申请已通过',
        status: 'approved',
        amount: 1000
      }),
      expect.objectContaining({
        category: 'order_status',
        title: '订单状态更新',
        status: 'in_use'
      })
    ])
    const timelineTimes = detailPayload.data.aftersaleTimeline.map((item: { occurredAt: string }) => item.occurredAt)
    expect(timelineTimes).toEqual([...timelineTimes].sort((left, right) => right.localeCompare(left)))
    const serializedSummary = JSON.stringify(detailPayload.data.aftersaleSummary)
    const serializedTimeline = JSON.stringify(detailPayload.data.aftersaleTimeline)
    expect(serializedSummary).not.toContain('Sensitive Payee')
    expect(serializedSummary).not.toContain('6222000000000000')
    expect(serializedSummary).not.toContain('BANK-SECRET-REF')
    expect(serializedSummary).not.toContain('payment-proof.pdf')
    expect(serializedSummary).not.toContain('internal negotiation summary')
    expect(serializedSummary).not.toContain('internal tax remark')
    expect(serializedTimeline).not.toContain('Sensitive Payee')
    expect(serializedTimeline).not.toContain('6222000000000000')
    expect(serializedTimeline).not.toContain('BANK-SECRET-REF')
    expect(serializedTimeline).not.toContain('payment-proof.pdf')
    expect(serializedTimeline).not.toContain('internal repair task note')
    expect(serializedTimeline).not.toContain('Internal handler should stay private')
    expect(serializedTimeline).not.toContain(customerAccountId)
  })

})

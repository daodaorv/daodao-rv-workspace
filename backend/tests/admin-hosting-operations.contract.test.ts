import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
import { issueTestCustomerToken } from './helpers/customer-session.js'
import { hashPassword } from '../src/lib/auth.js'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { resetPaymentPassword } from '../src/services/payment-password-service.js'
import { captureHostingContractAtPickup } from '../src/services/hosting-completion-snapshot.js'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerToken = ''
let customerId = ''
let alternateCustomerId = ''

const BINDING_SOURCE = 'admin_ops_test'
const ORDER_NO_PREFIX = 'AHOP'

async function login(phone: string, remoteAddress?: string) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    remoteAddress,
    payload: {
      phone,
      password: 'Passw0rd!'
    }
  })

  expect(response.statusCode).toBe(200)
  return response.json().data.token as string
}

async function cleanupHostingOpsFixtures() {
  const orders = await prisma.order.findMany({
    where: {
      orderNo: {
        startsWith: ORDER_NO_PREFIX
      }
    },
    select: {
      id: true,
      orderNo: true
    }
  })
  const orderIds = orders.map((order) => order.id)

  if (orderIds.length > 0) {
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
  }

  await prisma.adminAuditLog.deleteMany({
    where: {
      module: 'hosting',
      targetType: 'hosting_vehicle_binding'
    }
  })

  await prisma.hostingVehicleBinding.deleteMany({
    where: {
      sourceType: BINDING_SOURCE
    }
  })

  await prisma.account.deleteMany({
    where: {
      phone: {
        startsWith: '138000088'
      }
    }
  })
}

async function completeHostingOrder(orderId: string) {
  await prisma.$transaction(async tx => {
    await tx.order.update({where:{id:orderId},data:{status:'in_use'}})
    await captureHostingContractAtPickup(tx, orderId)
    await tx.order.update({where:{id:orderId},data:{status:'completed'}})
  })
}

async function createIncomeOrder(input: {
  orderNo: string
  vehicleId: string
  status: string
  actualAmount: number
  pickupTime: Date
  returnTime: Date
  remarks?: string | null
}) {
  const order = await prisma.order.create({
    data: {
      orderNo: input.orderNo,
      accountId: customerId,
      vehicleId: input.vehicleId,
      pickupStoreId: 'store_sh_001',
      returnStoreId: 'store_sh_001',
      pickupTime: input.pickupTime,
      returnTime: input.returnTime,
      status: input.status,
      totalAmount: input.actualAmount,
      actualAmount: input.actualAmount,
      insuranceType: 'basic',
      remarks: input.remarks ?? null,
      contactName: 'hosting income operator',
      contactPhone: '13800000000'
    }
  })

  await prisma.orderStatusLog.create({
    data: {
      orderId: order.id,
      status: input.status,
      message: `seeded for admin hosting operations: ${input.orderNo}`
    }
  })

  return order
}

it('托管收益列表按中间履约段纳入起终均为自营的未入账订单', async () => {
  const order = await createIncomeOrder({ orderNo: 'HOSTING-SEGMENT-MIDDLE', vehicleId: 'vehicle_001', status: 'completed',
    actualAmount: 10000, pickupTime: new Date('2031-11-01T08:00:00Z'), returnTime: new Date('2031-11-04T08:00:00Z') })
  const owner = await ensureAlternateCustomer()
  try {
    const segment = (vehicleId: string, sourceType: string, day: number, role: string | null, partyId: string | null) => ({
      vehicleId, sourceType, role, partyId, startedAt: `2031-11-0${day}T08:00:00.000Z`, endedAt: `2031-11-0${day + 1}T08:00:00.000Z`
    })
    await prisma.order.update({ where: { id: order.id }, data: { attributionSnapshot: { rentalFulfillmentSegments: [
      segment('vehicle_001', 'self_operated', 1, null, null),
      { ...segment('vehicle_002', 'hosting', 2, 'hosting_owner', owner), basisPoints: 7000 },
      segment('vehicle_001', 'self_operated', 3, null, null)
    ] } } })
    const list = async (query: string) => {
      const response = await app.inject({ url: `/api/admin/v1/hosting/income-ledger?startDate=2031-11-01&endDate=2031-11-04&${query}`, headers: { authorization: `Bearer ${adminToken}` } })
      expect(response.statusCode, response.body).toBe(200)
      return response.json().data
    }
    expect((await list(`accountId=${owner}`)).incomeRecords).toContainEqual(expect.objectContaining({ id: order.id, accountId: owner }))
    expect((await list(`accountId=${owner}&vehicleId=vehicle_002`)).incomeRecords).toContainEqual(expect.objectContaining({ id: order.id }))
    expect((await list(`accountId=${owner}&vehicleId=vehicle_001`)).incomeRecords).not.toContainEqual(expect.objectContaining({ id: order.id }))
    const allocate = (partyId: string) => prisma.commissionAllocation.create({ data: {
      orderId: order.id, partyRole: 'hosting_owner', partyId, planId: 'segment-test', planVersion: 1,
      basisCents: 5000, basisPoints: 7000, amountCents: 3500, feeSnapshot: {}, planSnapshot: {}
    } })
    const check = async (accountId: string, vehicleId: string, matches: boolean) => {
      const data = await list(`accountId=${accountId}&vehicleId=${vehicleId}`)
      expect(data.summary.totalIncome).toBe(matches ? 100 : 0)
      expect(data.pagination.total).toBe(matches ? 1 : 0)
      const vehicle = await prisma.vehicle.findUniqueOrThrow({ where: { id: vehicleId } })
      expect(data.incomeRecords).toEqual(matches ? [expect.objectContaining({
        id: order.id, accountId, vehicleId, vehicleName: vehicle.name, plateNumber: vehicle.licensePlate
      })] : [])
    }
    await allocate(owner)
    await check(owner, 'vehicle_002', true)
    await check(owner, 'vehicle_001', false)
    expect((await list('vehicleId=vehicle_001')).summary.totalIncome).toBe(0)
    await prisma.order.update({ where: { id: order.id }, data: { attributionSnapshot: { rentalFulfillmentSegments: [
      { ...segment('vehicle_001', 'hosting', 1, 'hosting_owner', customerId), basisPoints: 7000 },
      { ...segment('vehicle_002', 'hosting', 2, 'hosting_owner', owner), basisPoints: 7000 },
      segment('vehicle_001', 'self_operated', 3, null, null)
    ] } } })
    await allocate(customerId)
    await check(customerId, 'vehicle_001', true)
    await check(customerId, 'vehicle_002', false)
    await check(owner, 'vehicle_002', true)
    await check(owner, 'vehicle_001', false)
    expect((await list('')).summary.totalIncome).toBe(100)
    expect(await prisma.walletTransaction.count({ where: { relatedType: 'hosting_order_income', relatedId: order.id } })).toBe(0)
  } finally {
    await prisma.commissionAllocation.deleteMany({ where: { orderId: order.id } })
    await prisma.orderStatusLog.deleteMany({ where: { orderId: order.id } })
    await prisma.order.delete({ where: { id: order.id } })
  }
})

async function createAdminBinding(vehicleId = 'vehicle_002') {
  const response = await app.inject({
    method: 'POST',
    url: '/api/admin/v1/hosting/vehicle-bindings',
    headers: {
      authorization: `Bearer ${adminToken}`
    },
    payload: {
      accountId: customerId,
      vehicleId,
      status: 'active',
      sourceType: BINDING_SOURCE,
      plateNumber: '沪A-HOST2',
      location: '上海虹桥门店',
      insuranceStatus: 'valid through 2026-12-31',
      nextMaintenanceAt: '2026-07-01T00:00:00.000Z',
      contractNo: 'HC-2026-OPS-001',
      contractStatus: 'active',
      contractSignedAt: '2026-05-01T00:00:00.000Z',
      contractStartDate: '2026-05-01T00:00:00.000Z',
      contractEndDate: '2027-05-01T00:00:00.000Z',
      contractFileUrl: 'https://example.com/contracts/HC-2026-OPS-001.pdf',
      revenueSharePercent: 30,
      reason: 'admin hosting operation binding contract test'
    }
  })

  expect(response.statusCode).toBe(200)
  return response.json().data as { id: string }
}

async function createAdminBindingDirect(input: {
  accountId?: string
  vehicleId: string
  status?: string
  sourceType?: string
  plateNumber?: string
  insuranceStatus?: string | null
  nextMaintenanceAt?: Date | null
  contractNo?: string | null
  contractStatus?: string
  contractSignedAt?: Date | null
  contractStartDate?: Date | null
  contractEndDate?: Date | null
  contractFileUrl?: string | null
  signatureAssetUrl?: string | null
  revenueSharePercent?: number | null
}) {
  return prisma.hostingVehicleBinding.create({
    data: {
      accountId: input.accountId ?? customerId,
      vehicleId: input.vehicleId,
      status: input.status ?? 'active',
      sourceType: input.sourceType ?? BINDING_SOURCE,
      plateNumber: input.plateNumber ?? '沪A-HOST2',
      insuranceStatus: input.insuranceStatus,
      nextMaintenanceAt: input.nextMaintenanceAt,
      contractNo: input.contractNo,
      contractStatus: input.contractStatus ?? 'active',
      contractSignedAt: input.contractSignedAt,
      contractStartDate: input.contractStartDate,
      contractEndDate: input.contractEndDate,
      contractFileUrl: input.contractFileUrl,
      signatureAssetUrl: input.signatureAssetUrl,
      revenueSharePercent: input.revenueSharePercent ?? 70
    }
  })
}

async function ensureAlternateCustomer() {
  const account = await prisma.account.upsert({
    where: {
      phone: '13800008801'
    },
    update: {
      nickname: 'hosting ops alternate owner'
    },
    create: {
      phone: '13800008801',
      passwordHash: 'test-hash',
      nickname: 'hosting ops alternate owner',
      gender: 0,
      userType: 'customer',
      status: 'active',
      roles: ['customer'],
      balance: 0
    }
  })

  return account.id
}

beforeAll(async () => {
  app = await createApp()
  await assertIsolatedContractApp(app)
  await app.ready()

  const customer = await prisma.account.findUnique({
    where: {
      phone: '13800000000'
    }
  })

  if (!customer) {
    throw new Error('seeded customer missing')
  }

  customerId = customer.id
  alternateCustomerId = await ensureAlternateCustomer()
  adminToken = await login('13900000000')
  customerToken = await login('13800000000')
})

beforeEach(async () => {
  await cleanupHostingOpsFixtures()
  alternateCustomerId = await ensureAlternateCustomer()
})

afterAll(async () => {
  await cleanupHostingOpsFixtures()
  await prisma.vehicle.deleteMany({ where: { id: { in: ['hosting-summary-active', 'hosting-summary-paused'] } } })
  await app.close()
})

describe('admin hosting operations contract', () => {
  it('shares the prior vehicle mandate across charges and settles each charge once', async () => {
    const owner = await prisma.account.update({ where: { id: alternateCustomerId }, data: { balance: 5200 } })
    await resetPaymentPassword(prisma, owner.id, '123456')
    const ownerHeaders = { authorization: 'Bearer ' + await issueTestCustomerToken(app, owner.id) }
    const roles = [{ id: 6, code: 'finance_admin', type: 'admin', name: '财务管理员' }]
    const staff = await prisma.account.create({ data: { phone: '13800008892', userType: 'staff', staffScope: 'headquarters', nickname: '平台财务', passwordHash: await hashPassword('Passw0rd!'), roles } })
    const staffHeaders = { authorization: 'Bearer ' + await login(staff.phone) }
    const binding = await createAdminBindingDirect({ accountId: owner.id, vehicleId: 'vehicle_002' })
    const grantsUrl='/api/v1/hosting/vehicles/'+binding.vehicleId+'/cost-authorizations'
    const mandate = {requestId:'hosting-test-mandate-001',paymentPassword:'123456',costType:'维修',amountCents:2100,expiresAt:new Date(Date.now()+3600000).toISOString()}
    const grant=(body=mandate,headers=ownerHeaders)=>app.inject({method:'POST',url:grantsUrl,headers,payload:body})
    const charge=(number:string,amount:number,costType='维修')=>prisma.hostingCostCharge.create({data:{chargeNo:number,bindingId:binding.id,ownerId:owner.id,vehicleId:binding.vehicleId,costType,reason:'维修成本',amount,ownerConfirmationRequired:false}})
    const collect=(id:string,mobile=false)=>app.inject({method:'POST',url:(mobile?'/api/ops':'/api/admin')+'/v1/hosting/cost-charges/'+id+'/pay-wallet',headers:mobile?staffHeaders:{authorization:'Bearer '+adminToken},payload:{}})
    try {
      expect((await grant(mandate,{authorization:'Bearer '+customerToken})).statusCode).toBe(403)
      expect((await grant({...mandate,expiresAt:new Date(0).toISOString()})).statusCode).toBe(409)
      expect((await grant()).statusCode).toBe(200)
      expect((await grant()).statusCode).toBe(200)
      expect(await prisma.hostingChargeAuthorization.count({where:{bindingId:binding.id}})).toBe(1)
      const c=await charge('HOST-AUTH-FIRST',1200), d=await charge('HOST-AUTH-SECOND',800), e=await charge('HOST-AUTH-THIRD',800), wrong=await charge('HOST-AUTH-WRONG',100,'保险')
      const pending = () => app.inject({ url: '/api/ops/v1/hosting/cost-charges/owner-pending', headers: staffHeaders })
      expect((await pending()).json().data.items).not.toContainEqual(expect.objectContaining({ id: c.id }))
      expect((await collect(wrong.id)).statusCode).toBe(409)
      await prisma.account.update({where:{id:staff.id},data:{roles:[]}})
      expect((await collect(c.id,true)).statusCode).toBe(403)
      expect((await pending()).statusCode).toBe(403)
      const custom = { id: 9794, code: 'contract_hq_collector', name: '总部托管收款员', type: 'admin' }
      await prisma.adminRolePermission.create({data:{roleCode:custom.code,roleName:custom.name,roleType:custom.type,permissions:['finance.hosting_cost.collect']}})
      await prisma.account.update({where:{id:staff.id},data:{roles:[custom],usesScopedRoleGrants:true,headquartersRoleGrants:{create:{roleCode:custom.code}}}})
      await prisma.account.update({where:{id:owner.id},data:{balance:100}})
      expect((await collect(c.id)).statusCode).toBe(409)
      expect((await prisma.hostingChargeAuthorization.findUniqueOrThrow({where:{id:mandate.requestId}})).remainingAmount).toBe(2100)
      await prisma.account.update({where:{id:owner.id},data:{balance:5200}})
      const collections = await Promise.all([collect(c.id,true),collect(c.id,true)])
      expect(collections.map(r=>r.statusCode), collections.map(r=>r.body).join('\n')).toEqual([200,200])
      expect(await prisma.walletTransaction.count({where:{relatedId:c.id}})).toBe(1)
      expect(await prisma.adminAuditLog.count({where:{action:'hosting.cost.collect',targetId:c.id}})).toBe(1)
      expect((await Promise.all([collect(d.id),collect(e.id,true)])).map(r=>r.statusCode).sort()).toEqual([200,409])
      expect((await prisma.account.findUniqueOrThrow({where:{id:owner.id}})).balance).toBe(3200)
      expect((await prisma.hostingChargeAuthorization.findUniqueOrThrow({where:{id:mandate.requestId}})).remainingAmount).toBe(100)
      const small=await charge('HOST-AUTH-SMALL',100)
      await prisma.hostingChargeAuthorization.update({where:{id:mandate.requestId},data:{expiresAt:new Date(0)}})
      expect((await collect(small.id)).statusCode).toBe(409)
      const next={...mandate,requestId:'hosting-test-mandate-002'}
      expect((await grant(next)).statusCode).toBe(200)
      expect((await app.inject({method:'POST',url:grantsUrl+'/'+next.requestId+'/revoke',headers:ownerHeaders})).statusCode).toBe(200)
      expect((await collect(small.id)).statusCode).toBe(409)
    } finally {
      const bills=await prisma.hostingCostCharge.findMany({where:{bindingId:binding.id},select:{id:true}})
      await prisma.adminAuditLog.deleteMany({where:{targetId:{in:[...bills.map(c=>c.id),'hosting-test-mandate-001','hosting-test-mandate-002']}}})
      await prisma.hostingCostCharge.deleteMany({where:{bindingId:binding.id}})
      await prisma.hostingChargeAuthorization.deleteMany({where:{bindingId:binding.id}})
      await prisma.walletFundingMovement.deleteMany({where:{accountId:owner.id}})
      await prisma.walletFundingLot.deleteMany({where:{accountId:owner.id}})
      await prisma.adminRolePermission.deleteMany({where:{roleCode:'contract_hq_collector'}})
    }
  })

  it('rejects a cost charge with no binding and creates a pending charge for the bound owner', async () => {
    const binding = await createAdminBindingDirect({ vehicleId: 'vehicle_002' })
    const charge = (id: string) => app.inject({
      method: 'POST', url: `/api/admin/v1/hosting/bindings/${id}/cost-charges`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { costType: '维修', amount: 12.34, reason: '维修工时' }
    })
    expect((await charge('missing-binding')).statusCode).toBe(404)
    const result = await charge(binding.id)
    expect(result.statusCode, result.body).toBe(200)
    expect(await prisma.hostingCostCharge.findUnique({ where: { id: result.json().data.id } }))
      .toMatchObject({ amount: 1234, status: 'pending', ownerId: binding.accountId, vehicleId: binding.vehicleId })
  })

  it('requires pc admin permission for hosting operations endpoints', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/hosting/vehicle-bindings?page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(response.statusCode).toBe(403)
    expect(response.json()).toMatchObject({
      code: 403
    })
  })

  it('移动托管绑定拒绝顾客代办，总部创建后车辆唯一归属指定车主', async () => {
    const url = '/api/ops/v1/hosting/vehicle-bindings'
    const payload = { accountId: customerId, vehicleId: 'vehicle_002', sourceType: BINDING_SOURCE, plateNumber: '沪A-HOST2', revenueSharePercent: 30, reason: '核对托管资料' }
    const create = (token: string) => app.inject({ method: 'POST', url, headers: { authorization: 'Bearer ' + token }, payload })
    const where = { vehicleId: payload.vehicleId }
    expect(await prisma.hostingVehicleBinding.count({ where })).toBe(0)
    expect((await create(customerToken)).statusCode).toBe(403)
    expect(await prisma.hostingVehicleBinding.count({ where })).toBe(0)
    const created = await create(adminToken)
    expect(created.statusCode, created.body).toBe(200)
    expect(await prisma.hostingVehicleBinding.findMany({ where })).toMatchObject([{ id: created.json().data.id, accountId: customerId, vehicleId: payload.vehicleId }])
  })

  it('shares binding creation, versioned edits and ownership protections with mobile staff', async () => {
    const roles = [{ id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }]
    const staff = await prisma.account.create({ data: { phone: '13800008896', userType: 'staff', staffScope: 'headquarters', nickname: '托管运营', passwordHash: await hashPassword('Passw0rd!'), roles } })
    const opsHeaders = { authorization: 'Bearer ' + await login(staff.phone) }
    const pcHeaders = { authorization: `Bearer ${adminToken}` }
    const base = '/v1/hosting/vehicle-bindings'
    const data = { revenueSharePercent: 30, vehicleId: 'vehicle_002', sourceType: BINDING_SOURCE, plateNumber: '沪A-HOST2', reason: '核对托管资料' }
    try {
      const owner = await prisma.account.findUniqueOrThrow({ where: { id: customerId } })
      const vehicle = await prisma.vehicle.findUniqueOrThrow({ where: { id: data.vehicleId } })
      const lookupOwner = () => app.inject({ method: 'POST', url: `/api/ops${base}/owner-lookup`, headers: opsHeaders, payload: { phone: owner.phone } })
      const listVehicles = () => app.inject({ url: `/api/ops${base}/vehicle-options?keyword=${encodeURIComponent(vehicle.name)}`, headers: opsHeaders })
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
      const bindings = await prisma.hostingVehicleBinding.findMany({ where: { vehicleId: vehicle.id }, orderBy: { id: 'asc' } })
      expect((await lookupOwner()).statusCode).toBe(403)
      expect(await prisma.hostingVehicleBinding.findMany({ where: { vehicleId: vehicle.id }, orderBy: { id: 'asc' } })).toEqual(bindings)
      expect((await listVehicles()).statusCode).toBe(403)
      await prisma.account.update({ where: { id: staff.id }, data: { roles } })
      const lookup = await lookupOwner()
      expect(lookup.statusCode, lookup.body).toBe(200)
      expect(lookup.json().data).toEqual({ id: owner.id, nickname: owner.nickname })
      const options = await listVehicles()
      expect(options.statusCode, options.body).toBe(200)
      expect(options.json().data).toContainEqual(expect.objectContaining({ id: vehicle.id }))
      const create = (mobile: boolean, accountId: string) => app.inject({ method: 'POST', url: `/api/${mobile ? 'ops' : 'admin'}${base}`, headers: mobile ? opsHeaders : pcHeaders, payload: { ...data, accountId } })
      const invalidCreate = await app.inject({ method: 'POST', url: `/api/admin${base}`, headers: pcHeaders, payload: { ...data, accountId: owner.id, revenueSharePercent: 65 } })
      expect(invalidCreate.statusCode).toBe(400)
      const pausedBinding = await createAdminBindingDirect({ accountId: alternateCustomerId, vehicleId: data.vehicleId, status: 'paused' })
      expect((await create(true, owner.id)).statusCode).toBe(409)
      await prisma.hostingVehicleBinding.delete({ where: { id: pausedBinding.id } })
      const results = await Promise.all([create(true, owner.id), create(false, alternateCustomerId)])
      expect(results.map(result => result.statusCode).sort(), results.map(result => result.body).join('\n')).toEqual([200, 409])
      const binding = results.find(result => result.statusCode === 200)!.json().data
      const edit = (payload: object) => app.inject({ method: 'PATCH', url: `/api/ops${base}/${binding.id}`, headers: opsHeaders, payload: { reason: data.reason, expectedUpdatedAt: binding.updatedAt, ...payload } })
      expect((await edit({ contractFileUrl: 'https://example.com/not-accepted.pdf' })).statusCode).toBe(400)
      expect((await edit({ revenueSharePercent: 65 })).statusCode).toBe(400)
      expect((await edit({ revenueSharePercent: 40 })).statusCode).toBe(409)
      const updated = await edit({ contractNo: '手机维护', insuranceStatus: '有效', revenueSharePercent: 30 })
      expect(updated.statusCode, updated.body).toBe(200)
      const latest = updated.json().data
      expect(latest).toMatchObject({ contractNo: '手机维护', insuranceStatus: '有效', revenueSharePercent: 30 })
      expect(latest.account).not.toHaveProperty('phone')
      expect((await edit({ contractNo: '过期版本' })).statusCode).toBe(409)
      const charge = await prisma.hostingCostCharge.create({ data: { chargeNo: `${ORDER_NO_PREFIX}OWNERGUARD`, bindingId: binding.id, ownerId: binding.accountId, vehicleId: binding.vehicleId, amount: 100, costType: '维护', reason: '验收测试' } })
      const otherOwner = binding.accountId === owner.id ? alternateCustomerId : owner.id
      const rejected = await edit({ accountId: otherOwner, expectedUpdatedAt: latest.updatedAt })
      expect(rejected.statusCode, rejected.body).toBe(409)
      expect(await prisma.hostingCostCharge.findUnique({ where: { id: charge.id } })).toMatchObject({ ownerId: binding.accountId })
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
      expect((await edit({ contractNo: '撤权操作', expectedUpdatedAt: latest.updatedAt })).statusCode).toBe(403)
    } finally {
      await prisma.account.delete({ where: { id: staff.id } })
    }
  })

  it('总部员工从移动端终止有效托管并暂停分账', async () => {
    const { id } = await createAdminBinding()
    const binding = await prisma.hostingVehicleBinding.findUniqueOrThrow({ where: { id } })
    const roles = [{ id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }]
    const staff = await prisma.account.create({ data: { phone: '13800008794', userType: 'staff', staffScope: 'headquarters', nickname: '托管终止', passwordHash: await hashPassword('Passw0rd!'), roles } })
    try {
      const headers = { authorization: 'Bearer ' + await login(staff.phone, '127.0.0.14') }
      const reason = '隔离测试托管终止'
      const result = await app.inject({ method: 'POST', url: `/api/ops/v1/hosting/bindings/${id}/terminate`, headers, payload: { reason, expectedUpdatedAt: binding.updatedAt.toISOString() } })
      expect(result.statusCode, result.body).toBe(200)
      const expected = { id, status: 'terminated', contractStatus: 'terminated', incomePayoutPaused: true }
      expect(result.json().data).toMatchObject({ ...expected, reason, terminatedAt: expect.any(String) })
      expect(await prisma.hostingVehicleBinding.findUniqueOrThrow({ where: { id } })).toMatchObject({ ...expected, terminatedAt: expect.any(Date) })
      expect(await prisma.adminAuditLog.count({ where: { actorId: staff.id, targetId: id, action: 'terminate', reason } })).toBe(1)
    } finally {
      await prisma.account.delete({ where: { id: staff.id } })
    }
  })

  it('terminates hosting once across clients and blocks overdue rental and unpaid costs', async () => {
    const { id } = await createAdminBinding()
    const binding = await prisma.hostingVehicleBinding.findUniqueOrThrow({ where: { id } })
    const order = await createIncomeOrder({ orderNo: `${ORDER_NO_PREFIX}TERMINATION`, vehicleId: binding.vehicleId, actualAmount: 10000, status: 'in_use', pickupTime: new Date('2026-11-01T00:00:00Z'), returnTime: new Date('2026-11-02T00:00:00Z') })
    const roles = [{ id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }]
    const staff = await prisma.account.create({ data: { phone: '13800008895', userType: 'staff', staffScope: 'headquarters', nickname: '托管运营', passwordHash: await hashPassword('Passw0rd!'), roles } })
    const mobileHeaders = { authorization: 'Bearer ' + await login(staff.phone) }
    const pcHeaders = { authorization: `Bearer ${adminToken}` }
    const reason = '合同到期，完成托管交接'
    const terminate = (mobile: boolean) => app.inject({ method: 'POST', url: `/api/${mobile ? 'ops' : 'admin'}/v1/hosting/bindings/${id}/terminate`, headers: mobile ? mobileHeaders : pcHeaders, payload: { reason, expectedUpdatedAt: binding.updatedAt.toISOString() } })
    try {
      const setStatus = (status: string) => app.inject({ method: 'PATCH', url: `/api/admin/v1/hosting/vehicle-bindings/${id}`, headers: pcHeaders, payload: { status, reason } })
      expect((await setStatus('paused')).statusCode).toBe(409)
      const bypass = await app.inject({ method: 'PATCH', url: `/api/admin/v1/hosting/vehicle-bindings/${id}`, headers: pcHeaders, payload: { status: 'terminated', reason } })
      expect(bypass.statusCode, bypass.body).toBe(409)
      for (const status of ['in_use', 'suspended', 'settled_pending_payment']) {
        await prisma.order.update({ where: { id: order.id }, data: { status } })
        const blocked = await terminate(true)
        expect(blocked.statusCode, blocked.body).toBe(409)
        expect(blocked.body).toContain(order.orderNo)
      }
      await prisma.order.update({ where: { id: order.id }, data: { status: 'completed' } })
      const charge = await prisma.hostingCostCharge.create({ data: { chargeNo: `${ORDER_NO_PREFIX}UNPAID`, bindingId: id, ownerId: binding.accountId, vehicleId: binding.vehicleId, amount: 100, costType: '维护', reason: '验收测试' } })
      const blocked = await terminate(false)
      expect(blocked.statusCode, blocked.body).toBe(409)
      expect(blocked.body).toContain(charge.chargeNo)
      await prisma.hostingCostCharge.update({ where: { id: charge.id }, data: { status: 'paid', paidAt: new Date() } })
      const results = await Promise.all([terminate(false), terminate(true)])
      expect(results.map(result => result.statusCode).sort(), results.map(result => result.body).join('\n')).toEqual([200, 409])
      expect(await prisma.hostingVehicleBinding.findUnique({ where: { id } })).toMatchObject({ status: 'terminated', contractStatus: 'terminated', incomePayoutPaused: true, location: binding.location, terminatedAt: expect.any(Date) })
      expect(await prisma.adminAuditLog.count({ where: { targetId: id, action: 'terminate', reason } })).toBe(1)
      expect((await setStatus('active')).statusCode).toBe(409)
      const resumePayout = await app.inject({ method: 'POST', url: `/api/admin/v1/hosting/bindings/${id}/income-payout-pause`,
        headers: pcHeaders, payload: { paused: false, reason } })
      expect(resumePayout.statusCode).toBe(409)
      const afterTermination = await app.inject({ method: 'POST', url: `/api/admin/v1/hosting/bindings/${id}/cost-charges`, headers: pcHeaders, payload: { costType: '维修', amount: 1, reason } })
      expect(afterTermination.statusCode, afterTermination.body).toBe(409)
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
      expect((await terminate(true)).statusCode).toBe(403)
    } finally {
      await prisma.account.delete({ where: { id: staff.id } })
    }
  })

  it('removes a delisted hosting vehicle from new rental routes and preserves completion settlement', async () => {
    const offer = await prisma.specialOfferProduct.findUniqueOrThrow({
      where: { id: 'offer_sh_hz_4d' }, include: { vehicle: true }
    })
    const { vehicle } = offer
    const original = await createAdminBindingDirect({ vehicleId: vehicle.id, revenueSharePercent: 70 })
    const pcHeaders = { authorization: `Bearer ${adminToken}` }
    const headers = { authorization: `Bearer ${customerToken}` }
    const order = await createIncomeOrder({ orderNo: `${ORDER_NO_PREFIX}DELISTED-INCOME`, vehicleId: vehicle.id,
      actualAmount: 80000, status: 'in_use', pickupTime: new Date('2026-11-01T00:00:00Z'), returnTime: new Date('2026-11-02T00:00:00Z') })
    const setStatus = (status: string) => app.inject({
      method: 'PATCH', url: `/api/admin/v1/hosting/vehicle-bindings/${original.id}`, headers: pcHeaders, payload: { status, reason: '测试租赁上下架' }
    })
    try {
      expect((await setStatus('paused')).statusCode).toBe(409)
      await completeHostingOrder(order.id)
      expect((await app.inject({ url: `/api/v1/vehicles/${vehicle.id}` })).statusCode).toBe(200)
      expect((await app.inject({ url: `/api/v1/special-offers/${offer.id}` })).statusCode).toBe(200)
      expect((await setStatus('paused')).statusCode).toBe(200)
      await prisma.hostingVehicleBinding.update({ where: { id: original.id }, data: { revenueSharePercent: 60 } })

      const results = await Promise.all([
        app.inject({ url: `/api/v1/vehicles?storeId=${vehicle.storeId}` }),
        app.inject({ url: `/api/v1/vehicles/${vehicle.id}` }),
        app.inject({ url: `/api/v1/vehicles/${vehicle.id}/pricing-calendar?startDate=2028-05-20&endDate=2028-05-21` }),
        app.inject({ url: `/api/v1/special-offers/${offer.id}/availability?pickupDate=2028-05-20` }),
        app.inject({ method: 'POST', url: '/api/v1/vehicles/lock', headers, payload: { vehicleId: vehicle.id, startDate: '2028-05-20', endDate: '2028-05-21' } }),
        app.inject({ method: 'POST', url: '/api/v1/orders/calculate-price', headers, payload: { vehicleId: vehicle.id, pickupTime: '2028-05-20', returnTime: '2028-05-21' } }),
        app.inject({ method: 'PATCH', url: `/api/admin/v1/special-offers/${offer.id}`, headers: pcHeaders, payload: { active: true } })
      ])
      expect(results.map(result => result.statusCode), results.map(result => result.body).join('\n')).toEqual([200, 404, 404, 404, 409, 404, 409])
      expect(results[0]!.json().data.list).not.toContainEqual(expect.objectContaining({ id: vehicle.id }))

      const rentalNotice = await prisma.rentalRuleDocument.findUniqueOrThrow({ where: { productType: 'vehicle' } })
      const specialNotice = await prisma.rentalRuleDocument.findUniqueOrThrow({ where: { productType: 'special-offer' } })
      const contactInfo = { name: '测试车主', phone: '13800000000', ocrToken: '测试预约' }
      const ordinary = await app.inject({ method: 'POST', url: '/api/v1/orders', headers, payload: {
        vehicleId: vehicle.id, pickupStoreId: vehicle.storeId, returnStoreId: vehicle.storeId, pickupTime: '2028-05-20 09:00:00', returnTime: '2028-05-21 09:00:00',
        rentalNoticeVersion: rentalNotice.version, rentalNoticeAccepted: true, contactInfo
      } })
      expect(ordinary.statusCode, ordinary.body).toBe(404)
      const special = await app.inject({ method: 'POST', url: '/api/v1/special-offers/orders', headers, payload: {
        offerId: offer.id, returnStoreId: 'store_hz_001', pickupDate: '2028-05-20', attemptId: crypto.randomUUID(), quoteVersion: '0'.repeat(64),
        rentalNoticeVersion: specialNotice.version, rentalNoticeAccepted: true, contactInfo
      } })
      expect(special.statusCode, special.body).toBe(404)
      const review = () => app.inject({ url: `/api/admin/v1/hosting/income-ledger/${order.id}/settlement-review`, headers: pcHeaders })
      expect((await review()).json().data).toMatchObject({ canSettle: true, ownerShareAmount: 560, registeredSharePercent: 70 })
      const pausePayout = (paused: boolean) => app.inject({ method: 'POST',
        url: `/api/admin/v1/hosting/bindings/${original.id}/income-payout-pause`, headers: pcHeaders, payload: { paused, reason: '测试独立付款状态' } })
      expect((await pausePayout(true)).statusCode).toBe(200)
      expect((await review()).json().data).toMatchObject({ canSettle: false, ownerShareAmount: 560 })
      expect((await pausePayout(false)).statusCode).toBe(200)
      expect((await setStatus('active')).statusCode).toBe(200)
      expect((await app.inject({ url: `/api/v1/vehicles/${vehicle.id}` })).statusCode).toBe(200)
      expect((await app.inject({ url: `/api/v1/special-offers/${offer.id}` })).statusCode).toBe(200)
    } finally {
      await prisma.hostingVehicleBinding.update({ where: { id: original.id }, data: {
        status: original.status, revenueSharePercent: original.revenueSharePercent, incomePayoutPaused: original.incomePayoutPaused
      } })
    }
  })

  it('settles a completed hosting order captured before termination to the original owner wallet', async () => {
    const binding = await createAdminBindingDirect({ vehicleId: 'vehicle_002', revenueSharePercent: 60 })
    const order = await createIncomeOrder({ orderNo: `${ORDER_NO_PREFIX}TERMINATED-INCOME`, vehicleId: binding.vehicleId, actualAmount: 80000, status: 'in_use', pickupTime: new Date('2026-11-01T00:00:00Z'), returnTime: new Date('2026-11-02T00:00:00Z') })
    await completeHostingOrder(order.id)
    const ownerBefore = await prisma.account.findUniqueOrThrow({ where: { id: binding.accountId }, select: { balance: true } })
    const response = await app.inject({ method: 'POST', url: `/api/admin/v1/hosting/bindings/${binding.id}/terminate`, headers: { authorization: `Bearer ${adminToken}` }, payload: { reason: '合同到期，结算已完成订单' } })
    expect(response.statusCode, response.body).toBe(200)
    const review = await app.inject({ url: `/api/admin/v1/hosting/income-ledger/${order.id}/settlement-review`, headers: { authorization: `Bearer ${adminToken}` } })
    expect(review.statusCode, review.body).toBe(200)
    expect(review.json().data).toMatchObject({ canSettle: true, ownerShareAmount: 480 })
    const settle = await app.inject({ method: 'POST', url: `/api/admin/v1/hosting/income-ledger/${order.id}/settle`, headers: { authorization: `Bearer ${adminToken}` } })
    expect(settle.statusCode, settle.body).toBe(200)
    expect(settle.json().data).toMatchObject({ amount: 480, accountId: binding.accountId })
    expect(await prisma.account.findUnique({ where: { id: binding.accountId }, select: { balance: true } })).toEqual({ balance: ownerBefore.balance + 48000 })
    expect(await prisma.walletTransaction.count({ where: { relatedType: 'hosting_order_income', relatedId: order.id } })).toBe(1)
  })

  it('shares paginated hosting reads with platform staff and excludes private fields on mobile', async () => {
    const contractNo = 'HC-MOBILE-LEDGER-CHECK'
    const binding = await createAdminBindingDirect({ vehicleId: 'vehicle_002', contractNo, contractFileUrl: 'https://example.com/contract.pdf', signatureAssetUrl: 'https://example.com/signature.png' })
    const order = await createIncomeOrder({ orderNo: `${ORDER_NO_PREFIX}MOBILE`, vehicleId: 'vehicle_002', actualAmount: 80000, status: 'in_use', pickupTime: new Date('2026-11-01T00:00:00Z'), returnTime: new Date('2026-11-02T00:00:00Z') })
    await completeHostingOrder(order.id)
    const roles = [{ id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }]
    const staff = await prisma.account.create({ data: { phone: '13800008893', userType: 'staff', staffScope: 'headquarters', nickname: '托管运营', passwordHash: await hashPassword('Passw0rd!'), roles } })
    const headers = { authorization: 'Bearer ' + await login(staff.phone) }
    try {
      const base = '/api/ops/v1/hosting'
      const paths = [`/vehicle-bindings?keyword=${contractNo}&pageSize=1`, '/income-ledger?vehicleId=vehicle_002&startDate=2026-11-01&endDate=2026-11-03&pageSize=1']
      const list = await app.inject({ url: base + paths[0], headers })
      expect(list.statusCode, list.body).toBe(200)
      const payload = list.json().data
      const row = payload.bindings.find((item: { id: string }) => item.id === binding.id)
      expect(row).toMatchObject({ id: binding.id, account: { id: customerId } })
      expect(row.account).not.toHaveProperty('phone')
      expect(row).not.toHaveProperty('contractFileUrl')
      expect(row).not.toHaveProperty('signatureAssetUrl')
      expect(payload.pagination.pageSize).toBe(1)
      const ledger = await app.inject({ url: base + paths[1], headers })
      expect(ledger.statusCode, ledger.body).toBe(200)
      const entries = ledger.json().data
      expect(entries).toMatchObject({ pagination: { pageSize: 1 }, incomeRecords: [{ id: order.id, amount: 800 }] })
      expect(entries.incomeRecords[0].account).not.toHaveProperty('phone')
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
      for (const path of paths) expect((await app.inject({ url: base + path, headers })).statusCode).toBe(403)
    } finally {
      await prisma.account.delete({ where: { id: staff.id } })
    }
  })

  it('统一托管分账按原单应付分录确认基数和累计冲减后的车主金额', async () => {
    const binding = await createAdminBindingDirect({ vehicleId: 'vehicle_002' })
    const order = await createIncomeOrder({ orderNo: ORDER_NO_PREFIX + 'ORDER-BASIS', vehicleId: binding.vehicleId, actualAmount: 110000,
      status: 'in_use', pickupTime: new Date(), returnTime: new Date() })
    await completeHostingOrder(order.id)
    const plan = await prisma.commissionPlan.create({ data: { planNo: order.orderNo, version: 1, businessType: 'vehicle_rental', basisType: 'fee_items',
      participants: [], settlementTrigger: 'order_completed_refund_window', settlementCycle: 'monthly', refundAdjustmentRule: 'proportional',
      snapshot: { rentalTerms: { sourceType: 'hosting', hostingBasis: 'order_distributable' } }, createdById: customerId } })
    const review = async () => (await app.inject({ url: '/api/admin/v1/hosting/income-ledger/' + order.id + '/settlement-review',
      headers: { authorization: 'Bearer ' + adminToken } })).json().data
    try {
      await prisma.order.update({ where: { id: order.id }, data: { commissionPlanId: plan.id, commissionPlanVersion: 1 } })
      expect(await review()).toMatchObject({ canSettle: false, ownerShareAmount: null })
      await prisma.commissionAllocation.create({ data: { orderId: order.id, planId: plan.id, planVersion: 1, partyId: binding.accountId, partyRole: 'hosting_owner',
        basisCents: 100000, basisPoints: 7000, amountCents: 70000, adjustmentCents: 7000, feeSnapshot: {}, planSnapshot: plan.snapshot! } })
      expect(await review()).toMatchObject({ canSettle: false })
      const frozen = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, select: { attributionSnapshot: true } })
      await prisma.order.update({ where: { id: order.id }, data: { attributionSnapshot: { ...(frozen.attributionSnapshot as Record<string, string>), rentalCommissionPostedAt: new Date().toISOString() } } })
      expect(await review()).toMatchObject({ rentalFeeBase: 1000, ownerShareAmount: 630, canSettle: true })
    } finally {
      await prisma.commissionAllocation.deleteMany({ where: { orderId: order.id } })
      await prisma.commissionPlan.delete({ where: { id: plan.id } })
    }
  })

  it('shares payouts pause across both clients and denies settlement while paused', async () => {
    const todayInChina = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)
    const binding = await createAdminBindingDirect({ vehicleId: 'vehicle_002', contractEndDate: new Date(todayInChina) })
    const order = await createIncomeOrder({ orderNo: `${ORDER_NO_PREFIX}PAUSED`, vehicleId: binding.vehicleId, actualAmount: 80000, status: 'completed', pickupTime: new Date('2026-11-01T00:00:00Z'), returnTime: new Date('2026-11-02T00:00:00Z') })
    const roles = [{ id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }]
    const staff = await prisma.account.create({ data: { phone: '13800008894', userType: 'staff', staffScope: 'headquarters', nickname: '托管运营', passwordHash: await hashPassword('Passw0rd!'), roles } })
    const mobileHeaders = { authorization: 'Bearer ' + await login(staff.phone) }
    const pcHeaders = { authorization: `Bearer ${adminToken}` }
    const path = `/v1/hosting/bindings/${binding.id}/income-payout-pause`
    const pause = (prefix: 'ops' | 'admin', paused: boolean, expectedUpdatedAt?: string) => app.inject({ method: 'POST', url: `/api/${prefix}${path}`, headers: prefix === 'ops' ? mobileHeaders : pcHeaders, payload: { paused, reason: '核对托管结算', expectedUpdatedAt } })
    const settle = (mobile = false) => app.inject({ method: 'POST', url: `/api/${mobile ? 'ops' : 'admin'}/v1/hosting/income-ledger/${order.id}/settle`, headers: mobile ? mobileHeaders : pcHeaders })
    const review = () => app.inject({ url: `/api/ops/v1/hosting/income-ledger/${order.id}/settlement-review`, headers: mobileHeaders })
    const ownerBefore = await prisma.account.findUniqueOrThrow({ where: { id: binding.accountId }, select: { balance: true } })
    try {
      expect((await settle()).statusCode).toBe(409)
      expect((await review()).json().data).toMatchObject({ ownerShareAmount: null, canSettle: false, blockers: expect.arrayContaining(['缺少订单履约时锁定的托管合同记录，请核对交车凭证']) })
      await prisma.order.update({where:{id:order.id},data:{status:'in_use'}})
      await completeHostingOrder(order.id)
      const paused = await pause('ops', true, binding.updatedAt.toISOString())
      expect(paused.statusCode, paused.body).toBe(200)
      expect(paused.json().data.incomePayoutPaused).toBe(true)
      const preview = await review()
      expect(preview.statusCode, preview.body).toBe(200)
      expect(preview.json().data).toMatchObject({ posted: null, rentalFeeBase: 800, blockers: expect.arrayContaining(['托管收益付款已暂停']) })
      expect((await pause('ops', false, binding.updatedAt.toISOString())).statusCode).toBe(409)
      const settlement = await settle()
      expect(settlement.statusCode, settlement.body).toBe(409)
      expect(settlement.body).toContain('收益付款已暂停')
      expect(await prisma.walletTransaction.count({ where: { relatedType: 'hosting_order_income', relatedId: order.id } })).toBe(0)
      const resumed = await pause('admin', false, paused.json().data.updatedAt)
      expect(resumed.statusCode, resumed.body).toBe(200)
      expect(resumed.json().data.incomePayoutPaused).toBe(false)
      expect(await prisma.account.findUnique({ where: { id: binding.accountId }, select: { balance: true } })).toEqual(ownerBefore)
      expect(await prisma.adminAuditLog.count({ where: { targetId: binding.id, action: { in: ['income_payout.pause', 'income_payout.resume'] }, reason: '核对托管结算' } })).toBe(2)
      await prisma.order.update({ where: { id: order.id }, data: { status: 'settled_pending_payment', commissionFeeSnapshot: [{ amountCents: 5000, excludeFromCommission: true }, { amountCents: 3000, excludeFromCommission: false }] } })
      expect((await settle()).statusCode).toBe(409)
      expect((await review()).json().data).toMatchObject({ rentalFeeBase: 750, blockers: expect.arrayContaining(['订单尚未完成结算']) })
      await prisma.order.update({ where: { id: order.id }, data: { status: 'completed' } })
      const payment = await prisma.payment.create({ data: { orderId: order.id, orderNo: order.orderNo, paymentNo: `${order.orderNo}PAY`, paymentMethod: 'balance', amount: 80000, status: 'paid' } })
      const refund = await prisma.paymentRefund.create({ data: { paymentId: payment.id, paymentNo: payment.paymentNo, orderId: order.id, orderNo: order.orderNo, accountId: order.accountId, refundNo: `${order.orderNo}REFUND`, amount: 2000, reason: '核对实收' } })
      expect((await settle()).statusCode).toBe(409)
      expect((await review()).json().data.blockers).toContain('订单退款仍在处理')
      await prisma.paymentRefund.update({ where: { id: refund.id }, data: { status: 'succeeded' } })
      expect((await settle()).statusCode).toBe(409)
      expect((await review()).json().data.blockers).toContain('订单已有退款，请先核对净实收')
      await prisma.paymentRefund.delete({ where: { id: refund.id } })
      const alternate = await ensureAlternateCustomer()
      await prisma.hostingVehicleBinding.update({where:{id:binding.id},data:{accountId:alternate,revenueSharePercent:35}})
      expect((await review()).json().data).toMatchObject({registeredSharePercent:70,ownerShareAmount:525,canSettle:true})
      const listByOwner = async (ownerId: string) => (await app.inject({url: '/api/ops/v1/hosting/income-ledger?vehicleId=vehicle_002&accountId=' + ownerId, headers:mobileHeaders})).json().data.incomeRecords
      expect(await listByOwner(binding.accountId)).toEqual(expect.arrayContaining([expect.objectContaining({id:order.id, accountId:binding.accountId})]))
      expect(await listByOwner(alternate)).not.toEqual(expect.arrayContaining([expect.objectContaining({id:order.id})]))
      const ownerIncome = async (accountId: string) => app.inject({
        url: `/api/v1/hosting/income/detail?vehicleId=${binding.vehicleId}`,
        headers: { authorization: 'Bearer ' + await issueTestCustomerToken(app, accountId) }
      })
      const priorOwnerIncome = await ownerIncome(binding.accountId)
      expect(priorOwnerIncome.statusCode, priorOwnerIncome.body).toBe(200)
      expect(priorOwnerIncome.json().data.incomeRecords).toContainEqual(expect.objectContaining({ id: order.id, amount: 525, status: 'pending' }))
      expect((await ownerIncome(alternate)).json().data.incomeRecords).not.toContainEqual(expect.objectContaining({ id: order.id }))
      const results = await Promise.all([settle(), settle(true)])
      expect(results[0].json().data.accountId).toBe(binding.accountId)
      expect(results[1].json().data).not.toHaveProperty('accountId')
      for (const result of results) {
        expect(result.statusCode, result.body).toBe(200)
        expect(result.json().data).toMatchObject({ id: order.id, amount: 525 })
      }
      expect(await prisma.walletTransaction.count({ where: { relatedType: 'hosting_order_income', relatedId: order.id } })).toBe(1)
      expect(await prisma.walletFundingLot.count({ where: { sourceType: 'hosting_order_income', sourceId: order.id } })).toBe(1)
      expect(await prisma.adminAuditLog.count({ where: { targetId: binding.id, action: 'income_payout.settle' } })).toBe(1)
      expect(await prisma.account.findUnique({ where: { id: binding.accountId }, select: { balance: true } })).toEqual({ balance: ownerBefore.balance + 52500 })
      expect((await review()).json().data).toMatchObject({ blockers: [], canSettle:false, posted: { amount: 525 } })
      expect((await ownerIncome(binding.accountId)).json().data.incomeRecords)
        .toContainEqual(expect.objectContaining({ id: order.id, amount: 525, status: 'completed' }))
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
      expect((await pause('ops', true, resumed.json().data.updatedAt)).statusCode).toBe(403)
      expect((await review()).statusCode).toBe(403)
      expect((await settle(true)).statusCode).toBe(403)
    } finally {
      await prisma.account.delete({ where: { id: staff.id } })
      await prisma.walletTransaction.deleteMany({ where: { relatedType: 'hosting_order_income', relatedId: order.id } })
      await prisma.walletFundingMovement.deleteMany({ where: { relatedType: 'hosting_order_income', relatedId: order.id } })
      await prisma.walletFundingLot.deleteMany({ where: { sourceType: 'hosting_order_income', sourceId: order.id } })
      await prisma.account.update({ where: { id: binding.accountId }, data: { balance: ownerBefore.balance } })
    }
  })

  it('creates and updates hosted vehicle contract bindings while keeping owner APIs clean', async () => {
    const binding = await createAdminBinding()

    const listResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/hosting/vehicle-bindings?keyword=${encodeURIComponent('HOST2')}&page=1&pageSize=20`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        bindings: expect.arrayContaining([
          expect.objectContaining({
            id: binding.id,
            accountId: customerId,
            account: expect.objectContaining({
              phone: '13800000000'
            }),
            vehicleId: 'vehicle_002',
            vehicle: expect.objectContaining({
              id: 'vehicle_002',
              storeId: 'store_sh_001'
            }),
            status: 'active',
            sourceType: BINDING_SOURCE,
            plateNumber: '沪A-HOST2',
            contractNo: 'HC-2026-OPS-001',
            contractStatus: 'active',
            revenueSharePercent: 30,
            incomeSummary: {
              totalIncome: 0,
              todayPending: 0,
              monthEstimate: 0
            }
          })
        ]),
        pagination: expect.any(Object)
      }
    })

    const ownerVehiclesResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/hosting/vehicles',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(ownerVehiclesResponse.statusCode).toBe(200)
    expect(ownerVehiclesResponse.json().data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'vehicle_002',
          plateNumber: '沪A-HOST2'
        })
      ])
    )
    expect(ownerVehiclesResponse.json().data[0]).not.toHaveProperty('contractFileUrl')

    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/hosting/vehicle-bindings/${binding.id}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'paused',
        contractStatus: 'paused',
        contractEndDate: '2026-12-31T00:00:00.000Z',
        revenueSharePercent: 30,
        reason: 'temporary pause during maintenance'
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: binding.id,
        status: 'paused',
        contractStatus: 'paused',
        revenueSharePercent: 30
      }
    })

    const auditCount = await prisma.adminAuditLog.count({
      where: {
        module: 'hosting',
        targetType: 'hosting_vehicle_binding',
        targetId: binding.id
      }
    })
    expect(auditCount).toBeGreaterThanOrEqual(2)
  })

  it('lists hosting income ledger across owned vehicles', async () => {
    await createAdminBindingDirect({vehicleId: 'vehicle_002'})

    const now = new Date()
    const todayStart = new Date(now)
    todayStart.setHours(9, 0, 0, 0)
    const tomorrow = new Date(todayStart)
    tomorrow.setDate(tomorrow.getDate() + 1)

    const monthStart = new Date(now.getFullYear(), now.getMonth(), 2, 10, 0, 0, 0)
    const monthEnd = new Date(monthStart)
    monthEnd.setDate(monthEnd.getDate() + 2)

    await createIncomeOrder({
      orderNo: `${ORDER_NO_PREFIX}${Date.now()}A`,
      vehicleId: 'vehicle_002',
      status: 'in_use',
      actualAmount: 120_000,
      pickupTime: todayStart,
      returnTime: tomorrow
    })
    const orderB = await createIncomeOrder({
      orderNo: `${ORDER_NO_PREFIX}${Date.now()}B`,
      vehicleId: 'vehicle_002',
      status: 'in_use',
      actualAmount: 80_000,
      pickupTime: monthStart,
      returnTime: monthEnd
    })
    const orderC = await createIncomeOrder({
      orderNo: `${ORDER_NO_PREFIX}${Date.now()}C`,
      vehicleId: 'vehicle_002',
      status: 'in_use',
      actualAmount: 50_000,
      pickupTime: monthStart,
      returnTime: monthEnd,
      remarks: 'hosting-owner-order:HSUADMINOPS'
    })

    for (const row of [orderB,orderC]) await completeHostingOrder(row.id)
    const response = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/hosting/income-ledger?accountId=${customerId}&vehicleId=vehicle_002&page=1&pageSize=20`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        summary: {
          totalIncome: 2500,
          todayPending: 1200,
          monthEstimate: 2500
        },
        incomeRecords: expect.arrayContaining([
          expect.objectContaining({
            vehicleId: 'vehicle_002',
            amount: 1200
          }),
          expect.objectContaining({
            vehicleId: 'vehicle_002',
            amount: 800
          })
        ]),
        pagination: {
          current: 1,
          pageSize: 20,
          total: 3,
          pages: 1
        }
      }
    })
  })

  it('returns asset operation summary from real bindings, contracts and income orders', async () => {
    await prisma.vehicle.createMany({ data: ['hosting-summary-active', 'hosting-summary-paused'].map(id => ({
      id, storeId: 'store_hz_001', name: id, brand: '测试品牌', model: '测试车型',
      status: 'available', seats: 4, beds: 2, transmission: '自动', fuelType: '柴油',
      image: '', images: [], features: [], tags: []
    })) })
    const now = new Date()
    const contractEndDate = new Date(now)
    contractEndDate.setDate(contractEndDate.getDate() + 10)
    const maintenanceAt = new Date(now)
    maintenanceAt.setDate(maintenanceAt.getDate() + 7)
    const incomeStart = new Date(now.getFullYear(), now.getMonth(), 3, 9, 0, 0, 0)
    const incomeEnd = new Date(incomeStart)
    incomeEnd.setDate(incomeEnd.getDate() + 2)

    await createAdminBindingDirect({
      vehicleId: 'hosting-summary-active',
      status: 'active',
      plateNumber: '沪A-OPS1',
      insuranceStatus: 'valid through 2026-12-31',
      nextMaintenanceAt: maintenanceAt,
      contractNo: 'HC-2026-OPS-READY',
      contractStatus: 'active',
      contractSignedAt: new Date('2026-05-01T00:00:00.000Z'),
      contractStartDate: new Date('2026-05-01T00:00:00.000Z'),
      contractEndDate,
      contractFileUrl: 'https://example.com/contracts/HC-2026-OPS-READY.pdf',
      signatureAssetUrl: 'https://example.com/signatures/HC-2026-OPS-READY.png'
    })
    await createAdminBindingDirect({
      accountId: alternateCustomerId,
      vehicleId: 'hosting-summary-paused',
      status: 'paused',
      plateNumber: '沪A-OPS2',
      insuranceStatus: null,
      nextMaintenanceAt: null,
      contractNo: null,
      contractStatus: 'draft',
      contractSignedAt: null,
      contractStartDate: null,
      contractEndDate: null,
      contractFileUrl: null,
      signatureAssetUrl: null
    })
    await createIncomeOrder({
      orderNo: `${ORDER_NO_PREFIX}${Date.now()}D`,
      vehicleId: 'hosting-summary-active',
      status: 'completed',
      actualAmount: 90_000,
      pickupTime: incomeStart,
      returnTime: incomeEnd
    })
    await createIncomeOrder({
      orderNo: `${ORDER_NO_PREFIX}${Date.now()}E`,
      vehicleId: 'hosting-summary-paused',
      status: 'completed',
      actualAmount: 30_000,
      pickupTime: incomeStart,
      returnTime: incomeEnd,
      remarks: 'hosting-owner-order:AHOP-OWNER-ORDER'
    })

    const response = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/hosting/vehicle-bindings?keyword=${encodeURIComponent('OPS')}&page=1&pageSize=20`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        assetOperationSummary: {
          totalBindingCount: 2,
          activeBindingCount: 1,
          pausedBindingCount: 1,
          terminatedBindingCount: 0,
          pendingBindingCount: 0,
          contractActiveCount: 1,
          contractExpiringSoonCount: 1,
          contractMissingCount: 1,
          assetRiskCount: 2,
          totalIncome: 1200,
          monthEstimate: 1200,
          averageIncomePerActiveVehicle: 1200,
          assetRiskRecords: expect.arrayContaining([
            expect.objectContaining({
              vehicleId: 'hosting-summary-active',
              riskType: 'contract_expiring_soon',
              riskLevel: 'warning'
            }),
            expect.objectContaining({
              vehicleId: 'hosting-summary-active',
              riskType: 'maintenance_due_soon',
              riskLevel: 'warning'
            }),
            expect.objectContaining({
              vehicleId: 'hosting-summary-paused',
              riskType: 'contract_missing',
              riskLevel: 'warning'
            })
          ])
        }
      }
    })
  })
})

describe('owner-confirmed hosting costs', () => {
  it('opens by current store, pays once by owner, and scopes paid service progress to the current store', async () => {
    const owner = await prisma.account.update({ where: { id: alternateCustomerId }, data: { balance: 5200 } })
    await resetPaymentPassword(prisma, owner.id, '123456')
    const binding = await createAdminBindingDirect({ accountId: owner.id, vehicleId: 'vehicle_002' })
    const vehicle = await prisma.vehicle.findUniqueOrThrow({ where: { id: binding.vehicleId } })
    const otherStore = await prisma.store.findFirstOrThrow({ where: { id: { not: vehicle.storeId }, status: 'active' } })
    const role = { id: 9793, code: 'hosting_cost_contract', name: '托管成本经办', type: 'admin' }
    await prisma.adminRolePermission.create({ data: { roleCode: role.code, roleName: role.name, roleType: role.type, permissions: ['hosting.cost.manage'] } })
    const sessions = new Map<string, string>()
    const passwordHash = await hashPassword('Passw0rd!')
    const staffAt = async (phone: string, storeId: string) => {
      const account = await prisma.account.create({ data: { phone, roles: [role], userType: 'staff', staffScope: 'store', nickname: '托管成本测试员工', passwordHash, staffStores: { create: { storeId } } } })
      const session = await login(phone)
      const selected = await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: { authorization: 'Bearer ' + session }, payload: { storeId } })
      expect(selected.statusCode, selected.body).toBe(200)
      sessions.set(account.id, session)
      return account
    }
    const staff = await staffAt('13800019793', vehicle.storeId)
    const wrongStoreStaff = await staffAt('13800019794', otherStore.id)
    const pcStoreStaff = await staffAt('13800019795', vehicle.storeId)
    const ownerToken = await issueTestCustomerToken(app, owner.id)
    const token = (account: typeof owner) => ({ authorization: 'Bearer ' + (account.id === owner.id ? ownerToken : sessions.get(account.id)) })
    const body = { costType: '维修', amount: 12.34, reason: '更换车辆配件', requestId: 'hosting-owner-bill-001' }
    const ops = '/api/ops/v1/hosting'
    const issue = (headers: ReturnType<typeof token>, payload = body, base = ops) => app.inject({
      method: 'POST', url: `${base}/bindings/${binding.id}/cost-charges`, headers, payload
    })
    const operations = ops + '/cost-operations'
    const services = (account: typeof owner) => app.inject({ method: 'GET', url: operations + '/services', headers: token(account) })
    const chargeIds: string[] = []
    try {
      await prisma.account.update({ where: { id: staff.id }, data: {
        usesScopedRoleGrants: true, staffStores: { create: { storeId: otherStore.id } }
      } })
      await prisma.staffStoreRoleGrant.create({ data: { accountId: staff.id, storeId: vehicle.storeId, roleCode: role.code } })
      const switchStore = (storeId: string) => app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: token(staff), payload: { storeId } })
      expect((await switchStore(otherStore.id)).statusCode).toBe(200)
      expect((await services(staff)).statusCode).toBe(403)
      expect((await app.inject({ method: 'GET', url: operations + '/bindings', headers: token(staff) })).statusCode).toBe(403)
      expect((await switchStore(vehicle.storeId)).statusCode).toBe(200)
      const staffBindings = await app.inject({ method: 'GET', url: operations + '/bindings', headers: token(staff) })
      expect(staffBindings.statusCode).toBe(200)
      expect(staffBindings.json().data.items).toEqual(expect.arrayContaining([expect.objectContaining({ id: binding.id })]))
      const pcBindings = await app.inject({ method: 'GET', url: '/api/admin/v1/hosting/cost-operations/bindings', headers: token(pcStoreStaff) })
      expect(pcBindings.statusCode).toBe(200)
      expect((await issue(token(wrongStoreStaff))).statusCode).toBe(403)
      expect((await issue(token(staff), { ...body, orderId: 'rental-fixture' } as typeof body)).statusCode).toBe(400)
      await prisma.account.update({ where: { id: staff.id }, data: { status: 'inactive' } })
      expect((await issue(token(staff))).statusCode).toBe(401)
      await prisma.account.update({ where: { id: staff.id }, data: { status: 'active' } })

      const issued = await issue(token(staff))
      expect(issued.statusCode, issued.body).toBe(200)
      const charge = issued.json().data
      chargeIds.push(charge.id)
      expect((await issue(token(staff))).json().data.id).toBe(charge.id)
      expect((await issue(token(staff), { ...body, amount: 1 })).statusCode).toBe(409)
      expect(await prisma.hostingCostCharge.findUniqueOrThrow({ where: { id: charge.id } })).toMatchObject({
        orderId: null, ownerId: owner.id, amount: 1234, ownerConfirmationRequired: true, status: 'pending'
      })
      const pcCharge = await issue(token(pcStoreStaff), { ...body, requestId: 'hosting-owner-bill-pc-001' }, '/api/admin/v1/hosting')
      expect(pcCharge.statusCode, pcCharge.body).toBe(200)
      chargeIds.push(pcCharge.json().data.id)
      expect(await prisma.notificationMessage.count({ where: { recipientAccountId: owner.id, type: 'hosting_cost_confirmation' } })).toBe(2)
      expect((await services(staff)).json().data.items).toEqual([])
      const progress = (account: typeof owner, updatedAt: string, status = 'arranged') => app.inject({
        method: 'POST', url: `${operations}/services/${charge.id}/progress`, headers: token(account),
        payload: { status, note: '门店已核实配件', expectedUpdatedAt: updatedAt }
      })
      expect((await progress(staff, charge.updatedAt)).statusCode).toBe(409)
      const pendingUrl = '/v1/hosting/cost-charges/owner-pending'
      const finance = { authorization: 'Bearer ' + adminToken }
      const listPending = (prefix: string, headers = finance) => app.inject({ url: prefix + pendingUrl, headers })
      expect((await listPending('/api/ops', token(staff))).statusCode).toBe(403)
      const regular = await prisma.hostingCostCharge.create({ data: {
        chargeNo: ORDER_NO_PREFIX + 'REGULAR', bindingId: binding.id, ownerId: owner.id, vehicleId: vehicle.id,
        amount: 3200, costType: '维修', reason: '常规费用', ownerConfirmationRequired: false
      } })
      const listUrl = ops + '/cost-charges?ownerId=' + owner.id
      expect((await app.inject({ url: listUrl, headers: token(staff) })).statusCode).toBe(403)
      const mobileCosts = await app.inject({ url: listUrl, headers: finance })
      expect(mobileCosts.statusCode, mobileCosts.body).toBe(200)
      expect(mobileCosts.json().data.items).toContainEqual(expect.objectContaining({ id: regular.id, vehicleId: vehicle.id, ownerId: owner.id, amountCents: 3200 }))
      expect(mobileCosts.json().data.items).not.toContainEqual(expect.objectContaining({ id: charge.id }))
      for (const prefix of ['/api/admin', '/api/ops']) {
        const pending = await listPending(prefix)
        expect(pending.statusCode, pending.body).toBe(200)
        expect(pending.json().data.items).toContainEqual(expect.objectContaining({ id: charge.id, amount: 12.34, amountCents: 1234, status: 'pending', ownerConfirmationRequired: true, authorized: false }))
        const authorized = await app.inject({ url: prefix + '/v1/hosting/cost-charges', headers: finance })
        expect(authorized.json().data.items).not.toContainEqual(expect.objectContaining({ id: charge.id }))
        expect((await app.inject({ method: 'POST', url: prefix + '/v1/hosting/cost-charges/' + charge.id + '/pay-wallet', headers: finance, payload: {} })).statusCode).toBe(409)
      }
      const legacy = await app.inject({
        method: 'POST', url: `/api/admin/v1/hosting/cost-charges/${charge.id}/pay-wallet`,
        headers: { authorization: 'Bearer ' + adminToken }, payload: {}
      })
      expect(legacy.statusCode).toBe(409)

      const pay = (headers = token(owner), paymentPassword = '123456') => app.inject({
        method: 'POST', url: `/api/v1/hosting/cost-charges/${charge.id}/pay`, headers, payload: { method: 'balance', paymentPassword }
      })
      expect((await pay({ authorization: 'Bearer ' + customerToken })).statusCode).toBe(404)
      expect((await pay(token(owner), '654321')).statusCode).toBeGreaterThanOrEqual(400)
      expect((await Promise.all([pay(), pay()])).map(result => result.statusCode)).toEqual([200, 200])
      expect(await prisma.walletTransaction.count({ where: { relatedType: 'hosting_cost_charge', relatedId: charge.id, amount: 1234 } })).toBe(1)
      expect(await prisma.account.findUniqueOrThrow({ where: { id: owner.id }, select: { balance: true } })).toEqual({ balance: 3966 })

      expect((await listPending('/api/admin')).json().data.items).not.toContainEqual(expect.objectContaining({ id: charge.id }))
      const serviceList = await services(staff)
      expect(serviceList.statusCode).toBe(200)
      expect(serviceList.json().data.hasStore).toBe(true)
      const paidServices = serviceList.json().data.items
      expect(paidServices).toEqual([expect.objectContaining({ id: charge.id, serviceStatus: 'pending', paymentMethod: 'balance' })])
      expect((await services(wrongStoreStaff)).json().data.items).toEqual([])
      expect((await progress(wrongStoreStaff, paidServices[0].updatedAt)).statusCode).toBe(403)
      await prisma.staffStoreBinding.delete({ where: { accountId_storeId: { accountId: pcStoreStaff.id, storeId: vehicle.storeId } } })
      expect((await progress(pcStoreStaff, paidServices[0].updatedAt)).statusCode).toBe(403)
      expect((await prisma.hostingCostCharge.findUniqueOrThrow({ where: { id: charge.id } })).serviceStatus).toBe('pending')
      expect((await progress(staff, paidServices[0].updatedAt, 'completed')).statusCode).toBe(409)
      const arranged = await progress(staff, paidServices[0].updatedAt)
      expect(arranged.statusCode, arranged.body).toBe(200)
      expect(arranged.json().data).toMatchObject({ serviceStatus: 'arranged', serviceNote: '门店已核实配件' })
      expect((await progress(staff, paidServices[0].updatedAt)).statusCode).toBe(409)
      const completed = await progress(staff, arranged.json().data.updatedAt, 'completed')
      expect(completed.statusCode, completed.body).toBe(200)
      expect(completed.json().data.serviceStatus).toBe('completed')
      expect(await prisma.adminAuditLog.count({ where: { action: 'hosting.cost.service_progress', targetId: charge.id, actorId: staff.id } })).toBe(2)
    } finally {
      await prisma.notificationMessage.deleteMany({ where: { OR: [{ recipientAccountId: owner.id }, { type: 'hosting_cost_paid', metadata: { path: '$.chargeId', equals: chargeIds[0] ?? 'missing' } }] } })
      await prisma.adminAuditLog.deleteMany({ where: { targetId: { in: chargeIds } } })
      await prisma.walletTransaction.deleteMany({ where: { relatedType: 'hosting_cost_charge', relatedId: { in: chargeIds } } })
      await prisma.walletFundingMovement.deleteMany({ where: { accountId: owner.id } })
      await prisma.walletFundingLot.deleteMany({ where: { accountId: owner.id } })
    }
  })
})

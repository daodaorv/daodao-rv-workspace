import { salesFinance, salesStaff } from './fixtures/sales-staff.js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { createApp } from '../src/app.js'
import { randomUUID } from 'node:crypto'
import { releaseExpiredSalesReservations } from '../src/services/mall-reservation-worker.js'

let finance: Awaited<ReturnType<typeof salesFinance>>
let app: Awaited<ReturnType<typeof createApp>>
let token = ''
let buyerAccountId = ''
let orderId = ''
let commissionPlanId = ''
let saleVehicleId = ''

async function staffHeaders(staff: { id: string; phone: string }, roles: {id:number;code:string;type:string;name:string}[]) {
  const session = await app.prisma.session.create({ data: { accountId: staff.id, refreshTokenHash: randomUUID(), expiresAt: new Date(Date.now()+3600000) } })
  return { authorization: `Bearer ${app.jwt.sign({ sub: staff.id, phone: staff.phone, userType: 'staff', sessionId: session.id, roles })}` }
}

beforeAll(async () => {
  process.env.COMMISSION_MANAGEMENT_ENABLED = 'true'
  app = await createApp()
  finance = await salesFinance(app)
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
  token = login.json().data.token
  buyerAccountId = (await app.prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })).id
  const { dimensions: _dims, richContent: _richContent, cooperationTerms: _cooperationTerms, ...template } = await app.prisma.vehicle.findFirstOrThrow()
  saleVehicleId = `sales-fixture-${randomUUID()}`
  await app.prisma.vehicle.create({ data: { ...template, id: saleVehicleId,
    brandModelProfileId: null, licensePlate: null,
    telematicsDeviceId: null, businessForms: ['used_vehicle_sale'], images: [], features: [], parameters: {}, dimensions: {}, tags: [] } })
  await app.prisma.vehicleCostRecord.create({ data: { vehicleId: saleVehicleId, costType: 'used_vehicle_sale', amountCents: 9000000, effectiveFrom: new Date('2020-01-01T00:00:00Z'), source: '测试成本凭据', remark: '验证销售成本快照' } })
})
afterAll(async () => {
  try {
    if (orderId) {
      await app.prisma.fileAsset.deleteMany({ where: { kind: 'mall-transfer-' + orderId } })
      const settlements = await app.prisma.supplierSettlement.findMany({ where: { sourceId: { startsWith: orderId } }, select: { id: true } })
      await app.prisma.supplierSettlementCredit.deleteMany({ where: { settlementId: { in: settlements.map(item => item.id) } } })
      await app.prisma.commissionAdjustment.deleteMany({ where: { orderId } })
      await app.prisma.commissionAllocation.deleteMany({ where: { orderId } })
      await app.prisma.supplierSettlement.deleteMany({ where: { sourceId: { startsWith: orderId } } })
      await app.prisma.salesTransactionFinancialEvent.deleteMany({ where: { orderId } })
      await app.prisma.salesTransactionOrder.delete({ where: { id: orderId } })
    }
    if (commissionPlanId) {
      await app.prisma.$transaction([
        app.prisma.commissionPlanScope.deleteMany({ where: { planId: commissionPlanId } }),
        app.prisma.commissionPlan.delete({ where: { id: commissionPlanId } })
      ])
    }
    if (saleVehicleId) await app.prisma.vehicle.deleteMany({ where: { id: saleVehicleId } })
  } finally {
    await finance?.remove(); await app?.close()
  }
})

describe('sales transaction orders', () => {
  it('移动财务独立登记模拟收款，销售独立交付，各生成一笔对应流水', async () => {
    const order = await app.prisma.salesTransactionOrder.create({ data: {
      orderNo: 'MOBILE-' + randomUUID(), businessType: 'new_vehicle_sale', buyerAccountId, status: 'pending_payment',
      resourceSnapshot: {}, feeSnapshot: [], totalAmountCents: 10000, createdById: 'test'
    } })
    const base = '/api/ops/v1/sales-orders/' + order.id
    const where = { orderId: order.id }
    try {
      const payment = await app.inject({ method: 'POST', url: base + '/payment', headers: { authorization: finance.payment },
        payload: { reference: 'MOBILE-PAY-01', amountCents: 10000, evidence: { source: 'isolated_test' } } })
      expect(payment.statusCode, payment.body).toBe(200)
      expect(payment.json().data).toMatchObject({ id: order.id, status: 'paid', paidAmountCents: 10000 })
      expect(await app.prisma.salesTransactionFinancialEvent.findMany({ where })).toMatchObject([
        { eventType: 'payment', reference: 'MOBILE-PAY-01', amountCents: 10000 }
      ])
      const delivery = await app.inject({ method: 'POST', url: base + '/delivery', headers: { authorization: 'Bearer ' + token }, payload: { reference: 'MOBILE-HANDOFF-01' } })
      expect(delivery.statusCode, delivery.body).toBe(200)
      expect(delivery.json().data).toMatchObject({ id: order.id, status: 'delivered' })
      expect(await app.prisma.salesTransactionFinancialEvent.findMany({ where: { ...where, eventType: 'delivery' } })).toMatchObject([
        { reference: 'MOBILE-HANDOFF-01', amountCents: 0 }
      ])
    } finally {
      await app.prisma.adminAuditLog.deleteMany({ where: { targetId: order.id } })
      await app.prisma.salesTransactionFinancialEvent.deleteMany({ where })
      await app.prisma.salesTransactionOrder.delete({ where: { id: order.id } })
    }
  })

  it('uploads and registers mobile transfer proof, then completes delivery with one cross-client write', async () => {
    const roles = [{ id: 2, code: 'pc_admin', type: 'admin', name: '平台管理员' }]
    const staff = await app.prisma.account.create({ data: { phone: `sales-transfer-${randomUUID()}`, passwordHash: 'unused', nickname: '微信销售交付员工', roles, userType: 'staff', staffScope: 'headquarters' } })
    const order = await app.prisma.salesTransactionOrder.create({ data: { orderNo: `TRANSFER-MOBILE-${randomUUID()}`, businessType: 'used_vehicle_sale', buyerAccountId, status: 'paid', resourceSnapshot: {}, feeSnapshot: [], totalAmountCents: 10000, paidAmountCents: 10000, createdById: 'test' } })
    const headers = await staffHeaders(staff, roles)
    const base = `/api/ops/v1/sales-orders/${order.id}`
    const pcBase = `/api/admin/v1/sales-orders/${order.id}`
    const pc = { authorization: `Bearer ${token}` }
    try {
      const delivery = (mobile: boolean) => app.inject({ method: 'POST', url: `${mobile ? base : pcBase}/delivery`, headers: mobile ? headers : pc, payload: { reference: 'HANDOFF-123' } })
      expect((await delivery(true)).statusCode).toBe(409)
      const boundary = 'sale-proof-boundary'
      const data = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="transfer.pdf"\r\nContent-Type: application/pdf\r\n\r\n%PDF-1.4\nproof\n%%EOF\r\n--${boundary}--\r\n`)
      const upload = await app.inject({ method: 'POST', url: `${base}/transfer-evidence/upload`, headers: { ...headers, 'content-type': `multipart/form-data; boundary=${boundary}` }, payload: data })
      expect(upload.statusCode, upload.body).toBe(200)
      const assetId = upload.json().data.assetId
      expect(await app.prisma.adminAuditLog.count({ where: { actorId: staff.id, action: 'sales_order.transfer_evidence.upload', targetId: order.id } })).toBe(1)
      const registered = await app.inject({ method: 'POST', url: `${base}/transfer-evidence`, headers, payload: { reference: 'TRANSFER-123', assetIds: [assetId], transferredAt: new Date().toISOString(), remark: '过户凭证已核对' } })
      expect(registered.statusCode, registered.body).toBe(200)
      const delivered = await Promise.all([delivery(true), delivery(false)])
      expect(delivered.map(result => result.statusCode).sort(), delivered.map(result => result.body).join('\n')).toEqual([200, 409])
      const complete = await app.inject({ method: 'POST', url: `${base}/complete`, headers: { authorization: finance.complete }, payload: { reference: 'COMPLETE-123' } })
      expect(complete.statusCode, complete.body).toBe(200)
      expect(complete.json().data).toMatchObject({ id: order.id, status: 'completed' })
      expect(complete.json().data).not.toHaveProperty('buyerAccountId')
      expect(await app.prisma.salesTransactionFinancialEvent.count({ where: { orderId: order.id } })).toBe(3)
    } finally {
      await app.prisma.adminAuditLog.deleteMany({ where: { targetId: order.id } })
      await app.prisma.salesTransactionFinancialEvent.deleteMany({ where: { orderId: order.id } })
      await app.prisma.fileAsset.deleteMany({ where: { kind: `mall-transfer-${order.id}` } })
      await app.prisma.salesTransactionOrder.delete({ where: { id: order.id } })
      await app.prisma.session.deleteMany({ where: { accountId: staff.id } })
      await app.prisma.account.delete({ where: { id: staff.id } })
    }
  })

  it('registers one receipt across PC and mobile, and serializes distinct refund references against the remaining amount', async () => {
    const roles = [{ id: 6, code: 'finance_admin', type: 'admin', name: '总部财务' }]
    const staff = await app.prisma.account.create({ data: { phone: `sales-receipts-${randomUUID()}`, passwordHash: 'unused', nickname: '微信销售收退款员工', roles, userType: 'staff', staffScope: 'headquarters' } })
    const order = await app.prisma.salesTransactionOrder.create({ data: { orderNo: `RECEIPTS-${randomUUID()}`, businessType: 'used_vehicle_sale', buyerAccountId, status: 'pending_payment', resourceSnapshot: {}, feeSnapshot: [], totalAmountCents: 10000, createdById: 'test' } })
    const headers = await staffHeaders(staff, roles)
    const base = `/api/ops/v1/sales-orders/${order.id}`
    const record = (kind: 'payment' | 'refund', mobile: boolean, reference: string, amountCents: number) => app.inject({ method: 'POST', url: mobile ? `${base}/${kind}` : `/api/admin/v1/sales-orders/${order.id}/${kind}`, headers: kind === 'refund' ? headers : { authorization: finance.payment }, payload: { reference, amountCents, evidence: { source: 'isolated_test' } } })
    try {
      const payments = await Promise.all([record('payment', true, 'BANK-PAY-01', 10000), record('payment', false, 'BANK-PAY-01', 10000)])
      expect(payments.map(response => response.statusCode).sort(), payments.map(response => response.body).join('\n')).toEqual([200, 409])
      expect((await record('payment', true, 'BANK-PAY-01', 10000)).statusCode).toBe(409)
      const refunds = await Promise.all([record('refund', true, 'BANK-REFUND-01', 6000), record('refund', false, 'BANK-REFUND-02', 6000)])
      expect(refunds.map(response => response.statusCode).sort(), refunds.map(response => response.body).join('\n')).toEqual([200, 400])
      const finalRefund = await record('refund', true, 'BANK-REFUND-FINAL', 4000)
      expect(finalRefund.statusCode, finalRefund.body).toBe(200)
      expect(finalRefund.json().data).toMatchObject({ paidAmountCents: 10000, refundedAmountCents: 10000, status: 'refunded' })
      expect(finalRefund.json().data).not.toHaveProperty('buyerAccountId')
      expect((await record('refund', false, 'BANK-REFUND-FINAL', 4000)).statusCode).toBe(409)
      const history = await app.inject({ url: `${base}/financial-events`, headers })
      expect(history.statusCode, history.body).toBe(200)
      const events = history.json().data.items
      expect(events).toHaveLength(3)
      expect(events.find((item: { reference: string }) => item.reference === 'BANK-REFUND-FINAL')).toMatchObject({ eventType: 'refund', amountCents: 4000 })
      expect(events[0]).not.toHaveProperty('evidence')
      expect(await app.prisma.adminAuditLog.count({ where: { targetId: order.id, action: { in: ['sales_order.payment.record', 'sales_order.refund.record'] } } })).toBe(3)
      await app.prisma.account.update({ where: { id: staff.id }, data: { status: 'inactive' } })
      expect((await app.inject({ url: `${base}/financial-events`, headers })).statusCode).toBe(401)
      expect((await record('refund', true, 'BANK-REFUND-DENIED', 1)).statusCode).toBe(401)
      expect(await app.prisma.salesTransactionFinancialEvent.count({ where: { orderId: order.id } })).toBe(3)
    } finally {
      await app.prisma.adminAuditLog.deleteMany({ where: { targetId: order.id } })
      await app.prisma.salesTransactionFinancialEvent.deleteMany({ where: { orderId: order.id } })
      await app.prisma.salesTransactionOrder.delete({ where: { id: order.id } })
      await app.prisma.session.deleteMany({ where: { accountId: staff.id } })
      await app.prisma.account.delete({ where: { id: staff.id } })
    }
  })

  it('creates a mobile preorder for a verified buyer and only links a matching real vehicle', async () => {
    const roles = [{ id: 2, code: 'pc_admin', type: 'admin', name: '平台管理员' }]
    const staff = await app.prisma.account.create({ data: { phone: `sales-setup-${randomUUID()}`, passwordHash: 'unused', nickname: '微信商城建单员工', roles, userType: 'staff', staffScope: 'headquarters' } })
    const profile = await app.prisma.brandModelProfile.create({ data: { brand: '测试品牌', model: `预售核对-${randomUUID()}`, vehicleType: 'motorhome', images: [], features: [] } })
    const base = '/api/ops/v1/sales-orders'
    const headers = await staffHeaders(staff, roles)
    const createdIds: string[] = []
    try {
      const buyer = await app.inject({ method: 'POST', url: `${base}/buyer`, headers, payload: { phone: '13800000000' } })
      expect(buyer.statusCode, buyer.body).toBe(200)
      expect(buyer.json().data).toEqual({ id: buyerAccountId, nickname: expect.any(String), maskedPhone: '138****0000' })
      const buyerAudit = await app.prisma.adminAuditLog.findFirstOrThrow({ where: { actorId: staff.id, action: 'sales_order.buyer.lookup', targetId: buyerAccountId } })
      expect(JSON.stringify(buyerAudit)).not.toContain('13800000000')
      expect((await app.inject({ method: 'POST', url: `${base}/buyer`, headers, payload: { phone: '138000' } })).statusCode).toBe(400)
      const profiles = await app.inject({ url: `${base}/options?kind=profile&keyword=${encodeURIComponent(profile.model)}`, headers })
      expect(profiles.statusCode, profiles.body).toBe(200)
      expect(profiles.json().data.items).toEqual([expect.objectContaining({ id: profile.id })])
      const payload = { kind: 'profile', selectedId: profile.id, buyerAccountId, amountCents: 20000 }
      expect((await app.inject({ method: 'POST', url: base, headers, payload: { ...payload, buyerAccountId: staff.id } })).statusCode).toBe(400)
      const created = await app.inject({ method: 'POST', url: base, headers, payload })
      expect(created.statusCode, created.body).toBe(200)
      const order = created.json().data
      createdIds.push(order.id)
      expect(order).toMatchObject({ saleMode: 'preorder', vehicleId: null, totalAmountCents: 20000 })
      expect(order).not.toHaveProperty('buyerAccountId')
      const link = () => app.inject({ method: 'POST', url: `${base}/${order.id}/vehicle`, headers, payload: { vehicleId: saleVehicleId, reason: '核对实车及车型' } })
      expect((await link()).statusCode).toBe(400)
      await app.prisma.vehicle.update({ where: { id: saleVehicleId }, data: { brandModelProfileId: profile.id, businessForms: ['new_vehicle_sale'] } })
      const candidates = await app.inject({ url: `${base}/options?kind=vehicle&orderId=${order.id}`, headers })
      expect(candidates.statusCode, candidates.body).toBe(200)
      expect(candidates.json().data.items).toEqual([expect.objectContaining({ id: saleVehicleId })])
      const linked = await Promise.all([link(), link()])
      for (const response of linked) {
        expect(response.statusCode, response.body).toBe(200)
        expect(response.json().data).toMatchObject({ vehicleId: saleVehicleId })
        expect(response.json().data).not.toHaveProperty('resourceSnapshot')
      }
      const audit = await app.prisma.adminAuditLog.findMany({ where: { targetId: order.id }, select: { action: true } })
      expect(audit.map(item => item.action).sort()).toEqual(['sales_order.create', 'sales_order.preorder.vehicle.link'])
    } finally {
      await app.prisma.adminAuditLog.deleteMany({ where: { targetId: { in: createdIds } } })
      await app.prisma.salesTransactionOrder.deleteMany({ where: { id: { in: createdIds } } })
      await app.prisma.vehicle.update({ where: { id: saleVehicleId }, data: { brandModelProfileId: null, businessForms: ['used_vehicle_sale'] } })
      await app.prisma.brandModelProfile.delete({ where: { id: profile.id } })
      await app.prisma.session.deleteMany({ where: { accountId: staff.id } })
      await app.prisma.account.delete({ where: { id: staff.id } })
    }
  })

  it('accepts a published listing quote once and rejects stale mobile checkout data', async () => {
    const roles = [{ id: 2, code: 'pc_admin', type: 'admin', name: '平台管理员' }]
    const staff = await app.prisma.account.create({ data: { phone: `sales-listing-${randomUUID()}`, passwordHash: 'unused', nickname: '微信商城签单员工', roles, userType: 'staff', staffScope: 'headquarters' } })
    const listing = await app.prisma.salesListing.create({ data: { listingType: 'used', title: `已发布现车-${randomUUID()}`, status: 'published', vehicleId: saleVehicleId, media: [], publicSnapshot: {}, createdById: staff.id } })
    const quote = await app.prisma.salesListingQuote.create({ data: { listingId: listing.id, version: 1, amountCents: 18000, status: 'published', snapshot: {}, createdById: staff.id } })
    await app.prisma.salesListing.update({ where: { id: listing.id }, data: { currentQuoteId: quote.id } })
    const base = '/api/ops/v1/sales-orders'
    const headers = await staffHeaders(staff, roles)
    const create = (overrides = {}) => app.inject({ method: 'POST', url: base, headers, payload: { kind: 'listing', selectedId: listing.id, quoteId: quote.id, buyerAccountId, amountCents: 18000, ...overrides } })
    try {
      const candidates = await app.inject({ url: `${base}/options?kind=listing&keyword=${encodeURIComponent(listing.title)}`, headers })
      expect(candidates.json().data.items).toEqual([expect.objectContaining({ id: listing.id, quoteId: quote.id, amountCents: 18000 })])
      expect((await create({ amountCents: 17500 })).statusCode).toBe(400)
      expect((await create({ quoteId: 'stale-quote' })).statusCode).toBe(409)
      const results = await Promise.all([create(), create()])
      expect(results.map(result => result.statusCode).sort()).toEqual([200, 409])
      expect(await app.prisma.salesTransactionOrder.count({ where: { listingId: listing.id } })).toBe(1)
      expect(await app.prisma.salesListing.findUnique({ where: { id: listing.id } })).toMatchObject({ status: 'reserved' })
    } finally {
      const orders = await app.prisma.salesTransactionOrder.findMany({ where: { listingId: listing.id }, select: { id: true } })
      await app.prisma.adminAuditLog.deleteMany({ where: { targetId: { in: orders.map(order => order.id) } } })
      await app.prisma.salesTransactionOrder.deleteMany({ where: { listingId: listing.id } })
      await app.prisma.salesListing.update({ where: { id: listing.id }, data: { currentQuoteId: null } })
      await app.prisma.salesListingQuote.delete({ where: { id: quote.id } })
      await app.prisma.salesListing.delete({ where: { id: listing.id } })
      await app.prisma.session.deleteMany({ where: { accountId: staff.id } })
      await app.prisma.account.delete({ where: { id: staff.id } })
    }
  })

  it('lets mobile platform staff reserve and advance a sale once with a live permission check', async () => {
    const roles = [{ id: 2, code: 'pc_admin', type: 'admin', name: '平台管理员' }]
    const staff = await app.prisma.account.create({ data: { phone: `sales-staff-${randomUUID()}`, passwordHash: 'unused', nickname: '微信商城交易员工', roles, userType: 'staff', staffScope: 'headquarters' } })
    const order = await app.prisma.salesTransactionOrder.create({ data: {
      orderNo: `MOBILE-${randomUUID()}`, businessType: 'used_vehicle_sale', buyerAccountId, vehicleId: saleVehicleId,
      resourceSnapshot: {}, feeSnapshot: [], totalAmountCents: 1000, createdById: 'test'
    } })
    const base = '/api/ops/v1/sales-orders'
    const headers = await staffHeaders(staff, roles)
    const pc = { authorization: `Bearer ${token}` }
    const detail = `${base}/${order.id}`
    try {
      const listed = await app.inject({ url: `${base}?keyword=${order.orderNo}`, headers })
      expect(listed.statusCode, listed.body).toBe(200)
      expect(listed.json().data.items).toEqual([expect.objectContaining({ id: order.id, status: 'draft' })])
      const read = await app.inject({ url: detail, headers })
      expect(read.statusCode, read.body).toBe(200)
      expect(read.json().data).toMatchObject({ id: order.id, totalAmountCents: 1000 })
      expect(read.json().data).not.toHaveProperty('buyerAccountId')
      expect(read.json().data).not.toHaveProperty('resourceSnapshot')
      const reserve = (mobile: boolean) => app.inject({ method: 'POST', url: `/api/${mobile ? 'ops' : 'admin'}/v1/sales-orders/${order.id}/reserve`, headers: mobile ? headers : pc, payload: {} })
      const reservations = await Promise.all([reserve(true), reserve(false)])
      for (const response of reservations) expect(response.statusCode, response.body).toBe(200)
      expect(reservations[0].json().data.id).toBe(reservations[1].json().data.id)
      expect(await app.prisma.vehicleSalesReservation.count({ where: { orderId: order.id } })).toBe(1)
      const status = (value: string, expectedUpdatedAt?: string) => app.inject({ method: 'POST', url: `${detail}/status`, headers, payload: { status: value, message: '测试状态办理', expectedUpdatedAt } })
      expect((await status('pending_payment')).statusCode).toBe(400)
      const version = read.json().data.updatedAt
      expect((await status('paid', version)).statusCode).toBe(409)
      const entered = await status('pending_payment', version)
      expect(entered.statusCode, entered.body).toBe(200)
      expect((await status('cancelled', version)).statusCode).toBe(409)
      expect((await status('cancelled', entered.json().data.updatedAt)).statusCode).toBe(200)
      expect(await app.prisma.vehicleSalesReservation.count({ where: { orderId: order.id, status: 'active' } })).toBe(0)
      await app.prisma.account.update({ where: { id: staff.id }, data: { roles: [{ id: 3, code: 'store_operator', type: 'admin', name: '门店员工' }], adminStoreId: 'store_hz_001' } })
      expect((await app.inject({ url: detail, headers })).statusCode).toBe(403)
      expect((await reserve(true)).statusCode).toBe(403)
    } finally {
      await app.prisma.adminAuditLog.deleteMany({ where: { targetId: order.id } })
      await app.prisma.vehicleSalesReservation.deleteMany({ where: { orderId: order.id } })
      await app.prisma.salesTransactionOrder.delete({ where: { id: order.id } })
      await app.prisma.session.deleteMany({ where: { accountId: staff.id } })
      await app.prisma.account.delete({ where: { id: staff.id } })
    }
  })

  it.each([
    ['/payment', { amountCents: 1 }],
    ['/refund', { amountCents: 1 }],
    ['/delivery', {}],
    ['/complete', {}]
  ])('rejects VIN in %s evidence before writing a financial event', async (suffix, fields) => {
    const response = await app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/nonexistent-vin-check${suffix}`,
      headers: { authorization: suffix === '/delivery' ? `Bearer ${token}` : finance.payment },
      payload: { reference: `VIN-CHECK-${randomUUID()}`, ...fields, evidence: { scan: [{ source: 'vehicle_vin', code: 'LFV3A24G9P3000001' }] } }
    })
    expect(response.statusCode, response.body).toBe(400)
  })

  it.each([
    { resourceSnapshot: { vehicleVin: 'LFV3A24G9P3000001' } },
    { resourceSnapshot: { scan: { source: 'vehicle_vin', code: 'LFV3A24G9P3000001' } } },
    { attributionSnapshot: { requested: [{ vehicle_vin: 'LFV3A24G9P3000001' }] } },
    { supplierSettlementSnapshot: { audit: { vin: 'LFV3A24G9P3000001' } } }
  ])('rejects VIN hidden in sales order JSON: %j', async (snapshot) => {
    const response = await app.inject({ method: 'POST', url: '/api/admin/v1/sales-orders', headers: { authorization: `Bearer ${token}` }, payload: {
      businessType: 'used_vehicle_sale', buyerAccountId, resourceId: saleVehicleId, totalAmountCents: 100,
      resourceSnapshot: {}, feeSnapshot: [{ id: 'sale-price', feeType: 'sale_price', name: '成交价', amountCents: 100, excludeFromCommission: false }],
      ...snapshot
    } })
    expect(response.statusCode, response.body).toBe(400)
  })

  it('invalidates approved consignment settlement on refund and blocks refunds after owner payment', async () => {
    const mandate = await app.prisma.consignmentMandate.create({ data: { ownerAccountId: buyerAccountId, status: 'settlement_pending', evaluation: {}, authorization: {}, settlement: {} } })
    const order = await app.prisma.salesTransactionOrder.create({ data: { orderNo: `SETTLEMENT-REFUND-${randomUUID()}`, businessType: 'consignment_sale', buyerAccountId, consignmentMandateId: mandate.id, resourceSnapshot: {}, feeSnapshot: [], totalAmountCents: 10000, paidAmountCents: 10000, status: 'completed', createdById: 'test' } })
    const snapshot = { version: 1, status: 'approved', orderId: order.id, grossCents: 10000, ownerCents: 9000 }
    await app.prisma.consignmentSettlementRevision.create({ data: { mandateId: mandate.id, version: 1, status: 'approved', snapshot, createdById: 'test' } })
    await app.prisma.consignmentMandate.update({ where: { id: mandate.id }, data: { settlement: snapshot } })
    try {
      const refund = () => app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${order.id}/refund`, headers: { authorization: finance.refund }, payload: { reference: `REFUND-${randomUUID()}`, amountCents: 1000 } })
      expect((await refund()).statusCode).toBe(200)
      const invalidated = await app.prisma.consignmentMandate.findUniqueOrThrow({ where: { id: mandate.id } })
      expect(invalidated.status).toBe('sold')
      expect(invalidated.settlement).toMatchObject({ status: 'invalidated', version: 1 })
      expect((await app.prisma.consignmentSettlementRevision.findUniqueOrThrow({ where: { mandateId_version: { mandateId: mandate.id, version: 1 } } })).status).toBe('invalidated')
      await app.prisma.consignmentMandate.update({ where: { id: mandate.id }, data: { status: 'settled', settlement: { ...snapshot, status: 'paid_recorded' } } })
      expect((await refund()).statusCode).toBe(409)
      expect((await app.prisma.salesTransactionOrder.findUniqueOrThrow({ where: { id: order.id } })).refundedAmountCents).toBe(1000)
    } finally {
      await app.prisma.salesTransactionFinancialEvent.deleteMany({ where: { orderId: order.id } })
      await app.prisma.salesTransactionOrder.delete({ where: { id: order.id } })
      await app.prisma.consignmentMandate.delete({ where: { id: mandate.id } })
    }
  })
  it('records controlled transfer evidence for used and consignment sales', async () => {
    const order = await app.prisma.salesTransactionOrder.create({ data: { orderNo: `TRANSFER-${randomUUID()}`, businessType: 'used_vehicle_sale', buyerAccountId, vehicleId: saleVehicleId, resourceId: saleVehicleId, resourceSnapshot: {}, feeSnapshot: [], totalAmountCents: 100, paidAmountCents: 100, status: 'paid', createdById: 'test' } })
    const asset = await app.prisma.fileAsset.create({ data: { kind: `mall-transfer-${order.id}`, url: '', path: 'private/transfer.pdf', filename: 'transfer.pdf', mimeType: 'application/pdf', size: 12, uploadedBy: (await app.prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })).id } })
    try {
      const payload = { reference: `TRANSFER-${randomUUID()}`, assetIds: [asset.id], transferredAt: new Date().toISOString(), remark: '已核对过户资料' }
      await app.prisma.fileAssetReference.create({ data: { assetId: asset.id, ownerType: 'mall_delivery_task', ownerId: order.id, field: 'evidence', purpose: 'attachment', visibility: 'private' } })
      expect((await app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${order.id}/transfer-evidence`, headers: { authorization: `Bearer ${token}` }, payload })).statusCode).toBe(403)
      await app.prisma.fileAssetReference.create({ data: { assetId: asset.id, ownerType: 'sales_transaction_order', ownerId: order.id, field: 'transferEvidence', purpose: 'transfer-proof', visibility: 'private' } })
      const response = await app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${order.id}/transfer-evidence`, headers: { authorization: `Bearer ${token}` }, payload: { reference: `TRANSFER-${randomUUID()}`, assetIds: [asset.id], transferredAt: new Date().toISOString(), remark: '已核对过户资料' } })
      expect(response.statusCode, response.body).toBe(200)
      const external = await app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${order.id}/transfer-evidence`, headers: { authorization: `Bearer ${token}` }, payload: { reference: `TRANSFER-EXT-${randomUUID()}`, assetIds: ['missing'], transferredAt: new Date().toISOString(), remark: '外部凭证' } })
      expect(external.statusCode).toBe(403)
    } finally { await app.prisma.salesTransactionFinancialEvent.deleteMany({ where: { orderId: order.id } }); await app.prisma.fileAsset.delete({ where: { id: asset.id } }); await app.prisma.salesTransactionOrder.delete({ where: { id: order.id } }) }
  })
  it('rejects a consignment sale that has no authorized mandate or listing', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/admin/v1/sales-orders', headers: { authorization: `Bearer ${token}` }, payload: { businessType: 'consignment_sale', buyerAccountId, resourceId: saleVehicleId, totalAmountCents: 100, feeSnapshot: [{ id: 'sale', feeType: 'sale_price', name: '成交价', amountCents: 100 }] } })
    expect(response.statusCode).toBe(400)
    expect(response.json().message).toContain('授权委托')
  })
  it('links an existing identified vehicle to preorder while preserving its original snapshot', async () => {
    const profile = await app.prisma.brandModelProfile.create({ data: { brand: '测试品牌', model: `测试预售-${randomUUID()}`, vehicleType: 'motorhome', images: [], features: [] } })
    const vehicle = await app.prisma.vehicle.findUniqueOrThrow({ where: { id: saleVehicleId } })
    const preorder = await app.prisma.salesTransactionOrder.create({ data: { orderNo: `PRE-${randomUUID()}`, businessType: 'new_vehicle_sale', buyerAccountId, saleMode: 'preorder', brandModelProfileId: profile.id, resourceSnapshot: { configuration: '原预售配置' }, feeSnapshot: [], totalAmountCents: 100, createdById: 'test' } })
    try {
      const link = () => app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${preorder.id}/vehicle`, headers: { authorization: `Bearer ${token}` }, payload: { vehicleId: saleVehicleId, reason: '已核对交付车辆' } })
      expect((await link()).statusCode).toBe(400)
      await app.prisma.vehicle.update({ where: { id: saleVehicleId }, data: { brandModelProfileId: profile.id, businessForms: ['new_vehicle_sale'] } })
      const response = await link()
      expect(response.statusCode, response.body).toBe(200)
      expect(response.json().data.vehicleId).toBe(saleVehicleId)
      expect(response.json().data.resourceSnapshot.preorderSnapshot).toEqual({ configuration: '原预售配置' })
      expect((await link()).json().data.resourceSnapshot).toEqual(response.json().data.resourceSnapshot)
    } finally {
      await app.prisma.salesTransactionOrder.delete({ where: { id: preorder.id } })
      await app.prisma.vehicle.update({ where: { id: saleVehicleId }, data: { brandModelProfileId: vehicle.brandModelProfileId, businessForms: Array.isArray(vehicle.businessForms) ? vehicle.businessForms : [] } })
      await app.prisma.brandModelProfile.delete({ where: { id: profile.id } })
    }
  })
  it('allows only one concurrent explicit reservation for a real vehicle', async () => {
    const orders = await Promise.all([0, 1].map(index => app.prisma.salesTransactionOrder.create({ data: { orderNo: `LOCK-${randomUUID()}-${index}`, businessType: 'used_vehicle_sale', buyerAccountId, vehicleId: saleVehicleId, resourceId: saleVehicleId, resourceSnapshot: {}, feeSnapshot: [], totalAmountCents: 100, createdById: 'test' } })))
    try {
      const reserve = (id: string) => app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${id}/reserve`, headers: { authorization: `Bearer ${token}` }, payload: {} })
      const results = await Promise.all(orders.map(order => reserve(order.id)))
      expect(results.map(result => result.statusCode).sort()).toEqual([200, 409])
      const winner = results.find(result => result.statusCode === 200)!.json().data
      const repeated = await reserve(winner.orderId)
      expect(repeated.statusCode).toBe(200)
      expect(repeated.json().data.id).toBe(winner.id)
      expect(await app.prisma.vehicleSalesReservation.count({ where: { vehicleId: saleVehicleId, status: 'active' } })).toBe(1)
      const cancelled = await app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${winner.orderId}/status`, headers: { authorization: `Bearer ${token}` }, payload: { status: 'cancelled', message: '客户取消未收款订单' } })
      expect(cancelled.statusCode).toBe(200)
      const history = await app.prisma.vehicleSalesReservation.findUniqueOrThrow({ where: { id: winner.id } })
      expect(history.status).toBe('released')
      expect(history.releasedAt).not.toBeNull()
      const other = orders.find(order => order.id !== winner.orderId)!
      expect((await reserve(other.id)).statusCode).toBe(200)
      const otherReservation = await app.prisma.vehicleSalesReservation.findFirstOrThrow({ where: { orderId: other.id, status: 'active' } })
      await app.prisma.vehicleSalesReservation.update({ where: { id: otherReservation.id }, data: { expiresAt: new Date(0) } })
      await app.prisma.salesTransactionOrder.update({ where: { id: other.id }, data: { paidAmountCents: 1 } })
      expect((await releaseExpiredSalesReservations(app.prisma)).requiresReview).toBeGreaterThan(0)
      expect((await app.prisma.vehicleSalesReservation.findUniqueOrThrow({ where: { id: otherReservation.id } })).status).toBe('active')
      await app.prisma.salesTransactionOrder.update({ where: { id: other.id }, data: { paidAmountCents: 0 } })
      expect((await releaseExpiredSalesReservations(app.prisma)).released).toBeGreaterThan(0)
      expect((await app.prisma.vehicleSalesReservation.findUniqueOrThrow({ where: { id: otherReservation.id } })).status).toBe('released')
      const finalLock = await reserve(other.id)
      expect(finalLock.statusCode).toBe(200)
      await app.prisma.salesTransactionOrder.update({ where: { id: other.id }, data: { status: 'paid', paidAmountCents: 100 } })
      await app.prisma.salesTransactionFinancialEvent.create({ data: { orderId: other.id, eventType: 'transfer_evidence', reference: `LOCK-TRANSFER-${randomUUID()}`, amountCents: 0, evidence: { assetIds: ['fixture-transfer'], remark: '测试过户凭证' }, createdById: 'test' } })
      const delivered = await app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${other.id}/delivery`, headers: { authorization: `Bearer ${token}` }, payload: { reference: `LOCK-DELIVERY-${randomUUID()}`, evidence: { signedBy: '测试买方' } } })
      expect(delivered.statusCode, delivered.body).toBe(200)
      expect((await app.prisma.vehicleSalesReservation.findUniqueOrThrow({ where: { id: finalLock.json().data.id } })).status).toBe('sold')
    } finally {
      await app.prisma.salesTransactionFinancialEvent.deleteMany({ where: { orderId: { in: orders.map(order => order.id) } } })
      await app.prisma.vehicleSalesReservation.deleteMany({ where: { orderId: { in: orders.map(order => order.id) } } })
      await app.prisma.salesTransactionOrder.deleteMany({ where: { id: { in: orders.map(order => order.id) } } })
    }
  })
  it('requires authentication', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/admin/v1/sales-orders' })).statusCode).toBe(401)
  })
  it('creates an independent sales order with frozen fee snapshots', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/admin/v1/sales-orders', headers: { authorization: `Bearer ${token}` }, payload: {
      businessType: 'used_vehicle_sale', buyerAccountId, resourceId: saleVehicleId, totalAmountCents: 15000000,
      resourceSnapshot: { title: '测试二手房车', vehicleId: 'vehicle-used-test' },
      feeSnapshot: [{ id: 'sale-price', feeType: 'sale_price', name: '成交价', amountCents: 15000000, excludeFromCommission: false }],
      attributionSnapshot: { note: '测试归因由服务端生成' }, supplierSettlementSnapshot: [{ supplierId: 'supplier-test', feeType: 'vehicle_cost', quotedCents: 12000000, ruleVersion: 1 }]
    } })
    expect(response.statusCode, response.body).toBe(200)
    orderId = response.json().data.id
    expect(response.json().data).toMatchObject({ businessType: 'used_vehicle_sale', buyerAccountId, status: 'draft', totalAmountCents: 15000000 })
    expect(response.json().data.feeSnapshot[0]).toMatchObject({ feeType: 'sale_price', excludeFromCommission: false })
    expect(response.json().data.resourceSnapshot.vehicleId).toBe(saleVehicleId)
    expect(response.json().data.resourceSnapshot.modelCatalogId).toBeUndefined()
    expect(response.json().data.resourceSnapshot.costSnapshot).toMatchObject({ status: 'recorded', costType: 'used_vehicle_sale', record: { amountCents: 9000000 } })
    const detail = await app.inject({ method: 'GET', url: `/api/admin/v1/sales-orders/${orderId}`, headers: { authorization: `Bearer ${token}` } })
    expect(detail.statusCode).toBe(200)
    expect(detail.json().data.supplierSettlementSnapshot).toEqual([{ supplierId: 'supplier-test', feeType: 'vehicle_cost', quotedCents: 12000000, ruleVersion: 1 }])
    const pending = await app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${orderId}/status`, headers: { authorization: `Bearer ${token}` }, payload: { status: 'pending_payment', message: '订单资料审核通过，进入待支付' } })
    expect(pending.statusCode, pending.body).toBe(200)
    expect(pending.json().data.status).toBe('pending_payment')
    const paymentReference = `SALE-PAY-${Date.now()}`
    const payment = await app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${orderId}/payment`, headers: { authorization: finance.payment }, payload: { reference: paymentReference, amountCents: 5000000, evidence: { channel: 'manual_test' } } })
    expect(payment.statusCode, payment.body).toBe(200)
    expect(payment.json().data).toMatchObject({ status: 'pending_payment', paidAmountCents: 5000000 })
    const duplicatePayment = await app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${orderId}/payment`, headers: { authorization: finance.payment }, payload: { reference: paymentReference, amountCents: 1 } })
    expect(duplicatePayment.statusCode).toBe(409)
    const finalPaymentReference = `SALE-PAY-FINAL-${Date.now()}`
    const finalPayment = await app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${orderId}/payment`, headers: { authorization: finance.payment }, payload: { reference: finalPaymentReference, amountCents: 10000000, evidence: { channel: 'manual_test' } } })
    expect(finalPayment.statusCode, finalPayment.body).toBe(200)
    expect(finalPayment.json().data).toMatchObject({ status: 'paid', paidAmountCents: 15000000 })
    const proofUrl = `/api/admin/v1/sales-orders/${orderId}/transfer-evidence`
    const seller = { authorization: `Bearer ${token}` }
    const upload = await app.inject({ method: 'POST', url: proofUrl + '/upload', headers: { ...seller, 'content-type': 'multipart/form-data; boundary=proof' },
      payload: Buffer.from('--proof\r\nContent-Disposition: form-data; name="file"; filename="proof.pdf"\r\nContent-Type: application/pdf\r\n\r\n%PDF-1.4\nproof\n%%EOF\r\n--proof--\r\n') })
    expect(upload.statusCode, upload.body).toBe(200)
    const proof = await app.inject({ method: 'POST', url: proofUrl, headers: seller, payload: { reference: randomUUID(), assetIds: [upload.json().data.assetId], transferredAt: new Date().toISOString(), remark: '测试过户凭证' } })
    expect(proof.statusCode, proof.body).toBe(200)
    const delivery = await app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${orderId}/delivery`, headers: { authorization: `Bearer ${token}` }, payload: { reference: `SALE-DELIVERY-${Date.now()}`, evidence: { signedBy: '测试买方' } } })
    expect(delivery.statusCode, delivery.body).toBe(200)
    expect(delivery.json().data.status).toBe('delivered')
    const complete = await app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${orderId}/complete`, headers: { authorization: finance.complete }, payload: { reference: `SALE-COMPLETE-${Date.now()}`, evidence: { accepted: true } } })
    expect(complete.statusCode, complete.body).toBe(200)
    expect(complete.json().data.status).toBe('completed')
    const events = await app.prisma.salesTransactionFinancialEvent.findMany({ where: { orderId } })
    const sellerId = response.json().data.createdById
    expect(events.filter(e => ['delivery', 'transfer_evidence'].includes(e.eventType)).map(e => e.createdById)).toEqual([sellerId, sellerId])
    const cashierIds = new Set(events.filter(e => ['payment', 'completion'].includes(e.eventType)).map(e => e.createdById))
    expect(cashierIds.size).toBe(1)
    expect(cashierIds.has(sellerId)).toBe(false)
    const payable = await app.prisma.supplierSettlement.findMany({ where: { sourceId: { startsWith: orderId } } })
    expect(payable).toHaveLength(1)
    expect(payable[0]).toMatchObject({ subjectId: 'supplier-test', approvedCents: 12000000, sourceNo: expect.stringContaining('SO-') })
    const overRefund = await app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${orderId}/refund`, headers: { authorization: finance.refund }, payload: { reference: `SALE-REFUND-OVER-${Date.now()}`, amountCents: 15000001 } })
    expect(overRefund.statusCode).toBe(400)
    const partialRefund = await app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${orderId}/refund`, headers: { authorization: finance.refund }, payload: { reference: `SALE-REFUND-PART-${Date.now()}`, amountCents: 5000000 } })
    expect(partialRefund.statusCode, partialRefund.body).toBe(200)
    expect(partialRefund.json().data).toMatchObject({ status: 'completed', refundedAmountCents: 5000000 })
    const supplierCredit = await app.prisma.supplierSettlementCredit.findFirst({ where: { settlement: { sourceId: { startsWith: orderId } }, amountCents: 4000000 } })
    expect(supplierCredit).toMatchObject({ status: 'pending', reason: '销售订单退款产生的供应商退费调整，待财务复核' })
    const supplierSettlement = await app.prisma.supplierSettlement.findFirstOrThrow({ where: { sourceId: { startsWith: orderId } } })
    // 供应商退费复核入口当前未注册；保留当前事实状态，避免用旧路由断言反向恢复已删除接口。
    expect((await app.prisma.supplierSettlementCredit.findUniqueOrThrow({ where: { id: supplierCredit!.id } })).status).toBe('pending')
    expect(supplierSettlement.approvedCents).toBe(12000000)
    const finalRefund = await app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${orderId}/refund`, headers: { authorization: finance.refund }, payload: { reference: `SALE-REFUND-FINAL-${Date.now()}`, amountCents: 10000000 } })
    expect(finalRefund.statusCode, finalRefund.body).toBe(200)
    expect(finalRefund.json().data).toMatchObject({ status: 'refunded', refundedAmountCents: 15000000 })
    expect((await app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${orderId}/status`, headers: { authorization: `Bearer ${token}` }, payload: { status: 'completed', message: '非法跳转' } })).statusCode).toBe(409)
  })
  it('rejects unsupported business lines', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/admin/v1/sales-orders', headers: { authorization: `Bearer ${token}` }, payload: { businessType: 'rental', totalAmountCents: 1, feeSnapshot: [{ id: 'x', feeType: 'x', name: 'x', amountCents: 1 }] } })
    expect(response.statusCode).toBe(400)
  })
  it('freezes an approved plan, creates sale allocations on payment, and adjusts them on refund', async () => {
    const plan = await app.prisma.commissionPlan.create({ data: {
      planNo: `TEST-SALES-COMMISSION-${Date.now()}`, version: 1, businessType: 'used_vehicle_sale', status: 'approved', basisType: 'order_fee_items',
      participants: [{ partyId: 'platform', role: 'platform', basisPoints: 10000 }], settlementTrigger: 'paid', settlementCycle: 'monthly', refundAdjustmentRule: 'proportional', snapshot: {}, createdById: 'test',
      scopes: { create: { resourceType: 'product_line', resourceId: 'used_vehicle_sale' } }
    } })
    commissionPlanId = plan.id
    const created = await app.inject({ method: 'POST', url: '/api/admin/v1/sales-orders', headers: { authorization: `Bearer ${token}` }, payload: {
      businessType: 'used_vehicle_sale', buyerAccountId, resourceId: saleVehicleId, totalAmountCents: 100000,
      resourceSnapshot: { title: '测试商城商品' }, feeSnapshot: [
        { id: 'sale-price', feeType: 'sale_price', name: '商品成交价', amountCents: 80000, excludeFromCommission: false },
        { id: 'service-fee', feeType: 'service_fee', name: '门店服务费', amountCents: 20000, excludeFromCommission: true }
      ]
    } })
    expect(created.statusCode, created.body).toBe(200)
    const saleOrderId = created.json().data.id as string
    orderId = saleOrderId
    const pending = await app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${saleOrderId}/status`, headers: { authorization: `Bearer ${token}` }, payload: { status: 'pending_payment', message: '测试方案冻结' } })
    expect(pending.statusCode, pending.body).toBe(200)
    expect(pending.json().data.commissionPlanId).toBe(plan.id)
    const paid = await app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${saleOrderId}/payment`, headers: { authorization: finance.payment }, payload: { reference: `SALE-COMMISSION-PAY-${Date.now()}`, amountCents: 100000, evidence: { channel: 'manual_test' } } })
    expect(paid.statusCode, paid.body).toBe(200)
    const allocations = await app.prisma.commissionAllocation.findMany({ where: { orderId: saleOrderId } })
    expect(allocations).toHaveLength(1)
    expect(allocations[0]).toMatchObject({ partyId: 'platform', partyRole: 'platform', basisCents: 80000, amountCents: 80000 })
    const refunded = await app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${saleOrderId}/refund`, headers: { authorization: finance.refund }, payload: { reference: `SALE-COMMISSION-REFUND-${Date.now()}`, amountCents: 40000 } })
    expect(refunded.statusCode, refunded.body).toBe(200)
    const adjusted = await app.prisma.commissionAllocation.findUnique({ where: { id: allocations[0].id } })
    expect(adjusted).toMatchObject({ adjustmentCents: 40000, status: 'adjusted' })
    await app.prisma.commissionAdjustment.deleteMany({ where: { orderId: saleOrderId } })
    await app.prisma.commissionAllocation.deleteMany({ where: { orderId: saleOrderId } })
    await app.prisma.salesTransactionFinancialEvent.deleteMany({ where: { orderId: saleOrderId } })
    await app.prisma.salesTransactionOrder.delete({ where: { id: saleOrderId } })
    orderId = ''
  })
  it('replays an earlier refund when supplier payable is created at completion', async () => {
    const created = await app.inject({ method: 'POST', url: '/api/admin/v1/sales-orders', headers: { authorization: `Bearer ${token}` }, payload: {
      businessType: 'used_vehicle_sale', buyerAccountId, resourceId: saleVehicleId, totalAmountCents: 1000000,
      resourceSnapshot: {}, feeSnapshot: [{ id: 'sale-price', feeType: 'sale_price', name: '成交价', amountCents: 1000000, excludeFromCommission: false }],
      supplierSettlementSnapshot: [{ supplierId: 'supplier-refund-before-complete', feeType: 'vehicle_cost', quotedCents: 800000, ruleVersion: 1 }]
    } })
    expect(created.statusCode, created.body).toBe(200)
    const id = created.json().data.id as string
    try {
      expect((await app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${id}/status`, headers: { authorization: `Bearer ${token}` }, payload: { status: 'pending_payment', message: '进入待支付' } })).statusCode).toBe(200)
      expect((await app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${id}/payment`, headers: { authorization: finance.payment }, payload: { reference: `SALE-EARLY-REFUND-PAY-${Date.now()}`, amountCents: 1000000 } })).statusCode).toBe(200)
      const refundReference = `SALE-EARLY-REFUND-${Date.now()}`
      expect((await app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${id}/refund`, headers: { authorization: finance.refund }, payload: { reference: refundReference, amountCents: 250000 } })).statusCode).toBe(200)
      await app.prisma.salesTransactionFinancialEvent.create({ data: { orderId: id, eventType: 'transfer_evidence', reference: `SALE-EARLY-TRANSFER-${randomUUID()}`, amountCents: 0, evidence: { assetIds: ['fixture-transfer'], remark: '测试过户凭证' }, createdById: 'test' } })
      expect((await app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${id}/delivery`, headers: { authorization: `Bearer ${token}` }, payload: { reference: `SALE-EARLY-DELIVERY-${Date.now()}` } })).statusCode).toBe(200)
      expect((await app.inject({ method: 'POST', url: `/api/admin/v1/sales-orders/${id}/complete`, headers: { authorization: finance.complete }, payload: { reference: `SALE-EARLY-COMPLETE-${Date.now()}` } })).statusCode).toBe(200)
      const settlement = await app.prisma.supplierSettlement.findFirstOrThrow({ where: { sourceId: { startsWith: id } } })
      const credit = await app.prisma.supplierSettlementCredit.findUnique({ where: { settlementId_reference: { settlementId: settlement.id, reference: refundReference } } })
      expect(credit).toMatchObject({ amountCents: 200000, status: 'pending' })
    } finally {
      const settlements = await app.prisma.supplierSettlement.findMany({ where: { sourceId: { startsWith: id } }, select: { id: true } })
      await app.prisma.supplierSettlementCredit.deleteMany({ where: { settlementId: { in: settlements.map(item => item.id) } } })
      await app.prisma.supplierSettlement.deleteMany({ where: { sourceId: { startsWith: id } } })
      await app.prisma.commissionAdjustment.deleteMany({ where: { orderId: id } })
      await app.prisma.commissionAllocation.deleteMany({ where: { orderId: id } })
      await app.prisma.salesTransactionFinancialEvent.deleteMany({ where: { orderId: id } })
      await app.prisma.salesTransactionOrder.delete({ where: { id } })
    }
  })
  it('rejects untrusted distribution channel attribution', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/admin/v1/sales-orders', headers: { authorization: `Bearer ${token}` }, payload: {
      businessType: 'used_vehicle_sale', buyerAccountId, resourceId: saleVehicleId, totalAmountCents: 10000,
      resourceSnapshot: {}, attributionSnapshot: { channelCode: `INVALID-${Date.now()}` },
      feeSnapshot: [{ id: 'sale-price', feeType: 'sale_price', name: '成交价', amountCents: 10000, excludeFromCommission: false }]
    } })
    expect(response.statusCode, response.body).toBe(400)
    expect(response.json().message).toContain('分销渠道码')
  })
  it('freezes a valid distribution channel attribution on the server', async () => {
    const partner = await app.prisma.cooperationPartner.create({ data: { partnerNo: `TEST-SALES-P-${Date.now()}`, name: '销售归因测试分销商', entityType: 'company', entityName: '销售归因测试主体', contactName: '测试', contactPhone: '13700000000', status: 'active', createdById: 'test', updatedById: 'test' } })
    const role = await app.prisma.cooperationPartnerRole.create({ data: { partnerId: partner.id, role: 'distributor', status: 'active' } })
    const code = `TEST-SALES-CHANNEL-${Date.now()}`
    const channel = await app.prisma.distributionChannelCode.create({ data: { code, partnerId: partner.id, basisPoints: 1250, status: 'active', createdById: 'test' } })
    const created = await app.inject({ method: 'POST', url: '/api/admin/v1/sales-orders', headers: { authorization: `Bearer ${token}` }, payload: {
      businessType: 'used_vehicle_sale', buyerAccountId, resourceId: saleVehicleId, totalAmountCents: 10000,
      resourceSnapshot: {}, attributionSnapshot: { channelCode: code }, feeSnapshot: [{ id: 'sale-price', feeType: 'sale_price', name: '成交价', amountCents: 10000, excludeFromCommission: false }]
    } })
    expect(created.statusCode, created.body).toBe(200)
    const createdId = created.json().data.id as string
    expect(created.json().data.attributionSnapshot).toMatchObject({ source: 'server_resolved', channel: { id: channel.id, partnerId: partner.id, basisPoints: 1250 }, partners: [{ partnerId: partner.id, relationRole: 'distributor', basisPoints: 1250 }] })
    await app.prisma.salesTransactionOrder.delete({ where: { id: createdId } })
    await app.prisma.distributionChannelCode.delete({ where: { id: channel.id } })
    await app.prisma.cooperationPartnerRole.delete({ where: { id: role.id } })
    await app.prisma.cooperationPartner.delete({ where: { id: partner.id } })
  })
})


it('按总部销售单项授权核对双端动作、流水附加权与拒绝审计', async () => {
  const code = `sale-${randomUUID()}`
  const actor = await salesStaff(app, [code])
  const headers = { authorization: actor.authorization }
  const permissions = ['view', 'manage', 'payment', 'refund', 'complete'].map(key => `sales_orders.${key}`)
  const actions = ['', '/missing/status', '/missing/reserve', '/missing/vehicle', '/missing/transfer-evidence', '/missing/transfer-evidence/upload', '/missing/delivery', '/missing/payment', '/missing/refund', '/missing/complete']
  await app.prisma.adminRolePermission.create({ data: { roleCode: code, roleName: '销售单权测试', permissions: [] } })
  try {
    for (const permission of [...permissions, 'finance.view']) {
      await app.prisma.adminRolePermission.update({ where: { roleCode: code }, data: { permissions: [permission] } })
      for (const prefix of ['admin', 'ops']) {
        const base = `/api/${prefix}/v1/sales-orders`
        const check = async (method: 'GET' | 'POST', suffix: string, allowed: boolean) => {
          const path = base + suffix
          const where = { actorId: actor.id, action: 'system.permission.denied' }
          const before = await app.prisma.adminAuditLog.count({ where })
          const result = await app.inject({ method, url: path + '?keyword=private', headers, ...(method === 'POST' ? { payload: {} } : {}) })
          if (allowed) expect([200, 400, 404], `${permission} ${path} ${result.body}`).toContain(result.statusCode)
          else {
            expect(result.statusCode, `${permission} ${path}`).toBe(403)
            expect(result.json().errorCode).toBe('SALES_ORDER_PERMISSION_DENIED')
            const log = await app.prisma.adminAuditLog.findFirstOrThrow({ where, orderBy: { createdAt: 'desc' } })
            expect(log.metadata).toMatchObject({ method, path, actionCode: expect.any(String) })
          }
          expect(await app.prisma.adminAuditLog.count({ where })).toBe(before + Number(!allowed))
        }
        await check('GET', '', permission !== 'finance.view')
        await check('GET', '/missing', permission !== 'finance.view')
        for (const [index, suffix] of actions.entries()) await check('POST', suffix, permission === permissions[index < 7 ? 1 : index - 5])
        if (prefix === 'ops') {
          await check('POST', '/buyer', permission === 'sales_orders.manage')
          await check('GET', '/options', permission === 'sales_orders.manage')
          await check('GET', '/missing/financial-events', false)
        }
      }
    }
  } finally {
    await app.prisma.adminRolePermission.delete({ where: { roleCode: code } })
    await actor.remove()
  }
}, 60000)

it('多角色建单人、跟进人、交付人与收款人不得通过另一端绕过职责分离', async () => {
  const actor = await salesStaff(app, ['pc_admin', 'finance_admin'])
  const order = await app.prisma.salesTransactionOrder.create({ data: { orderNo: randomUUID(), businessType: 'used_vehicle_sale', status: 'pending_payment', resourceSnapshot: {}, feeSnapshot: [], totalAmountCents: 100, createdById: actor.id } })
  const where = { orderId: order.id }
  const snapshot = () => Promise.all([
    app.prisma.salesTransactionOrder.findUnique({ where: { id: order.id } }), app.prisma.salesTransactionFinancialEvent.findMany({ where }),
    app.prisma.commissionAllocation.findMany({ where }), app.prisma.commissionAdjustment.findMany({ where }),
    app.prisma.vehicleSalesReservation.findMany({ where }), app.prisma.supplierSettlement.findMany({ where: { sourceId: { startsWith: order.id } } })
  ])
  try {
    for (const source of ['creator', 'sales_order.status.change', 'sales_order.vehicle.reserve', 'sales_order.preorder.vehicle.link', 'sales_order.transfer_evidence.upload', 'delivery', 'transfer_evidence', 'payment']) {
      if (source !== 'creator') await app.prisma.salesTransactionOrder.update({ where: { id: order.id }, data: { createdById: 'other' } })
      if (source.startsWith('sales_order.')) await app.prisma.adminAuditLog.create({ data: { actorId: actor.id, action: source, module: 'sales_order', targetType: 'sales_transaction_order', targetId: order.id } })
      else if (source !== 'creator') await app.prisma.salesTransactionFinancialEvent.create({ data: { ...where, eventType: source, reference: randomUUID(), evidence: {}, amountCents: 1, createdById: actor.id } })
      for (const prefix of ['admin', 'ops']) for (const action of source === 'payment' ? ['refund'] : ['payment', 'refund', 'complete']) {
        const before = await snapshot()
        const path = `/api/${prefix}/v1/sales-orders/${order.id}/${action}`
        const denied = { actorId: actor.id, action: 'system.permission.denied', targetId: order.id }
        const count = await app.prisma.adminAuditLog.count({ where: denied })
        const response = await app.inject({ method: 'POST', url: path + '?secret=hidden', headers: { authorization: actor.authorization }, payload: { reference: randomUUID(), ...(action === 'complete' ? {} : { amountCents: 1 }) } })
        expect(response.statusCode, response.body).toBe(403)
        expect(response.json().errorCode).toBe(source === 'payment' ? 'SALES_ORDER_SELF_REFUND' : 'SALES_ORDER_OPERATOR_CONFLICT')
        expect(await snapshot()).toEqual(before)
        expect(await app.prisma.adminAuditLog.count({ where: denied })).toBe(count + 1)
        expect((await app.prisma.adminAuditLog.findFirstOrThrow({ where: denied, orderBy: { createdAt: 'desc' } })).metadata).toMatchObject({ method: 'POST', path, actionCode: `sales_orders.${action}` })
      }
      await app.prisma.adminAuditLog.deleteMany({ where: { targetId: order.id, module: 'sales_order' } })
      await app.prisma.salesTransactionFinancialEvent.deleteMany({ where })
    }
  } finally {
    await app.prisma.salesTransactionFinancialEvent.deleteMany({ where })
    await app.prisma.salesTransactionOrder.delete({ where: { id: order.id } })
    await actor.remove()
  }
}, 60000)

it('空库播种只授予平台管理员销售查看和跟进、总部财务收退款及完结', async () => {
  const rows = await app.prisma.adminRolePermission.findMany()
  expect(rows.map(r => r.roleCode)).toEqual(expect.arrayContaining(['pc_admin', 'finance_admin', 'store_finance']))
  for (const row of rows) {
    const keys = row.permissions as string[]
    expect(keys.filter(k => k.startsWith('sales_orders.')).sort()).toEqual(row.roleCode === 'pc_admin'
      ? ['sales_orders.manage', 'sales_orders.view'] : row.roleCode === 'finance_admin'
        ? ['sales_orders.complete', 'sales_orders.payment', 'sales_orders.refund'] : [])
    if (row.roleCode === 'finance_admin') expect(keys).toContain('finance.view')
  }
})

it('通配字符串和门店身份均不能访问平台销售交易', async () => {
  const code = `scope-${randomUUID()}`
  const actor = await salesStaff(app, [code])
  const headers = { authorization: actor.authorization }
  await app.prisma.adminRolePermission.create({ data: { roleCode: code, roleName: '范围核对', permissions: ['*', 'sales_orders.*'] } })
  try {
    for (const store of [false, true]) {
      if (store) {
        await app.prisma.adminRolePermission.update({ where: { roleCode: code }, data: { permissions: ['sales_orders.manage', 'sales_orders.payment'] } })
        await app.prisma.account.update({ where: { id: actor.id }, data: { staffScope: 'store', adminStoreId: 'store_hz_001' } })
      }
      for (const prefix of ['admin', 'ops']) {
        const url = `/api/${prefix}/v1/sales-orders`
        expect((await app.inject({ url, headers })).statusCode).toBe(403)
        expect((await app.inject({ method: 'POST', url, headers, payload: {} })).statusCode).toBe(403)
      }
    }
  } finally {
    await app.prisma.adminRolePermission.delete({ where: { roleCode: code } })
    await actor.remove()
  }
})

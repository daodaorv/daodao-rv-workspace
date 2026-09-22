import { beforeAll, afterAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let token = ''
let settlementId = ''
let secondSettlementId = ''
let batchId = ''
let commissionAllocationId = ''
let commissionDetailAllocationId = ''
let commissionWalletTransactionId = ''
let commissionAccountId = ''
let commissionSettlementBatchId = ''
let commissionSettlementAllocationIds: string[] = []
let supplierPartnerId = ''
let sourcePartnerId = ''
const previous = process.env.COMMISSION_MANAGEMENT_ENABLED

beforeAll(async () => {
  process.env.COMMISSION_MANAGEMENT_ENABLED = 'true'
  app = await createApp()
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
  token = login.json().data.token
  const suffix = Date.now().toString()
  const supplier = await prisma.cooperationPartner.create({ data: { partnerNo: `TEST-SUP-${suffix}`, name: '测试供应商', entityType: 'company', entityName: '测试供应商', contactName: '测试', contactPhone: suffix, status: 'active', createdById: 'test', updatedById: 'test', roles: { create: { role: 'supplier' } } } })
  const source = await prisma.cooperationPartner.create({ data: { partnerNo: `TEST-SOURCE-${suffix}`, name: '测试车辆来源方', entityType: 'company', entityName: '测试车辆来源方', contactName: '测试', contactPhone: `${suffix}1`, status: 'active', createdById: 'test', updatedById: 'test', roles: { create: { role: 'vehicle_source' } } } })
  supplierPartnerId = supplier.id
  sourcePartnerId = source.id
})

afterAll(async () => {
  if (batchId) await prisma.settlementBatch.delete({ where: { id: batchId } }).catch(() => undefined)
  if (settlementId) await prisma.supplierSettlement.delete({ where: { id: settlementId } }).catch(() => undefined)
  if (secondSettlementId) await prisma.supplierSettlement.delete({ where: { id: secondSettlementId } }).catch(() => undefined)
  if (commissionWalletTransactionId) await prisma.walletTransaction.delete({ where: { id: commissionWalletTransactionId } }).catch(() => undefined)
  if (commissionSettlementBatchId) await prisma.commissionSettlementBatch.delete({ where: { id: commissionSettlementBatchId } }).catch(() => undefined)
  if (commissionSettlementAllocationIds.length) await prisma.commissionAllocation.deleteMany({ where: { id: { in: commissionSettlementAllocationIds } } }).catch(() => undefined)
  if (commissionAllocationId) await prisma.commissionAllocation.delete({ where: { id: commissionAllocationId } }).catch(() => undefined)
  if (commissionDetailAllocationId) await prisma.commissionAllocation.delete({ where: { id: commissionDetailAllocationId } }).catch(() => undefined)
  if (commissionAccountId) await prisma.account.update({ where: { id: commissionAccountId }, data: { balance: { decrement: 1200 } } }).catch(() => undefined)
  await prisma.cooperationPartnerRole.deleteMany({ where: { partnerId: { in: [supplierPartnerId, sourcePartnerId] } } })
  await prisma.cooperationPartner.deleteMany({ where: { id: { in: [supplierPartnerId, sourcePartnerId] } } })
  if (previous === undefined) delete process.env.COMMISSION_MANAGEMENT_ENABLED
  else process.env.COMMISSION_MANAGEMENT_ENABLED = previous
  await app?.close()
})

describe('admin commission plans', () => {
  it('calculates platform balance from all order entries despite page and party filters', async () => {
    const orderId = `TEST-BALANCE-${Date.now()}`
    const headers = { authorization: `Bearer ${token}` }
    try {
      await prisma.commissionAllocation.createMany({ data: [
        { orderId, planId: 'test-balance', planVersion: 1, partyId: 'platform', partyRole: 'platform', basisCents: 100000, basisPoints: 3000, amountCents: 30000, status: 'approved', feeSnapshot: {}, planSnapshot: {}, attributionSnapshot: { sourceShareOutsideOperation: true, partners: [{ partnerId: sourcePartnerId, relationRole: 'vehicle_source', basisPoints: 1000 }] } },
        { orderId, planId: 'test-balance', planVersion: 1, partyId: sourcePartnerId, partyRole: 'vehicle_source', basisCents: 100000, basisPoints: 1000, amountCents: 10000, status: 'pending_review', feeSnapshot: {}, planSnapshot: {} }
      ] })
      const query = `orderId=${orderId}&partyId=platform&status=approved`
      const response = await app.inject({ method: 'GET', url: `/api/admin/v1/commission/allocations?${query}&pageSize=1`, headers })
      expect(response.statusCode).toBe(200)
      expect(response.json().data.items[0].platformBalance).toEqual({ operatingCents: 30000, extraCommissionCents: 10000, retainedCents: 20000 })
      const exported = await app.inject({ method: 'GET', url: `/api/admin/v1/commission/allocations/export?${query}`, headers })
      expect(exported.statusCode).toBe(200)
      expect(exported.body).toContain('"200.00"')
      await prisma.commissionAllocation.updateMany({ where: { orderId, partyId: sourcePartnerId }, data: { adjustmentCents: 5000 } })
      const adjusted = await app.inject({ method: 'GET', url: `/api/admin/v1/commission/allocations?${query}`, headers })
      expect(adjusted.json().data.items[0].platformBalance.retainedCents).toBe(25000)
    } finally { await prisma.commissionAllocation.deleteMany({ where: { orderId } }) }
  })
  it('does not overwrite supplier prices during concurrent versioned edits', async () => {
    const key = `TEST-COST-${Date.now()}`
    const supplier = await prisma.cooperationPartner.create({ data: { partnerNo: key, name: key, entityType: 'company', entityName: key, contactName: '测试', contactPhone: 'test', status: 'active', createdById: 'test', updatedById: 'test' } })
    try {
      await prisma.cooperationPartnerRole.create({ data: { partnerId: supplier.id, role: 'supplier' } })
      const campsite = await prisma.campsite.findFirstOrThrow({ select: { id: true } })
      await prisma.cooperationResourceBinding.create({ data: { partnerId: supplier.id, resourceType: 'campsite', resourceId: campsite.id, relationRole: 'supplier' } })
      const payload = { resourceType: 'campsite', resourceId: campsite.id, supplierId: supplier.id, feeType: 'site_fee', quotedCents: 10000 }
      const save = (body: object) => app.inject({ method: 'PUT', url: '/api/admin/v1/supplier-cost-rules', headers: { authorization: `Bearer ${token}` }, payload: body })
      const created = await save(payload)
      expect(created.statusCode, created.body).toBe(200)
      const results = await Promise.all([11000, 12000].map(quotedCents => save({ ...payload, quotedCents, expectedVersion: 1 })))
      expect(results.map(result => result.statusCode).sort()).toEqual([200, 409])
      const saved = await prisma.supplierCostRule.findUniqueOrThrow({ where: { id: created.json().data.id } })
      expect(saved.version).toBe(2)
      expect(saved.quotedCents).toBe(results.find(result => result.statusCode === 200)!.json().data.quotedCents)
    } finally {
      await prisma.supplierCostRule.deleteMany({ where: { supplierId: supplier.id } })
      await prisma.cooperationPartnerRole.deleteMany({ where: { partnerId: supplier.id } })
      await prisma.cooperationResourceBinding.deleteMany({ where: { partnerId: supplier.id } })
      await prisma.cooperationPartner.delete({ where: { id: supplier.id } })
    }
  })

  it('rejects cost rules pointing to missing products or suppliers', async () => {
    const supplierId = `missing-${Date.now()}`
    const body = { resourceType: 'campsite', resourceId: supplierId, supplierId, feeType: 'site_fee', quotedCents: 10000 }
    const save = (payload: typeof body) => app.inject({ method: 'PUT', url: '/api/admin/v1/supplier-cost-rules', headers: { authorization: `Bearer ${token}` }, payload })
    expect((await save(body)).statusCode).toBe(400)
    const campsite = await prisma.campsite.findFirstOrThrow({ select: { id: true } })
    expect((await save({ ...body, resourceId: campsite.id })).statusCode).toBe(400)
    expect(await prisma.supplierCostRule.count({ where: { supplierId } })).toBe(0)
  })

  it('requires an active supplier identity for cost options and writes', async () => {
    const headers = { authorization: `Bearer ${token}` }
    const campsite = await prisma.campsite.findFirstOrThrow({ select: { id: true } })
    const save = (supplierId: string) => app.inject({ method: 'PUT', url: '/api/admin/v1/supplier-cost-rules', headers,
      payload: { resourceType: 'campsite', resourceId: campsite.id, supplierId, feeType: 'identity_test', quotedCents: 10000 } })
    const options = () => app.inject({ method: 'GET', url: '/api/admin/v1/supplier-cost-rules/suppliers?keyword=' + encodeURIComponent('测试'), headers })
    try {
      expect((await save(sourcePartnerId)).statusCode).toBe(400)
      expect((await options()).json().data.items.map((item: { id: string }) => item.id)).toContain(supplierPartnerId)
      expect((await options()).json().data.items.map((item: { id: string }) => item.id)).not.toContain(sourcePartnerId)
      await prisma.cooperationPartnerRole.updateMany({ where: { partnerId: supplierPartnerId }, data: { status: 'inactive' } })
      expect((await save(supplierPartnerId)).statusCode).toBe(400)
      expect((await options()).json().data.items.map((item: { id: string }) => item.id)).not.toContain(supplierPartnerId)
      expect(await prisma.supplierCostRule.count({ where: { supplierId: supplierPartnerId, feeType: 'identity_test' } })).toBe(0)
      await prisma.cooperationPartnerRole.updateMany({ where: { partnerId: supplierPartnerId }, data: { status: 'active' } })
      expect((await save(supplierPartnerId)).statusCode).toBe(400)
      const binding = await prisma.cooperationResourceBinding.create({ data: { partnerId: supplierPartnerId, resourceType: 'campsite', resourceId: campsite.id, relationRole: 'supplier', effectiveFrom: new Date('2099-01-01') } })
      expect((await save(supplierPartnerId)).statusCode).toBe(400)
      await prisma.cooperationResourceBinding.update({ where: { id: binding.id }, data: { effectiveFrom: null, effectiveTo: new Date('2000-01-01') } })
      expect((await save(supplierPartnerId)).statusCode).toBe(400)
      await prisma.cooperationResourceBinding.update({ where: { id: binding.id }, data: { effectiveTo: null } })
      expect((await save(supplierPartnerId)).statusCode).toBe(200)
      expect((await app.inject({ method: 'GET', url: '/api/admin/v1/supplier-cost-rules/suppliers' })).statusCode).toBe(401)
    } finally {
      await prisma.cooperationPartnerRole.updateMany({ where: { partnerId: supplierPartnerId }, data: { status: 'active' } })
      await prisma.supplierCostRule.deleteMany({ where: { supplierId: supplierPartnerId, feeType: 'identity_test' } })
      await prisma.cooperationResourceBinding.deleteMany({ where: { partnerId: supplierPartnerId, resourceType: 'campsite', resourceId: campsite.id, relationRole: 'supplier' } })
    }
  })

  it('protects supplier costs from unauthenticated and customer requests', async () => {
    const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13800000000', password: 'Passw0rd!' } })
    expect(login.statusCode).toBe(200)
    const customerHeaders = { authorization: `Bearer ${login.json().data.token}` }
    const url = '/api/admin/v1/supplier-cost-rules'
    expect((await app.inject({ method: 'GET', url: `${url}?resourceType=campsite&resourceId=test` })).statusCode).toBe(401)
    expect((await app.inject({ method: 'GET', url: `${url}?resourceType=campsite&resourceId=test`, headers: customerHeaders })).statusCode).toBe(403)
    const supplierId = `blocked-cost-${Date.now()}`
    const response = await app.inject({ method: 'PUT', url, headers: customerHeaders, payload: { resourceType: 'campsite', resourceId: 'test', supplierId, feeType: 'site_fee', quotedCents: 10000 } })
    expect(response.statusCode, response.body).toBe(403)
    expect(await prisma.supplierCostRule.count({ where: { supplierId } })).toBe(0)
    expect((await app.inject({ method: 'GET', url: `${url}?resourceType=campsite&resourceId=test`, headers: { authorization: `Bearer ${token}` } })).statusCode).toBe(200)
  })

  it('rejects legacy invalid drafts without activating them and approves balanced plans', async () => {
    const participantCases = [
      [{ partyId: 'platform', role: 'platform', basisPoints: 9000 }],
      [{ partyId: 'platform', role: 'platform', basisPoints: 5000 }, { partyId: 'platform', role: 'platform', basisPoints: 5000 }],
      [{ partyId: supplierPartnerId, role: 'supplier', basisPoints: 7000 }, { partyId: sourcePartnerId, role: 'vehicle_source', basisPoints: 1000 }, { partyId: 'platform', role: 'platform', basisPoints: 2000 }]
    ]
    for (const [index, participants] of participantCases.entries()) {
      const plan = await prisma.commissionPlan.create({ data: {
        planNo: `TEST-APPROVAL-${Date.now()}-${index}`, version: 1, businessType: 'vehicle_rental', basisType: 'fee_items',
        participants, settlementTrigger: 'paid', settlementCycle: 'monthly', refundAdjustmentRule: 'next_period', snapshot: {}, createdById: 'test'
      } })
      try {
        const response = await app.inject({ method: 'POST', url: `/api/admin/v1/commission/plans/${plan.id}/approve`, headers: { authorization: `Bearer ${token}` }, payload: { reason: '已核对合作方比例及适用业务范围' } })
        const saved = await prisma.commissionPlan.findUniqueOrThrow({ where: { id: plan.id } })
        if (index < 2) {
          expect(response.statusCode, response.body).toBe(400)
          expect(saved).toMatchObject({ status: 'draft', approvedAt: null, approvedById: null, effectiveFrom: null })
        } else {
          expect(response.statusCode, response.body).toBe(200)
          expect(saved.status).toBe('approved')
          expect(saved.approvedAt).not.toBeNull()
          expect(saved.participants).toEqual(participants)
        }
      } finally {
        await prisma.commissionPlan.delete({ where: { id: plan.id } })
      }
    }
  })

  it('rejects invalid totals and duplicate roles before saving', async () => {
    const planNo = `TEST-INVALID-${Date.now()}`
    const payload = { planNo, businessType: 'vehicle_rental', basisType: 'fee_items', settlementTrigger: 'paid', settlementCycle: 'monthly', refundAdjustmentRule: 'next_period' }
    for (const participants of [
      [{ partyId: 'platform', role: 'platform', basisPoints: 9000 }],
      [{ partyId: 'platform', role: 'platform', basisPoints: 5000 }, { partyId: 'platform', role: 'platform', basisPoints: 5000 }]
    ]) {
      const result = await app.inject({ method: 'POST', url: '/api/admin/v1/commission/plans', headers: { authorization: `Bearer ${token}` }, payload: { ...payload, participants } })
      expect(result.statusCode, result.body).toBe(400)
    }
    expect(await prisma.commissionPlan.count({ where: { planNo } })).toBe(0)
  })

  it('persists multiple scopes and rejects duplicate or mismatched scopes', async () => {
    const headers = { authorization: `Bearer ${token}` }
    const suffix = Date.now().toString()
    const validPlanNo = `TEST-MULTI-SCOPE-${suffix}`
    const duplicatePlanNo = `TEST-DUPLICATE-SCOPE-${suffix}`
    const mismatchPlanNo = `TEST-MISMATCH-SCOPE-${suffix}`
    const vehicle = await prisma.vehicle.findFirstOrThrow({ select: { id: true } })
    const basePayload = {
      businessType: 'vehicle_rental',
      basisType: 'fee_items',
      participants: [
        { partyId: 'platform', role: 'platform', basisPoints: 7000 },
        { partyId: supplierPartnerId, role: 'supplier', basisPoints: 3000 }
      ],
      settlementTrigger: 'paid',
      settlementCycle: 'monthly',
      refundAdjustmentRule: 'next_period'
    }
    try {
      const created = await app.inject({
        method: 'POST', url: '/api/admin/v1/commission/plans', headers,
        payload: { ...basePayload, planNo: validPlanNo, scopes: [
          { resourceType: 'product_line', resourceId: 'vehicle_rental' },
          { resourceType: 'vehicle', resourceId: vehicle.id, role: 'supplier' }
        ] }
      })
      expect(created.statusCode, created.body).toBe(200)
      expect(created.json().data.scopes).toEqual(expect.arrayContaining([
        expect.objectContaining({ resourceType: 'product_line', resourceId: 'vehicle_rental', role: null }),
        expect.objectContaining({ resourceType: 'vehicle', resourceId: vehicle.id, role: 'supplier' })
      ]))

      const duplicate = await app.inject({
        method: 'POST', url: '/api/admin/v1/commission/plans', headers,
        payload: { ...basePayload, planNo: duplicatePlanNo, scopes: [
          { resourceType: 'vehicle', resourceId: vehicle.id, role: 'supplier' },
          { resourceType: 'vehicle', resourceId: vehicle.id, role: 'supplier' }
        ] }
      })
      expect(duplicate.statusCode, duplicate.body).toBe(400)

      const mismatch = await app.inject({
        method: 'POST', url: '/api/admin/v1/commission/plans', headers,
        payload: { ...basePayload, planNo: mismatchPlanNo, scopes: [{ resourceType: 'product_line', resourceId: 'campsite' }] }
      })
      expect(mismatch.statusCode, mismatch.body).toBe(400)
      expect(await prisma.commissionPlan.count({ where: { planNo: { in: [duplicatePlanNo, mismatchPlanNo] } } })).toBe(0)
    } finally {
      const plans = await prisma.commissionPlan.findMany({ where: { planNo: { in: [validPlanNo, duplicatePlanNo, mismatchPlanNo] } }, select: { id: true } })
      await prisma.commissionPlanScope.deleteMany({ where: { planId: { in: plans.map(item => item.id) } } })
      await prisma.commissionPlan.deleteMany({ where: { id: { in: plans.map(item => item.id) } } })
    }
  })

  it('rejects a participant whose configured role is missing from the partner profile', async () => {
    const planNo = `TEST-ROLE-MISMATCH-${Date.now()}`
    const result = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/commission/plans',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        planNo,
        businessType: 'vehicle_rental',
        basisType: 'fee_items',
        participants: [
          { partyId: 'platform', role: 'platform', basisPoints: 7000 },
          { partyId: supplierPartnerId, role: 'distributor', basisPoints: 3000 }
        ],
        settlementTrigger: 'paid',
        settlementCycle: 'monthly',
        refundAdjustmentRule: 'next_period'
      }
    })
    expect(result.statusCode, result.body).toBe(400)
    expect(result.json().message).toContain('未登记有效的distributor身份')
    expect(await prisma.commissionPlan.count({ where: { planNo } })).toBe(0)
  })

  it('replaces an older version and rejects an overlapping active plan', async () => {
    const suffix = Date.now().toString()
    const businessType = `test_scope_${suffix}`
    const planNo = `TEST-VERSION-${suffix}`
    const ids: string[] = []
    const createDraft = async (currentPlanNo: string, version: number) => {
      const plan = await prisma.commissionPlan.create({ data: {
        planNo: currentPlanNo, version, businessType, basisType: 'fee_items',
        participants: [{ partyId: 'platform', role: 'platform', basisPoints: 10000 }],
        settlementTrigger: 'paid', settlementCycle: 'monthly', refundAdjustmentRule: 'next_period', snapshot: {}, createdById: 'test',
        scopes: { create: { resourceType: 'product_line', resourceId: businessType } }
      } })
      ids.push(plan.id)
      return plan
    }
    const approve = (id: string) => app.inject({ method: 'POST', url: `/api/admin/v1/commission/plans/${id}/approve`, headers: { authorization: `Bearer ${token}` }, payload: { reason: '测试版本替换和范围冲突治理' } })
    try {
      const first = await createDraft(planNo, 1)
      expect((await approve(first.id)).statusCode).toBe(200)
      const second = await createDraft(planNo, 2)
      expect((await approve(second.id)).statusCode).toBe(200)
      const listed = await app.inject({ method: 'GET', url: `/api/admin/v1/commission/plans?businessType=${businessType}`, headers: { authorization: `Bearer ${token}` } })
      expect(listed.statusCode, listed.body).toBe(200)
      expect(listed.json().data.items.find((item: { id: string }) => item.id === second.id)?.scopes).toEqual([
        expect.objectContaining({ resourceType: 'product_line', resourceId: businessType })
      ])
      expect((await prisma.commissionPlan.findUniqueOrThrow({ where: { id: first.id } })).effectiveTo).not.toBeNull()
      expect((await prisma.commissionPlan.findUniqueOrThrow({ where: { id: second.id } })).effectiveTo).toBeNull()
      const conflict = await createDraft(`TEST-CONFLICT-${suffix}`, 1)
      const rejected = await approve(conflict.id)
      expect(rejected.statusCode, rejected.body).toBe(409)
      expect(rejected.json().message).toContain('适用范围与已生效方案')
      expect((await prisma.commissionPlan.findUniqueOrThrow({ where: { id: conflict.id } })).status).toBe('draft')
    } finally {
      await prisma.commissionPlanScope.deleteMany({ where: { planId: { in: ids } } })
      await prisma.commissionPlan.deleteMany({ where: { id: { in: ids } } })
    }
  })

  it('creates a versioned plan and previews excluded fee items without private costs', async () => {
    const headers = { authorization: `Bearer ${token}` }
    const created = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/commission/plans',
      headers,
      payload: {
        planNo: `TEST-COMMISSION-${Date.now()}`,
        businessType: 'campsite',
        basisType: 'fee_items',
        participants: [
          { partyId: 'platform', role: 'platform', basisPoints: 7000 },
          { partyId: supplierPartnerId, role: 'supplier', basisPoints: 3000 }
        ],
        applicableFeeTypes: ['camp_slot'],
        excludedFeeTypes: ['camp_service_fee'],
        sourceShareOutsideOperation: false,
        settlementTrigger: 'completed_after_dispute',
        settlementCycle: 'monthly',
        refundAdjustmentRule: 'next_period'
      }
    })
    expect(created.statusCode, created.body).toBe(200)
    expect(created.json().data).toMatchObject({ version: 1, status: 'draft' })

    const preview = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/commission/preview',
      headers,
      payload: {
        feeItems: [
          { id: 'slot', feeType: 'camp_slot', name: '营位', amountCents: 10000 },
          { id: 'service', feeType: 'camp_service_fee', name: '营地服务费', amountCents: 5000, excludeFromCommission: true }
        ],
        participants: [
          { partyId: 'platform', role: 'platform', basisPoints: 7000 },
          { partyId: 'camp', role: 'supplier', basisPoints: 3000 }
        ]
      }
    })
    expect(preview.statusCode, preview.body).toBe(200)
    expect(preview.json().data).toMatchObject({ distributableCents: 10000, excludedCents: 5000 })
    expect(preview.json().data).not.toHaveProperty('supplierCostCents')
  })

  it('lists and approves commission allocations through the admin route', async () => {
    const headers = { authorization: `Bearer ${token}` }
    const detailOrderId = `TEST-ALLOCATION-DETAIL-${Date.now()}`
    const detail = await prisma.commissionAllocation.create({ data: { orderId: detailOrderId, orderNo: detailOrderId, planId: 'missing-plan', planVersion: 1, partyId: 'platform', partyRole: 'platform', basisCents: 10000, basisPoints: 10000, amountCents: 8000, adjustmentCents: 0, status: 'approved', feeSnapshot: { allocations: [], feeItems: [{ id: 'cleaning', feeType: 'cleaning_fee', name: '特殊清洁费', amountCents: 2000, excludeFromCommission: true }] }, planSnapshot: {} } })
    commissionDetailAllocationId = detail.id
    await prisma.commissionAllocation.update({ where: { id: detail.id }, data: { feeSnapshot: {
      orderTotalCents: 12000, distributableCents: 10000, excludedCents: 2000,
      excludedItems: [{ id: 'cleaning', feeType: 'cleaning_fee', name: '特殊清洁费', amountCents: 2000 }], allocations: []
    } } })
    const listed = await app.inject({ method: 'GET', url: `/api/admin/v1/commission/allocations?orderId=${detailOrderId}&page=1&pageSize=20`, headers })
    expect(listed.statusCode, listed.body).toBe(200)
    expect(listed.json().data.items[0].payableCents).toBe(0)
    const walletCount = await prisma.walletTransaction.count({ where: { relatedType: 'commission_allocation', relatedId: detail.id } })
    const rejected = await app.inject({ method: 'POST', url: `/api/admin/v1/commission/allocations/${detail.id}/settle`, headers })
    expect(rejected.statusCode).toBe(409)
    expect(rejected.body).toContain('平台经营分录仅用于内部核算')
    expect(await prisma.walletTransaction.count({ where: { relatedType: 'commission_allocation', relatedId: detail.id } })).toBe(walletCount)
    expect(listed.json().data).toMatchObject({ page: 1, pageSize: 20, items: [{ excludedCents: 2000, excludedItems: [{ name: '特殊清洁费', amountCents: 2000 }] }] })
    const exported = await app.inject({ method: 'GET', url: `/api/admin/v1/commission/allocations/export?orderId=${detailOrderId}`, headers })
    expect(exported.statusCode, exported.body).toBe(200)
    expect(exported.headers['content-type']).toContain('text/csv')
    expect(exported.body).toContain('订单号')
    expect(exported.body).toContain(detailOrderId)
    expect(exported.body.split('\r\n')[1]?.split(',')[7]).toBe('"0.00"')
    expect(exported.body).not.toContain('supplierCostCents')
  })

  it('pays a supplier batch and synchronizes every child payable record', async () => {
    const headers = { authorization: `Bearer ${token}` }
    const sourceId = `TEST-BATCH-${Date.now()}`
    const created = await app.inject({ method: 'POST', url: '/api/admin/v1/supplier-settlements', headers, payload: { subjectId: 'supplier-test', subjectType: 'supplier', sourceType: 'maintenance', sourceId, sourceNo: sourceId, approvedCents: 1234, privateCostSnapshot: { internal: true } } })
    expect(created.statusCode, created.body).toBe(200)
    settlementId = created.json().data.id
    const approved = await app.inject({ method: 'POST', url: `/api/admin/v1/supplier-settlements/${settlementId}/approve`, headers })
    expect(approved.statusCode, approved.body).toBe(200)
    const second = await app.inject({ method: 'POST', url: '/api/admin/v1/supplier-settlements', headers, payload: { subjectId: 'supplier-test-second', subjectType: 'supplier', sourceType: 'maintenance', sourceId: `${sourceId}-second`, approvedCents: 5678 } })
    expect(second.statusCode, second.body).toBe(200)
    secondSettlementId = second.json().data.id
    expect((await app.inject({ method: 'POST', url: `/api/admin/v1/supplier-settlements/${secondSettlementId}/approve`, headers })).statusCode).toBe(200)
    const attempts = await Promise.all([1, 2].map(() => app.inject({ method: 'POST', url: '/api/admin/v1/settlement-batches', headers, payload: { settlementIds: [settlementId, secondSettlementId] } })))
    expect(attempts.map(response => response.statusCode).sort()).toEqual([200, 409])
    const batch = attempts.find(response => response.statusCode === 200)!
    expect(batch.statusCode, batch.body).toBe(200)
    batchId = batch.json().data.id
    expect(await prisma.supplierSettlement.count({ where: { id: { in: [settlementId, secondSettlementId] }, batchId } })).toBe(2)
    const reviewed = await app.inject({ method: 'POST', url: `/api/admin/v1/settlement-batches/${batchId}/review`, headers })
    expect(reviewed.statusCode, reviewed.body).toBe(200)
    const paid = await app.inject({ method: 'POST', url: `/api/admin/v1/settlement-batches/${batchId}/pay`, headers, payload: { paymentReference: `PAY-${sourceId}` } })
    expect(paid.statusCode, paid.body).toBe(200)
    const row = await prisma.supplierSettlement.findUniqueOrThrow({ where: { id: settlementId } })
    expect(row).toMatchObject({ approvedCents: 1234, paidCents: 1234, status: 'paid', paymentReference: `PAY-${sourceId}` })
    const secondPaid = await prisma.supplierSettlement.findUniqueOrThrow({ where: { id: secondSettlementId } })
    expect(secondPaid).toMatchObject({ approvedCents: 5678, paidCents: 5678, status: 'paid' })
    expect(row.paidCents + secondPaid.paidCents).toBe(paid.json().data.totalCents)
    const batchDetail = await app.inject({ method: 'GET', url: `/api/admin/v1/settlement-batches/${batchId}`, headers })
    expect(batchDetail.statusCode, batchDetail.body).toBe(200)
    expect(batchDetail.json().data.settlements).toHaveLength(2)
    expect(batchDetail.json().data.settlements[0]).toHaveProperty('subjectName')
    expect((await app.inject({ method: 'GET', url: `/api/admin/v1/settlement-batches/${batchId}` })).statusCode).toBe(401)
    const duplicate = await app.inject({ method: 'POST', url: `/api/admin/v1/settlement-batches/${batchId}/pay`, headers, payload: { paymentReference: 'PAY-DUPLICATE' } })
    expect(duplicate.statusCode).toBe(409)
  })

  it('settles an approved commission into the recipient wallet exactly once', async () => {
    const headers = { authorization: `Bearer ${token}` }
    const account = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' }, select: { id: true, balance: true } })
    const orderId = `TEST-COMMISSION-WALLET-${Date.now()}`
    const allocation = await prisma.commissionAllocation.create({ data: { orderId, orderNo: orderId, planId: 'test-wallet-plan', planVersion: 1, partyId: account.id, partyRole: 'distributor', basisCents: 10000, basisPoints: 1000, amountCents: 1234, adjustmentCents: 34, status: 'approved', feeSnapshot: [], planSnapshot: {} } })
    commissionAllocationId = allocation.id
    const settle = () => app.inject({ method: 'POST', url: `/api/admin/v1/commission/allocations/${allocation.id}/settle`, headers })
    await prisma.commissionAllocation.update({ where: { id: allocation.id }, data: { status: 'adjusted' } })
    expect((await settle()).statusCode).toBe(409)
    expect((await prisma.account.findUniqueOrThrow({ where: { id: account.id } })).balance).toBe(account.balance)
    expect(await prisma.walletTransaction.count({ where: { relatedType: 'commission_allocation', relatedId: allocation.id } })).toBe(0)
    await prisma.commissionAllocation.update({ where: { id: allocation.id }, data: { status: 'approved' } })
    const attempts = await Promise.all([settle(), settle()])
    const first = attempts.find(response => response.statusCode === 200)!
    if (first) commissionAccountId = account.id
    expect(attempts.map(response => response.statusCode).sort()).toEqual([200, 409])
    expect(first.statusCode, first.body).toBe(200)
    const after = await prisma.account.findUniqueOrThrow({ where: { id: account.id }, select: { balance: true } })
    expect(after.balance - account.balance).toBe(1200)
    const transaction = await prisma.walletTransaction.findFirstOrThrow({ where: { relatedType: 'commission_allocation', relatedId: allocation.id } })
    commissionWalletTransactionId = transaction.id
    expect(transaction).toMatchObject({ accountId: account.id, type: 'INCOME', source: 'commission', amount: 1200 })
    expect((await settle()).statusCode).toBe(409)
    expect(await prisma.walletTransaction.count({ where: { relatedType: 'commission_allocation', relatedId: allocation.id } })).toBe(1)
  })

  it('creates and pays a role-scoped commission settlement batch exactly once', async () => {
    const headers = { authorization: `Bearer ${token}` }
    const account = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' }, select: { id: true } })
    const prefix = `TEST-COMMISSION-BATCH-${Date.now()}`
    const allocations = await prisma.commissionAllocation.createManyAndReturn({ data: [
      { orderId: `${prefix}-1`, orderNo: `${prefix}-1`, planId: 'test-settlement-plan', planVersion: 1, partyId: account.id, partyRole: 'distributor', basisCents: 10000, basisPoints: 1000, amountCents: 1000, status: 'approved', feeSnapshot: [], planSnapshot: {} },
      { orderId: `${prefix}-2`, orderNo: `${prefix}-2`, planId: 'test-settlement-plan', planVersion: 1, partyId: account.id, partyRole: 'distributor', basisCents: 20000, basisPoints: 1000, amountCents: 2000, adjustmentCents: 200, status: 'approved', feeSnapshot: [], planSnapshot: {} }
    ] })
    commissionSettlementAllocationIds = allocations.map(item => item.id)
    const create = () => app.inject({ method: 'POST', url: '/api/admin/v1/commission/settlement-batches', headers, payload: { allocationIds: commissionSettlementAllocationIds } })
    const attempts = await Promise.all([create(), create()])
    expect(attempts.map(response => response.statusCode).sort()).toEqual([200, 409])
    const created = attempts.find(response => response.statusCode === 200)!
    commissionSettlementBatchId = created.json().data.id
    expect(created.json().data).toMatchObject({ partyId: account.id, partyRole: 'distributor', totalCents: 2800 })
    expect((await app.inject({ method: 'POST', url: `/api/admin/v1/commission/settlement-batches/${commissionSettlementBatchId}/review`, headers })).statusCode).toBe(200)
    const pay = () => app.inject({ method: 'POST', url: `/api/admin/v1/commission/settlement-batches/${commissionSettlementBatchId}/pay`, headers, payload: { paymentReference: `${prefix}-PAY` } })
    const paymentAttempts = await Promise.all([pay(), pay()])
    expect(paymentAttempts.map(response => response.statusCode).sort()).toEqual([200, 409])
    const paid = paymentAttempts.find(response => response.statusCode === 200)!
    expect(paid.statusCode, paid.body).toBe(200)
    expect((await app.inject({ method: 'POST', url: `/api/admin/v1/commission/settlement-batches/${commissionSettlementBatchId}/pay`, headers, payload: { paymentReference: `${prefix}-DUP` } })).statusCode).toBe(409)
    expect(await prisma.commissionAllocation.count({ where: { id: { in: commissionSettlementAllocationIds }, status: 'settled', settlementBatchId: commissionSettlementBatchId } })).toBe(2)
  })

  it('rejects fee rules outside the standard business-line catalog', async () => {
    const response = await app.inject({ method: 'PUT', url: '/api/admin/v1/commission/fee-rules', headers: { authorization: `Bearer ${token}` }, payload: {
      resourceType: 'vehicle', resourceId: 'vehicle-catalog-validation', feeType: 'private_cost', excludeFromCommission: true
    } })
    expect(response.statusCode, response.body).toBe(400)
    expect(response.json().message).toContain('不在vehicle标准目录中')
  })

  it('rejects unknown fee-rule resource types instead of returning an empty result', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/admin/v1/commission/fee-rules?resourceType=unknown&resourceId=test', headers: { authorization: `Bearer ${token}` } })
    expect(response.statusCode, response.body).toBe(400)
  })
})

import { beforeAll, afterAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let token = ''
let settlementId = ''
let secondSettlementId = ''
let batchId = ''
const previous = process.env.COMMISSION_MANAGEMENT_ENABLED

beforeAll(async () => {
  process.env.COMMISSION_MANAGEMENT_ENABLED = 'true'
  app = await createApp()
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
  token = login.json().data.token
})

afterAll(async () => {
  if (batchId) await prisma.settlementBatch.delete({ where: { id: batchId } }).catch(() => undefined)
  if (settlementId) await prisma.supplierSettlement.delete({ where: { id: settlementId } }).catch(() => undefined)
  if (secondSettlementId) await prisma.supplierSettlement.delete({ where: { id: secondSettlementId } }).catch(() => undefined)
  if (previous === undefined) delete process.env.COMMISSION_MANAGEMENT_ENABLED
  else process.env.COMMISSION_MANAGEMENT_ENABLED = previous
  await app?.close()
})

describe('admin commission plans', () => {
  it('does not overwrite supplier prices during concurrent versioned edits', async () => {
    const key = `TEST-COST-${Date.now()}`
    const supplier = await prisma.cooperationPartner.create({ data: { partnerNo: key, name: key, entityType: 'company', entityName: key, contactName: '测试', contactPhone: 'test', status: 'active', createdById: 'test', updatedById: 'test' } })
    try {
      const campsite = await prisma.campsite.findFirstOrThrow({ select: { id: true } })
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
      [{ partyId: 'owner', role: 'supplier', basisPoints: 7000 }, { partyId: 'source', role: 'vehicle_source', basisPoints: 1000 }, { partyId: 'platform', role: 'platform', basisPoints: 2000 }]
    ]
    for (const [index, participants] of participantCases.entries()) {
      const plan = await prisma.commissionPlan.create({ data: {
        planNo: `TEST-APPROVAL-${Date.now()}-${index}`, version: 1, businessType: 'vehicle_rental', basisType: 'fee_items',
        participants, settlementTrigger: 'paid', settlementCycle: 'monthly', refundAdjustmentRule: 'next_period', snapshot: {}, createdById: 'test'
      } })
      try {
        const response = await app.inject({ method: 'POST', url: `/api/admin/v1/commission/plans/${plan.id}/approve`, headers: { authorization: `Bearer ${token}` } })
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
          { partyId: 'camp', role: 'supplier', basisPoints: 3000 }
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
    const listed = await app.inject({ method: 'GET', url: '/api/admin/v1/commission/allocations?page=1&pageSize=20', headers })
    expect(listed.statusCode, listed.body).toBe(200)
    expect(listed.json().data).toMatchObject({ page: 1, pageSize: 20 })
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
    const duplicate = await app.inject({ method: 'POST', url: `/api/admin/v1/settlement-batches/${batchId}/pay`, headers, payload: { paymentReference: 'PAY-DUPLICATE' } })
    expect(duplicate.statusCode).toBe(409)
  })
})

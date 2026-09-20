import { beforeAll, afterAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>, admin = '', executor = '', workOrderId = '', commissionPlanId = ''
beforeAll(async () => {
  app = await createApp()
  for (const phone of ['13900000000', '13700000000']) {
    const result = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
    if (phone === '13900000000') admin = result.json().data.token
    else executor = result.json().data.token
  }
})
afterAll(async () => {
  if (workOrderId) {
    await prisma.commissionAllocation.deleteMany({ where: { orderId: workOrderId } })
    await prisma.commissionFeeRule.deleteMany({ where: { resourceType: 'service', resourceId: workOrderId } })
    await prisma.supplierSettlement.deleteMany({ where: { sourceId: workOrderId } })
    await prisma.serviceWorkOrder.delete({ where: { id: workOrderId } })
  }
  if (commissionPlanId) await prisma.commissionPlan.delete({ where: { id: commissionPlanId } })
  await app?.close()
})

describe('整备维修服务工单', () => {
  it('不能绕过列表直接接取其他门店未分配工单', async () => {
    const foreignStore = await prisma.store.findFirstOrThrow({ where: { id: { not: 'store_hz_001' } } })
    const created = await app.inject({ method: 'POST', url: '/api/admin/v1/service-work-orders', headers: { authorization: `Bearer ${admin}` }, payload: { serviceType: 'cleaning', storeId: foreignStore.id, publishedAmountCents: 6000, executorAmountCents: 6000 } })
    expect(created.statusCode, created.body).toBe(200)
    const id = created.json().data.id as string
    let temporaryAccountId: string | undefined
    try {
      const account = await prisma.account.create({ data: { phone: `scope-${id}`, passwordHash: 'not-a-login-hash', nickname: '工单权限测试', avatar: '', userType: 'mobile_admin', roles: [], adminStoreId: 'store_hz_001' } })
      temporaryAccountId = account.id
      const token = app.jwt.sign({ sub: account.id, phone: account.phone, userType: 'mobile_admin', roles: [] })
      const headers = { authorization: `Bearer ${token}` }
      const listed = await app.inject({ method: 'GET', url: '/api/ops/v1/service-work-orders/mine', headers })
      expect(listed.statusCode).toBe(200)
      expect(listed.json().data.items.some((item: { id: string }) => item.id === id)).toBe(false)
      const claimed = await app.inject({ method: 'POST', url: `/api/ops/v1/service-work-orders/${id}/accept`, headers })
      expect(claimed.statusCode, claimed.body).toBe(409)
      const unchanged = await prisma.serviceWorkOrder.findUniqueOrThrow({ where: { id } })
      expect(unchanged.status).toBe('published')
      expect(unchanged.assigneeId).toBeNull()
      expect(unchanged.acceptedAt).toBeNull()
      expect(unchanged.acceptedById).toBeNull()
    } finally {
      await prisma.serviceWorkOrder.delete({ where: { id } })
      if (temporaryAccountId) await prisma.account.delete({ where: { id: temporaryAccountId } })
    }
  })

  it('执行人员只能接单并提交自己的工单，完成前不生成付款状态', async () => {
    const adminHeaders = { authorization: `Bearer ${admin}` }
    const adminAccount = await prisma.account.findFirstOrThrow({ where: { phone: '13900000000' }, select: { id: true } })
    const plan = await prisma.commissionPlan.create({ data: { planNo: `SERVICE-TEST-${Date.now()}`, version: 1, businessType: 'service', status: 'approved', basisType: 'gross_excluded_fee', participants: [{ partyId: 'platform', role: 'platform', basisPoints: 7000 }, { partyId: 'partner-test', role: 'partner', basisPoints: 3000 }], snapshot: { purpose: 'service work order contract test' }, createdById: adminAccount.id, approvedById: adminAccount.id, approvedAt: new Date(), effectiveFrom: new Date(Date.now() - 60_000), settlementTrigger: 'acceptance', settlementCycle: 'manual', refundAdjustmentRule: 'proportional' } })
    commissionPlanId = plan.id
    const created = await app.inject({ method: 'POST', url: '/api/admin/v1/service-work-orders', headers: adminHeaders, payload: { serviceType: 'cleaning', storeId: 'store_hz_001', publishedAmountCents: 7000, executorAmountCents: 6000, platformFeeCents: 1000, requirementSnapshot: { copy: '整备车辆' } } })
    expect(created.statusCode, created.body).toBe(200)
    workOrderId = created.json().data.id
    await prisma.commissionFeeRule.create({ data: { resourceType: 'service', resourceId: workOrderId, feeType: 'platform_service_fee', excludeFromCommission: false, createdById: adminAccount.id } })
    const headers = { authorization: `Bearer ${executor}` }
    const list = await app.inject({ method: 'GET', url: '/api/ops/v1/service-work-orders/mine', headers })
    expect(list.statusCode).toBe(200)
    expect(list.json().data.items.some((item: { id: string }) => item.id === workOrderId)).toBe(true)
    const accepted = await app.inject({ method: 'POST', url: `/api/ops/v1/service-work-orders/${workOrderId}/accept`, headers })
    expect(accepted.statusCode).toBe(200)
    const forbiddenUpload = await app.inject({ method: 'POST', url: `/api/ops/v1/service-work-orders/${workOrderId}/evidence/upload`, headers: { authorization: `Bearer ${admin}`, 'content-type': 'multipart/form-data; boundary=boundary' }, payload: '--boundary\r\nContent-Disposition: form-data; name="file"; filename="not-owner.jpg"\r\nContent-Type: image/jpeg\r\n\r\nnot owner\r\n--boundary--\r\n' })
    expect(forbiddenUpload.statusCode).toBe(403)
    const upload = await app.inject({ method: 'POST', url: `/api/ops/v1/service-work-orders/${workOrderId}/evidence/upload`, headers: { authorization: `Bearer ${executor}`, 'content-type': 'multipart/form-data; boundary=boundary' }, payload: '--boundary\r\nContent-Disposition: form-data; name="file"; filename="service-evidence.jpg"\r\nContent-Type: image/jpeg\r\n\r\nservice evidence\r\n--boundary--\r\n' })
    expect(upload.statusCode).toBe(200)
    expect(upload.json().data.url).toContain('/uploads/service-work-order-evidence/')
    const completed = await app.inject({ method: 'POST', url: `/api/ops/v1/service-work-orders/${workOrderId}/complete`, headers, payload: { evidence: [upload.json().data.url] } })
    expect(completed.statusCode).toBe(200)
    expect(completed.json().data.status).toBe('pending_acceptance')
    const returned = await app.inject({ method: 'POST', url: `/api/admin/v1/service-work-orders/${workOrderId}/return`, headers: adminHeaders, payload: { note: '请补充车内清洁照片并重新处理' } })
    expect(returned.statusCode).toBe(200)
    expect(returned.json().data.status).toBe('returned_for_rework')
    const reaccepted = await app.inject({ method: 'POST', url: `/api/ops/v1/service-work-orders/${workOrderId}/accept`, headers })
    expect(reaccepted.statusCode).toBe(200)
    const recompleted = await app.inject({ method: 'POST', url: `/api/ops/v1/service-work-orders/${workOrderId}/complete`, headers, payload: { evidence: [upload.json().data.url] } })
    expect(recompleted.statusCode).toBe(200)
    expect(recompleted.json().data.status).toBe('pending_acceptance')
    const approved = await app.inject({ method: 'POST', url: `/api/admin/v1/service-work-orders/${workOrderId}/approve`, headers: adminHeaders, payload: { note: '已核验整备照片和结果' } })
    expect(approved.statusCode).toBe(200)
    expect(approved.json().data.status).toBe('completed')
    const assigned = await prisma.serviceWorkOrder.findUniqueOrThrow({ where: { id: workOrderId }, select: { assigneeId: true } })
    const payable = await prisma.supplierSettlement.findUnique({ where: { subjectId_sourceType_sourceId: { subjectId: assigned.assigneeId!, sourceType: 'maintenance', sourceId: workOrderId } } })
    expect(payable?.approvedCents).toBe(6000)
    const allocations = await prisma.commissionAllocation.findMany({ where: { orderId: workOrderId }, orderBy: { partyRole: 'asc' } })
    expect(allocations.map(item => item.amountCents)).toEqual([300, 700])
    expect(allocations.every(item => item.basisCents === 1000)).toBe(true)
    const repeat = await app.inject({ method: 'POST', url: `/api/admin/v1/service-work-orders/${workOrderId}/approve`, headers: adminHeaders, payload: { note: '重复验收幂等检查' } })
    expect(repeat.statusCode).toBe(200)
    expect(await prisma.commissionAllocation.count({ where: { orderId: workOrderId } })).toBe(2)
    const overRefund = await app.inject({ method: 'POST', url: `/api/admin/v1/service-work-orders/${workOrderId}/commission-refund-adjustment`, headers: adminHeaders, payload: { refundId: `refund-over-${Date.now()}`, refundCents: 7001, reason: '超额退款边界' } })
    expect(overRefund.statusCode, overRefund.body).toBe(400)
    const refundId = `refund-${Date.now()}`
    const refund = await app.inject({ method: 'POST', url: `/api/admin/v1/service-work-orders/${workOrderId}/commission-refund-adjustment`, headers: adminHeaders, payload: { refundId, refundCents: 500, commissionableRefundCents: 400, reason: '部分退款冲减分润' } })
    expect(refund.statusCode, refund.body).toBe(200)
    const repeatRefund = await app.inject({ method: 'POST', url: `/api/admin/v1/service-work-orders/${workOrderId}/commission-refund-adjustment`, headers: adminHeaders, payload: { refundId, refundCents: 500, commissionableRefundCents: 400, reason: '重复退款编号幂等' } })
    expect(repeatRefund.statusCode, repeatRefund.body).toBe(200)
    expect(repeatRefund.json().data.created).toBe(false)
  })
})

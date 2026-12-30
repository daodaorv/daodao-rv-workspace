import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
import { expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { hashPassword } from '../src/lib/auth.js'

vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))

it.each(['technician', 'partner'] as const)('%s 代录保留每轮结果，验收关联最后一次完工记录', async subjectType => {
  const app = await createApp()
  try {
    await assertIsolatedContractApp(app)
    const store = await app.prisma.store.findFirstOrThrow()
    const phone = '135' + Date.now().toString().slice(-8)
    const role = { id: 20, code: `record_test_${subjectType}`, name: '测试工单登记', type: 'admin' }
    const permission = subjectType === 'partner' ? 'fulfillment.partner.record' : 'fulfillment.repair.record'
    await app.prisma.adminRolePermission.create({ data: { roleCode: role.code, roleName: role.name, permissions: [permission, 'fulfillment.dispatch'] } })
    const staff = await app.prisma.account.create({ data: { phone, passwordHash: await hashPassword('Repair-Test-123'), nickname: '维修登记员', userType: 'staff', roles: [role], staffScope: 'store', staffStores: { create: { storeId: store.id } } } })
    const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Repair-Test-123' } })
    const headers = { authorization: 'Bearer ' + login.json().data.token }
    expect((await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers, payload: { storeId: store.id } })).statusCode).toBe(200)
    const partner = subjectType === 'partner' ? await app.prisma.cooperationPartner.create({ data: { partnerNo: 'partner-' + staff.id, name: '测试服务商', entityType: 'company', entityName: '测试服务商', contactName: '王师傅', contactPhone: phone, status: 'active', createdById: staff.id, updatedById: staff.id } }) : null
    const directory = await app.prisma.serviceExecutorDirectory.create({ data: { name: partner?.name ?? '维修技师', subjectType, partnerId: partner?.id, createdById: staff.id } })
    const order = await app.prisma.serviceWorkOrder.create({ data: { workOrderNo: 'repair-' + staff.id, serviceType: 'repair', executorDirectoryId: directory.id, storeId: store.id, publishedAmountCents: 0, executorAmountCents: 0, requirementSnapshot: {}, createdById: staff.id } })
    const base = `/api/ops/v1/service-work-orders/${order.id}`
    const content = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==', 'base64')
    const upload = await app.inject({ method: 'POST', url: base + '/evidence/upload', headers: { ...headers, 'content-type': 'multipart/form-data; boundary=proof' }, payload: Buffer.concat([Buffer.from('--proof\r\nContent-Disposition: form-data; name="file"; filename="repair.png"\r\nContent-Type: image/png\r\n\r\n'), content, Buffer.from('\r\n--proof--\r\n')]) })
    expect(upload.statusCode, upload.body).toBe(200)
    const complete = (result: string, serviceDocumentNo: string | undefined = partner ? 'SV-1024' : undefined) => app.inject({ method: 'POST', url: base + '/complete', headers, payload: { assetIds: [upload.json().data.id], proxy: { actualWorker: '张师傅', result, serviceDocumentNo } } })
    const validProxy = { actualWorker: '张师傅', result: '更换零件', ...(partner ? { serviceDocumentNo: 'SV-1024' } : {}) }
    for (const payload of [
      { assetIds: [], proxy: validProxy },
      { assetIds: [upload.json().data.id], proxy: { ...validProxy, actualWorker: ' ' } },
      { assetIds: [upload.json().data.id], proxy: { ...validProxy, result: ' ' } }
    ]) {
      const denied = await app.inject({ method: 'POST', url: base + '/complete', headers, payload })
      expect(denied.statusCode, denied.body).toBe(400)
    }
    await app.prisma.staffStoreBinding.delete({ where: { accountId_storeId: { accountId: staff.id, storeId: store.id } } })
    expect((await complete('撤权后的提交')).statusCode).toBe(403)
    expect((await app.prisma.serviceWorkOrder.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('published')
    expect(await app.prisma.adminAuditLog.count({ where: { targetId: order.id, action: 'service_work_order.proxy_complete' } })).toBe(0)
    await app.prisma.staffStoreBinding.create({ data: { accountId: staff.id, storeId: store.id } })
    expect((await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers, payload: { storeId: store.id } })).statusCode).toBe(200)
    if (partner) {
      expect((await complete('更换零件', '')).statusCode).toBe(400)
      const partnerUser = await app.prisma.account.create({ data: { phone: '134' + phone.slice(-8), passwordHash: staff.passwordHash, nickname: '服务商人员', userType: 'customer', roles: [] } })
      const binding = await app.prisma.cooperationPartnerAccountBinding.create({ data: { accountId: partnerUser.id, partnerId: partner.id, createdById: staff.id, updatedById: staff.id } })
      expect((await complete('更换零件')).statusCode).toBe(409)
      expect((await app.prisma.serviceWorkOrder.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('published')
      await app.prisma.cooperationPartnerAccountBinding.update({ where: { id: binding.id }, data: { status: 'inactive' } })
    }
    const attempts = await Promise.all([complete('更换零件'), complete('更换零件')])
    expect(attempts.map(item => item.statusCode).sort()).toEqual([200, 409])
    expect((await app.inject({ method: 'POST', url: base + '/return', headers, payload: { note: '补做复测' } })).statusCode).toBe(200)
    expect((await complete('复测通过')).statusCode).toBe(200)
    const approved = await app.inject({ method: 'POST', url: base + '/approve', headers, payload: { note: '已核验完工资料' } })
    expect(approved.statusCode, approved.body).toBe(200)
    const timeline = await app.inject({ url: base + '/timeline', headers })
    expect(timeline.statusCode, timeline.body).toBe(200)
    await app.prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
    expect((await app.inject({ url: base + '/timeline', headers })).statusCode).toBe(403)
    const records = timeline.json().data.operations.filter((op: { action: string }) => op.action === 'service_work_order.proxy_complete')
    expect(records.map((op: { recording: { result: string } }) => op.recording.result)).toEqual(['更换零件', '复测通过'])
    expect(approved.json().data.acceptanceSnapshot.completionRecordId).toBe(records[1].id)
    if (partner) expect(records[1].recording).toMatchObject({ partnerId: partner.id, serviceDocumentNo: 'SV-1024', actualWorker: '张师傅' })
  } finally { await app.close() }
})

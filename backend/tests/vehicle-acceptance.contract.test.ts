import { vi } from 'vitest'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { randomUUID } from 'node:crypto'
import { unlink } from 'node:fs/promises'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { acceptanceContentHash, emptyAcceptanceContent } from '../src/services/vehicle-acceptance-content.js'
import { acceptanceMediaKind, acceptancePaperKind } from '../src/services/acceptance-media.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = '', opsToken = '', customerToken = '', taskId = '', unassignedTaskId = '', orderId = ''
let originalVehicleStatus = ''
const prefix = `TEST-ACCEPTANCE-${randomUUID()}`
const previousEnabled = process.env.UNIFIED_ACCEPTANCE_ENABLED
async function login(phone: string) {
  const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
  expect(response.statusCode).toBe(200)
  return response.json().data.token as string
}
beforeAll(async () => {
  process.env.UNIFIED_ACCEPTANCE_ENABLED = 'true'
  app = await createApp()
  adminToken = await login('13900000000'); opsToken = await login('13700000000'); customerToken = await login('13800000000')
  const customer = await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
  const ops = await prisma.account.findUniqueOrThrow({ where: { phone: '13700000000' } })
  originalVehicleStatus = (await prisma.vehicle.findUniqueOrThrow({ where: { id: 'vehicle_001' } })).status
  const order = await prisma.order.create({ data: { orderNo: prefix, accountId: customer.id, vehicleId: 'vehicle_001', pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_001', pickupTime: new Date(), returnTime: new Date(Date.now() + 86400000), status: 'ready', totalAmount: 0, actualAmount: 0, contactName: '测试验收', contactPhone: '13800000000' } })
  orderId = order.id
  await prisma.order.update({ where: { id: orderId }, data: { pricingSnapshot: { guarantees: { vehicleDepositCents: 1000000, violationDepositCents: 500000 } } } })
  await prisma.orderGuaranteeLedger.createMany({ data: [
    { guaranteeNo: `${prefix}-G1`, orderId, orderNo: prefix, accountId: customer.id, guaranteeType: 'rental_deposit', status: 'frozen', amount: 1000000, frozenAmount: 1000000, reason: '验收测试保证金' },
    { guaranteeNo: `${prefix}-G2`, orderId, orderNo: prefix, accountId: customer.id, guaranteeType: 'violation_deposit', status: 'frozen', amount: 500000, frozenAmount: 500000, reason: '验收测试保证金' }
  ] })
  const guarantees = await prisma.orderGuaranteeLedger.findMany({ where: { orderId } })
  await prisma.businessOnlinePayment.createMany({ data: guarantees.map((item) => ({ paymentNo: `${prefix}-${item.guaranteeType}`, businessType: 'order_guarantee', businessId: item.id, accountId: customer.id, provider: 'wechat', amount: item.amount, status: 'success' })) })
  await prisma.electronicContract.create({ data: { businessType: 'rental', businessId: orderId, accountId: customer.id, storeId: 'store_hz_001', templateId: 'rental-pdf-v1', version: 1, title: '验收测试租赁主合同', html: '{}', contentHash: `${prefix}-contract`, signers: [], status: 'signed', createdBy: ops.id } })
  const task = await prisma.fulfillmentTask.create({ data: { taskNo: `${prefix}-1`, orderId, taskType: 'pickup', status: 'pending', assigneeId: ops.id } })
  taskId = task.id
  const other = await prisma.fulfillmentTask.create({ data: { taskNo: `${prefix}-2`, orderId, taskType: 'pickup', status: 'pending' } })
  unassignedTaskId = other.id
})
afterAll(async () => {
  if (previousEnabled === undefined) delete process.env.UNIFIED_ACCEPTANCE_ENABLED
  else process.env.UNIFIED_ACCEPTANCE_ENABLED = previousEnabled
  if (taskId || unassignedTaskId) {
    const ids = (await prisma.fulfillmentTask.findMany({ where: { orderId }, select: { id: true } })).map(task => task.id)
    const mediaKinds = ids.flatMap(id => [acceptanceMediaKind(id), acceptancePaperKind(id)])
    const uploaded = await prisma.fileAsset.findMany({ where: { kind: { in: mediaKinds } } })
    for (const asset of uploaded) if (asset.path !== 'test-only-no-physical-file') await unlink(asset.path).catch(() => undefined)
    await prisma.vehicleAcceptanceSignature.deleteMany({ where: { acceptance: { taskId: { in: ids } } } })
    await prisma.vehicleAcceptancePaper.deleteMany({ where: { acceptance: { taskId: { in: ids } } } })
    await prisma.fileAsset.deleteMany({ where: { kind: { in: mediaKinds } } })
    await prisma.vehicleAcceptanceRevision.deleteMany({ where: { acceptance: { taskId: { in: ids } } } })
    await prisma.vehicleAcceptance.deleteMany({ where: { taskId: { in: ids } } })
    await prisma.fulfillmentTaskLog.deleteMany({ where: { taskId: { in: ids } } })
    await prisma.fulfillmentTaskCompletionResult.deleteMany({ where: { taskId: { in: ids } } })
    await prisma.fulfillmentTask.deleteMany({ where: { id: { in: ids } } })
  }
  if (orderId) {
    await prisma.orderStatusLog.deleteMany({ where: { orderId } })
    await prisma.order.delete({ where: { id: orderId } })
    await prisma.vehicle.update({ where: { id: 'vehicle_001' }, data: { status: originalVehicleStatus } })
  }
  await app?.close(); await prisma.$disconnect()
})
const path = () => `/api/admin/v1/fulfillment/tasks/${taskId}/acceptance`
const headers = () => ({ authorization: `Bearer ${adminToken}` })

describe('订单驱动统一验收草稿', () => {
  it('未显式启用时拒绝使用未验收功能', async () => {
    delete process.env.UNIFIED_ACCEPTANCE_ENABLED
    try { expect((await app.inject({ method: 'GET', url: path(), headers: headers() })).statusCode).toBe(503) }
    finally { process.env.UNIFIED_ACCEPTANCE_ENABLED = 'true' }
  })
  it('从真实任务读取标准模板，身份由后端带入', async () => {
    const response = await app.inject({ method: 'GET', url: path(), headers: headers() })
    expect(response.statusCode).toBe(200)
    expect(response.json().data).toMatchObject({ taskId, orderId, vehicleId: 'vehicle_001', action: 'pickup', record: null, editable: true })
    expect(response.json().data.template.checks).toHaveLength(5)
    expect((await app.inject({method:'PUT',url:`/api/admin/v1/fulfillment/tasks/${taskId}/status`,headers:headers(),payload:{status:'completed'}})).statusCode).toBe(409)
    expect((await app.inject({method:'GET',url:`${path()}/print?format=a4&version=1`,headers:headers()})).statusCode).toBe(409)
  })
  it('登录与执行人权限不可绕过', async () => {
    expect((await app.inject({ method: 'GET', url: path() })).statusCode).toBe(401)
    expect((await app.inject({ method: 'GET', url: path(), headers: { authorization: `Bearer ${customerToken}` } })).statusCode).toBe(403)
    const response = await app.inject({ method: 'GET', url: `/api/ops/v1/tasks/${unassignedTaskId}/acceptance`, headers: { authorization: `Bearer ${opsToken}` } })
    expect(response.statusCode).toBe(404)
  })
  it('保存并跨端读取，重复请求不新增版本，订单状态不变', async () => {
    const payload = { expectedVersion: 0, content: emptyAcceptanceContent() }
    const first = await app.inject({ method: 'PUT', url: path(), headers: headers(), payload })
    expect(first.statusCode, first.body).toBe(200)
    const retry = await app.inject({ method: 'PUT', url: path(), headers: headers(), payload })
    expect(retry.json().data.version).toBe(1)
    const read = await app.inject({ method: 'GET', url: `/api/ops/v1/tasks/${taskId}/acceptance`, headers: { authorization: `Bearer ${opsToken}` } })
    expect(read.json().data.record.content).toEqual(payload.content)
    expect(await prisma.vehicleAcceptanceRevision.count({ where: { acceptanceId: first.json().data.id } })).toBe(1)
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe('ready')
  })
  it('旧版本与并发更新不能覆盖新版本', async () => {
    const content = { ...emptyAcceptanceContent(), mileage: 1200 }
    const stale = await app.inject({ method: 'PUT', url: path(), headers: headers(), payload: { expectedVersion: 0, content } })
    expect(stale.statusCode).toBe(409)
    const results = await Promise.all([1201, 1202].map(mileage => app.inject({ method: 'PUT', url: path(), headers: headers(), payload: { expectedVersion: 1, content: { ...content, mileage } } })))
    expect(results.map(result => result.statusCode).sort()).toEqual([200, 409])
  })
  it('不能夹带订单ID或引用陌生附件', async () => {
    const response = await app.inject({ method: 'PUT', url: path(), headers: headers(), payload: { expectedVersion: 2, content: { ...emptyAcceptanceContent(), orderId: 'wrong-order' } } })
    expect(response.statusCode).toBe(400)
    const photo = await app.inject({ method: 'PUT', url: path(), headers: headers(), payload: { expectedVersion: 2, content: { ...emptyAcceptanceContent(), photos: [{ assetId: 'foreign-photo', position: 'front', remark: '' }] } } })
    expect(photo.statusCode).toBe(403)
  })
  it('订单状态不匹配或任务已结束时拒绝保存', async () => {
    await prisma.order.update({ where: { id: orderId }, data: { status: 'in_use' } })
    expect((await app.inject({ method: 'PUT', url: path(), headers: headers(), payload: { expectedVersion: 2, content: emptyAcceptanceContent() } })).statusCode).toBe(409)
    await prisma.order.update({ where: { id: orderId }, data: { status: 'ready' } })
    await prisma.fulfillmentTask.update({ where: { id: taskId }, data: { status: 'completed' } })
    expect((await app.inject({ method: 'PUT', url: path(), headers: headers(), payload: { expectedVersion: 2, content: emptyAcceptanceContent() } })).statusCode).toBe(409)
  })
  it('冻结内容后双角色签署，防空白、防串角色、防篡改，旧完成接口不能绕过', async () => {
    await prisma.fulfillmentTask.update({ where: { id: taskId }, data: { status: 'pending' } })
    const blocked = await app.inject({ method: 'PUT', url: `/api/admin/v1/fulfillment/tasks/${taskId}/status`, headers: headers(), payload: { status: 'completed' } })
    expect(blocked.statusCode).toBe(409)
    const content = emptyAcceptanceContent()
    content.mileage = 100
    content.conclusion = 'normal'
    content.checks.forEach(item => { item.result = 'normal' })
    for (const position of ['front', 'rear', 'left', 'right', 'interior', 'dashboard'] as const) {
      const asset = await prisma.fileAsset.create({ data: { kind: acceptanceMediaKind(taskId), url: '', path: 'test-only-no-physical-file', filename: 'test.png', mimeType: 'image/png', size: 1 } })
      content.photos.push({ assetId: asset.id, position, remark: '' })
    }
    const saved = await app.inject({ method: 'PUT', url: path(), headers: headers(), payload: { expectedVersion: 2, content } })
    expect(saved.statusCode, saved.body).toBe(200)
    const frozen = await app.inject({ method: 'POST', url: `${path()}/freeze`, headers: headers(), payload: { expectedVersion: 3 } })
    expect(frozen.statusCode, frozen.body).toBe(200)
    const sign = { expectedVersion: 3, contentHash: acceptanceContentHash(content), confirmed: true, strokes: [Array.from({length:20},(_,i)=>({x:i/20,y:(i%3)/3}))] }
    const customerPath = `/api/v1/vehicle-acceptances/${taskId}`
    expect((await app.inject({ method: 'GET', url: customerPath, headers: { authorization: `Bearer ${adminToken}` } })).statusCode).toBe(404)
    expect((await app.inject({ method: 'POST', url: `${path()}/sign`, headers: headers(), payload: { ...sign, strokes: [] } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url: `${path()}/sign`, headers: headers(), payload: { ...sign, contentHash: '0'.repeat(64) } })).statusCode).toBe(409)
    const staff = await app.inject({ method: 'POST', url: `${path()}/sign`, headers: headers(), payload: sign })
    expect(staff.json().data.status).toBe('awaiting_signatures')
    const customer = await app.inject({ method: 'POST', url: `${customerPath}/sign`, headers: { authorization: `Bearer ${customerToken}` }, payload: sign })
    expect(customer.json().data.status).toBe('completed')
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe('in_use')
    expect((await prisma.fulfillmentTask.findUniqueOrThrow({ where: { id: taskId } })).status).toBe('completed')
    expect(await prisma.fulfillmentTask.count({ where: { orderId, taskType: 'return' } })).toBe(1)
    expect((await app.inject({ method: 'POST', url: `${customerPath}/sign`, headers: { authorization: `Bearer ${customerToken}` }, payload: sign })).statusCode).toBe(200)
    expect(await prisma.vehicleAcceptanceSignature.count({ where: { acceptance: { taskId } } })).toBe(2)
    const printed = await app.inject({method:'GET',url:`${path()}/print?format=thermal80&version=3`,headers:headers()})
    expect(printed.statusCode, printed.body).toBe(200)
    expect(printed.json().data.html).toContain('不能替代完整纸质验收单')
    expect((await app.inject({method:'GET',url:`${path()}/print?format=thermal80&version=2`,headers:headers()})).statusCode).toBe(409)
    expect((await app.inject({method:'GET',url:`${path()}/print?format=thermal80&version=3`,headers:{authorization:`Bearer ${customerToken}`}})).statusCode).toBe(403)
    expect(await prisma.fulfillmentTask.count({ where: { orderId, taskType: 'return' } })).toBe(1)
    expect((await app.inject({ method: 'PUT', url: path(), headers: headers(), payload: { expectedVersion: 3, content } })).statusCode).toBe(409)
  })
  it('照片受任务权限保护，拒绝伪图片和跨任务读取', async () => {
    const completedTaskId = taskId
    taskId = unassignedTaskId
    const boundary = 'acceptance-test-boundary'
    function multipart(bytes: Buffer) { return Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="photo.png"\r\nContent-Type: image/png\r\n\r\n`), bytes, Buffer.from(`\r\n--${boundary}--\r\n`)]) }
    const uploadHeaders = { ...headers(), 'content-type': `multipart/form-data; boundary=${boundary}` }
    expect((await app.inject({method:'POST',url:`${path()}/photos`,headers:uploadHeaders,payload:multipart(Buffer.from('not an image'))})).statusCode).toBe(400)
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64')
    const uploaded = await app.inject({method:'POST',url:`${path()}/photos`,headers:uploadHeaders,payload:multipart(png)})
    expect(uploaded.statusCode,uploaded.body).toBe(200)
    const id=uploaded.json().data.id
    expect(uploaded.json().data.url).toBeUndefined()
    expect((await app.inject({method:'GET',url:`${path()}/photos/${id}`})).statusCode).toBe(401)
    expect((await app.inject({method:'GET',url:`/api/admin/v1/fulfillment/tasks/${completedTaskId}/acceptance/photos/${id}`,headers:headers()})).statusCode).toBe(404)
    const read=await app.inject({method:'GET',url:`${path()}/photos/${id}`,headers:headers()})
    expect(read.statusCode).toBe(200)
    expect(read.rawPayload).toEqual(png)
    expect(read.headers['cache-control']).toBe('private, no-store')
    expect((await app.inject({method:'GET',url:`/api/v1/vehicle-acceptances/${taskId}/photos/${id}`,headers:{authorization:`Bearer ${customerToken}`}})).statusCode).toBe(404)
    taskId = completedTaskId
    expect((await app.inject({method:'POST',url:`${path()}/photos`,headers:uploadHeaders,payload:multipart(png)})).statusCode).toBe(409)
  })
  it('还车客户先签、员工后签自动完成订单，重复签署不重复生成整备任务', async () => {
    const task = await prisma.fulfillmentTask.findFirstOrThrow({ where: { orderId, taskType: 'return' } })
    const url = `/api/admin/v1/fulfillment/tasks/${task.id}/acceptance`
    const original = await prisma.vehicleAcceptance.findUniqueOrThrow({ where: { taskId } })
    const content = JSON.parse(JSON.stringify(original.content))
    content.photos = []
    for (const position of ['front', 'rear', 'left', 'right', 'interior', 'dashboard']) {
      const asset = await prisma.fileAsset.create({ data: { kind: acceptanceMediaKind(task.id), url: '', path: 'test-only-no-physical-file', filename: 'return.png', mimeType: 'image/png', size: 1 } })
      content.photos.push({ assetId: asset.id, position, remark: '' })
    }
    expect((await app.inject({ method:'PUT', url, headers:headers(), payload:{expectedVersion:0,content} })).statusCode).toBe(200)
    expect((await app.inject({ method:'POST', url:url+'/freeze', headers:headers(), payload:{expectedVersion:1} })).statusCode).toBe(200)
    const sign = { expectedVersion:1, contentHash:acceptanceContentHash(content), confirmed:true, strokes:[Array.from({length:20},(_,i)=>({x:i/20,y:(i%3)/3}))] }
    const customerHeaders = { authorization:`Bearer ${customerToken}` }
    const customerUrl = `/api/v1/vehicle-acceptances/${task.id}`
    expect((await app.inject({method:'POST',url:customerUrl+'/sign',headers:customerHeaders,payload:sign})).json().data.status).toBe('awaiting_signatures')
    expect((await app.inject({method:'GET',url:customerUrl,headers:customerHeaders})).json().data.signed).toBe(true)
    expect((await prisma.order.findUniqueOrThrow({where:{id:orderId}})).status).toBe('in_use')
    expect((await app.inject({method:'POST',url:customerUrl+'/refuse',headers:customerHeaders,payload:{expectedVersion:1,contentHash:sign.contentHash,reason:'需要更正仪表里程'}})).json().data.status).toBe('disputed')
    expect((await app.inject({method:'POST',url:url+'/sign',headers:headers(),payload:sign})).statusCode).toBe(409)
    expect((await app.inject({method:'POST',url:url+'/reopen',headers:headers(),payload:{expectedVersion:1,reason:'客户异议核实后更正'}})).json().data.version).toBe(2)
    expect(await prisma.vehicleAcceptanceSignature.count({where:{acceptance:{taskId:task.id},version:1}})).toBe(1)
    expect((await app.inject({method:'POST',url:url+'/freeze',headers:headers(),payload:{expectedVersion:2}})).statusCode).toBe(200)
    expect((await app.inject({method:'POST',url:customerUrl+'/sign',headers:customerHeaders,payload:sign})).statusCode).toBe(409)
    sign.expectedVersion=2
    expect((await app.inject({method:'POST',url:customerUrl+'/sign',headers:customerHeaders,payload:sign})).statusCode).toBe(200)
    expect((await app.inject({method:'POST',url:url+'/sign',headers:headers(),payload:sign})).json().data.status).toBe('completed')
    expect((await prisma.order.findUniqueOrThrow({where:{id:orderId}})).status).toBe('completed')
    const taskCount = await prisma.fulfillmentTask.count({where:{orderId}})
    expect((await app.inject({method:'POST',url:url+'/sign',headers:headers(),payload:sign})).statusCode).toBe(200)
    expect(await prisma.fulfillmentTask.count({where:{orderId}})).toBe(taskCount)
    expect(await prisma.fulfillmentTaskCompletionResult.count({where:{taskId:task.id}})).toBe(1)
  })
  it('纸签上传不完成订单，独立复核后与员工线上签名共同完成且不会重复推进', async () => {
    await prisma.order.update({where:{id:orderId},data:{status:'ready'}})
    const ops=await prisma.account.findUniqueOrThrow({where:{phone:'13700000000'}})
    await prisma.fulfillmentTask.update({where:{id:unassignedTaskId},data:{assigneeId:ops.id,status:'pending'}})
    const url=`/api/admin/v1/fulfillment/tasks/${unassignedTaskId}/acceptance`
    const opsUrl=`/api/ops/v1/tasks/${unassignedTaskId}/acceptance`
    const opsHeaders={authorization:`Bearer ${opsToken}`}
    const original=await prisma.vehicleAcceptance.findUniqueOrThrow({where:{taskId}})
    const content=JSON.parse(JSON.stringify(original.content));content.photos=[]
    for(const position of ['front','rear','left','right','interior','dashboard']){
      const asset=await prisma.fileAsset.create({data:{kind:acceptanceMediaKind(unassignedTaskId),url:'',path:'test-only-no-physical-file',filename:'paper-case.png',mimeType:'image/png',size:1}})
      content.photos.push({assetId:asset.id,position,remark:''})
    }
    expect((await app.inject({method:'PUT',url,headers:headers(),payload:{expectedVersion:0,content}})).statusCode).toBe(200)
    expect((await app.inject({method:'POST',url:url+'/freeze',headers:headers(),payload:{expectedVersion:1}})).statusCode).toBe(200)
    const boundary='paper-case-boundary'
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64')
    const bytes=Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="signed.png"\r\nContent-Type: image/png\r\n\r\n`),png,Buffer.from(`\r\n--${boundary}--\r\n`)])
    const uploaded=await app.inject({method:'POST',url:opsUrl+'/paper/photos',headers:{...opsHeaders,'content-type':`multipart/form-data; boundary=${boundary}`},payload:bytes})
    expect(uploaded.statusCode,uploaded.body).toBe(200)
    const assetId=uploaded.json().data.id
    expect((await app.inject({method:'POST',url:opsUrl+'/photos',headers:{...opsHeaders,'content-type':`multipart/form-data; boundary=${boundary}`},payload:bytes})).statusCode).toBe(409)
    const payload={expectedVersion:1,contentHash:acceptanceContentHash(content),roles:['customer'],assetIds:[assetId],signedAt:new Date().toISOString(),originalLocation:'测试门店档案柜01',pageCount:1}
    expect((await app.inject({method:'POST',url:opsUrl+'/paper',headers:opsHeaders,payload:{...payload,pageCount:2}})).statusCode).toBe(400)
    const submitted=await app.inject({method:'POST',url:opsUrl+'/paper',headers:opsHeaders,payload})
    expect(submitted.statusCode,submitted.body).toBe(200)
    const paperId=submitted.json().data.id
    expect((await app.inject({method:'POST',url:opsUrl+'/paper',headers:opsHeaders,payload})).json().data.id).toBe(paperId)
    expect((await prisma.order.findUniqueOrThrow({where:{id:orderId}})).status).toBe('ready')
    const review={approved:true,note:'全部签回资料已核实',checkedAllPages:true,checkedSigners:true,checkedVersion:true,noHandwrittenChanges:true}
    const admin=await prisma.account.findUniqueOrThrow({where:{phone:'13900000000'}})
    await prisma.vehicleAcceptancePaper.update({where:{id:paperId},data:{submittedById:admin.id}})
    expect((await app.inject({method:'POST',url:url+'/paper/'+paperId+'/review',headers:headers(),payload:review})).statusCode).toBe(403)
    await prisma.vehicleAcceptancePaper.update({where:{id:paperId},data:{submittedById:ops.id}})
    expect((await app.inject({method:'POST',url:opsUrl+'/paper/'+paperId+'/review',headers:opsHeaders,payload:review})).statusCode).toBe(403)
    expect((await app.inject({method:'POST',url:url+'/paper/'+paperId+'/review',headers:headers(),payload:{...review,checkedVersion:false}})).statusCode).toBe(400)
    expect((await app.inject({method:'POST',url:url+'/paper/'+paperId+'/review',headers:headers(),payload:review})).statusCode).toBe(200)
    expect((await prisma.order.findUniqueOrThrow({where:{id:orderId}})).status).toBe('ready')
    const customerHeaders={authorization:`Bearer ${customerToken}`}
    const customerUrl=`/api/v1/vehicle-acceptances/${unassignedTaskId}`
    expect((await app.inject({method:'GET',url:customerUrl,headers:customerHeaders})).json().data.paperEvidence[0].id).toBe(paperId)
    expect((await app.inject({method:'GET',url:customerUrl+'/paper/'+paperId+'/photos/'+assetId,headers:customerHeaders})).rawPayload).toEqual(png)
    expect((await app.inject({method:'GET',url:`/api/v1/vehicle-acceptances/${taskId}/paper/${paperId}/photos/${assetId}`,headers:customerHeaders})).statusCode).toBe(404)
    const sign={expectedVersion:1,contentHash:payload.contentHash,confirmed:true,strokes:[Array.from({length:20},(_,i)=>({x:i/20,y:(i%3)/3}))]}
    expect((await app.inject({method:'POST',url:url+'/sign',headers:headers(),payload:sign})).json().data.status).toBe('completed')
    expect((await prisma.order.findUniqueOrThrow({where:{id:orderId}})).status).toBe('in_use')
    const signed=await prisma.vehicleAcceptanceSignature.findMany({where:{acceptance:{taskId:unassignedTaskId}}})
    expect(signed.find(s=>s.role==='customer')).toMatchObject({mode:'paper',paperId,strokes:[]})
    expect(signed.find(s=>s.role==='staff')).toMatchObject({mode:'online',paperId:null})
    const count=await prisma.fulfillmentTask.count({where:{orderId}})
    expect((await app.inject({method:'POST',url:url+'/paper/'+paperId+'/review',headers:headers(),payload:review})).statusCode).toBe(200)
    expect(await prisma.fulfillmentTask.count({where:{orderId}})).toBe(count)
    expect((await app.inject({method:'GET',url:url+'/paper/photos/'+assetId})).statusCode).toBe(401)
  })
})

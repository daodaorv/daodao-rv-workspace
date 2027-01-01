import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { cancelRentalOrder } from '../src/services/rental-order-cancellation-service.js'
import { activateDueHandoffLines, reconcileReturnStores } from '../src/services/handoff-schedule-worker.js'
import { completePlatformHandoff, createPlatformHandoffPlan, reschedulePlatformReturn } from '../src/services/handoff-platform-plan.js'

let app: Awaited<ReturnType<typeof createApp>>
const url = '/api/admin/v1/handoff-services/projects'

it('平台异店订单按交还时刻和项目版本建单，重复执行沿用同一服务单', async () => {
  const db = app.prisma
  const stores = await db.store.findMany({ where: { status: 'active' }, take: 2 })
  expect(stores).toHaveLength(2)
  const account = await db.account.create({data:{phone:'13981111235',passwordHash:'disabled-test-login',nickname:'平台服务单测试客户',userType:'user',roles:[]}})
  // 本场景保留未来跨店订单，避免影响共用种子车的后续排期。
  const vehicle = await db.vehicle.create({ data: {
    id: 'handoff-' + account.id, storeId: stores[0].id, name: '跨店服务计划专车', brand: '测试', model: '测试',
    vehicleType: 'motorhome_c', status: 'available', seats: 4, beds: 2, transmission: 'automatic', fuelType: 'diesel',
    image: '', images: [], features: [], tags: [], businessForms: ['rental']
  } })
  const pickupTime = new Date(Date.now() + 72 * 3_600_000)
  const returnTime = new Date(pickupTime.getTime() + 24 * 3_600_000)
  const order = await db.order.create({data:{
    orderNo:'PLATFORM-HANDOFF-TEST',accountId:account.id,vehicleId:vehicle.id,pickupStoreId:stores[0].id,
    returnStoreId:stores[1].id,pickupTime,returnTime,status:'ready',totalAmount:1000,actualAmount:1000,
    contactName:'测试',contactPhone:'测试联系方式'
  }})
  const defaults = await db.handoffProject.findMany({where:{active:true,code:{startsWith:'system_handoff_'}}})
  expect(defaults.map(p=>p.code).sort()).toEqual([
    'system_handoff_before_pickup_24h','system_handoff_before_pickup_48h','system_handoff_on_occurrence',
    'system_handoff_parking_entry','system_handoff_pickup','system_handoff_return'
  ])
  await db.$transaction(tx => createPlatformHandoffPlan(tx, order))
  await db.$transaction(tx => createPlatformHandoffPlan(tx, order))
  const service = await db.handoffServiceOrder.findUniqueOrThrow({where:{platformOrderId:order.id},include:{lines:true}})
  const lines = service.lines.filter(line => line.projectCode.startsWith('system_handoff_'))
  expect(lines).toHaveLength(4)
  for (const [trigger, hours] of [['before_pickup_48h',48],['before_pickup_24h',24],['pickup',0]] as const) {
    expect(lines).toContainEqual(expect.objectContaining({projectCode:'system_handoff_'+trigger,storeId:stores[0].id,dueAt:new Date(pickupTime.getTime()-hours*3_600_000)}))
  }
  expect(lines).toContainEqual(expect.objectContaining({projectCode:'system_handoff_return',storeId:stores[1].id,dueAt:returnTime}))
  const extended = new Date(returnTime.getTime() + 86_400_000)
  const returnWorker = await db.account.create({data:{phone:'13981111238',passwordHash:'disabled-test-login',nickname:'收车员工',userType:'staff',staffScope:'store',roles:[{id:5,code:'store_operator',name:'门店运营',type:'admin'}],staffStores:{create:{storeId:stores[1].id}}}})
  await db.$transaction(tx => reschedulePlatformReturn(tx, order.id, extended))
  await db.$transaction(tx => reschedulePlatformReturn(tx, order.id, extended))
  const updated = await db.handoffServiceOrder.findUniqueOrThrow({where:{platformOrderId:order.id},include:{lines:true}})
  expect(updated).toMatchObject({plannedReturnAt:extended,version:2})
  expect(await db.notificationMessage.count({where:{recipientAccountId:returnWorker.id,type:'handoff_return_rescheduled',metadata:{path:'$.orderId',equals:service.id}}})).toBe(1)
  expect(updated.lines).toContainEqual(expect.objectContaining({projectCode:'system_handoff_return',dueAt:extended,version:2}))
  expect(updated.lines).toContainEqual(expect.objectContaining({projectCode:'system_handoff_pickup',dueAt:pickupTime,version:1}))
  await db.order.update({where:{id:order.id},data:{returnStoreId:stores[0].id}})
  const storeStaff = { passwordHash:'disabled-test-login', userType:'staff', staffScope:'store', staffStores:{create:{storeId:stores[0].id}} }
  const newWorker = await db.account.create({data:{...storeStaff, phone:'13981111236', nickname:'新店办理员', roles:[{id:5,code:'store_operator',name:'门店运营',type:'admin'}]}})
  const observer = await db.account.create({data:{...storeStaff, phone:'13981111237', nickname:'无办理权限员工', roles:[]}})
  await reconcileReturnStores(db)
  await reconcileReturnStores(db)
  expect(await db.handoffServiceLine.findFirstOrThrow({where:{serviceOrderId:service.id,projectCode:'system_handoff_return'}})).toMatchObject({storeId:stores[0].id,version:3})
  expect(await db.notificationMessage.count({where:{recipientAccountId:returnWorker.id,type:'handoff_return_store_changed',metadata:{path:'$.orderId',equals:service.id}}})).toBe(1)
  const notices = await db.notificationMessage.findMany({where:{recipientAccountId:{in:[newWorker.id,observer.id]},type:'handoff_return_store_changed',metadata:{path:'$.orderId',equals:service.id}},select:{recipientAccountId:true,storeId:true}})
  expect(notices).toEqual([{recipientAccountId:newWorker.id,storeId:stores[0].id}])
  const shortNotice = await db.order.create({data:{orderNo:'PLATFORM-SHORT-NOTICE',accountId:account.id,vehicleId:vehicle.id,
    pickupStoreId:stores[0].id,returnStoreId:stores[1].id,pickupTime:new Date(Date.now()+3600000),returnTime,
    status:'ready',totalAmount:1000,actualAmount:1000,contactName:'测试',contactPhone:'测试联系方式'}})
  await db.$transaction(tx=>createPlatformHandoffPlan(tx,shortNotice))
  await db.$transaction(tx=>createPlatformHandoffPlan(tx,shortNotice))
  const early = await db.handoffServiceLine.findMany({where:{serviceOrder:{platformOrderId:shortNotice.id},projectCode:{in:['system_handoff_before_pickup_48h','system_handoff_before_pickup_24h']}}})
  expect(early).toHaveLength(2)
  for (const line of early) {
    expect(line.status).toBe('pending')
    expect(await db.notificationMessage.count({where:{recipientAccountId:newWorker.id,type:'handoff_service_due',metadata:{path:'$.lineId',equals:line.id}}})).toBe(1)
  }
  const completedAt = new Date()
  await db.handoffServiceLine.update({where:{id:early[0].id},data:{status:'completed',completedAt,executorId:newWorker.id}})
  vi.stubEnv('HANDOFF_SERVICES_ENABLED','false')
  try {
    const revisedReturn = new Date(returnTime.getTime()+3600000)
    await reschedulePlatformReturn(db, order.id, revisedReturn)
    await completePlatformHandoff(db,order.id,'pickup',newWorker.id,completedAt)
    const existingPlanLines = await db.handoffServiceLine.findMany({where:{serviceOrderId:service.id}})
    expect(existingPlanLines).toContainEqual(expect.objectContaining({projectCode:'system_handoff_return',dueAt:revisedReturn}))
    expect(existingPlanLines).toContainEqual(expect.objectContaining({projectCode:'system_handoff_pickup',status:'completed',executorId:newWorker.id}))
    const cancel = () => cancelRentalOrder(db,{orderId:shortNotice.id,actorId:account.id,source:'admin',reason:'确认取消'})
    expect((await cancel()).created).toBe(true)
    expect((await cancel()).created).toBe(false)
    const cancellationNotices = await db.notificationMessage.findMany({where:{type:'handoff_order_cancelled',recipientAccountId:{in:[newWorker.id,returnWorker.id,observer.id]},metadata:{path:'$.orderId',equals:early[0].serviceOrderId}},select:{recipientAccountId:true,storeId:true}})
    expect(cancellationNotices).toHaveLength(2)
    expect(cancellationNotices).toEqual(expect.arrayContaining([{recipientAccountId:newWorker.id,storeId:stores[0].id},{recipientAccountId:returnWorker.id,storeId:stores[1].id}]))
    const cancelledLines = await db.handoffServiceLine.findMany({where:{serviceOrder:{platformOrderId:shortNotice.id}}})
    expect(cancelledLines.find(line=>line.id===early[0].id)).toMatchObject({status:'completed',completedAt,executorId:newWorker.id})
    expect(cancelledLines.filter(line=>line.id!==early[0].id).every(line=>line.status==='cancelled')).toBe(true)
  } finally { vi.stubEnv('HANDOFF_SERVICES_ENABLED','true') }
})
beforeAll(async () => {
  vi.stubEnv('HANDOFF_SERVICES_ENABLED', 'true')
  app = await createApp()
  await assertIsolatedContractApp(app)
})
afterAll(async () => { await app?.close(); vi.unstubAllEnvs() })

async function login(phone: string) {
  const result = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
  expect(result.statusCode, result.body).toBe(200)
  return { authorization: 'Bearer ' + result.json().data.token }
}

it('总部维护双价、旧版本不变，门店账号不能查看双价目录', async () => {
  const headers = await login('13900000000')
  const store = await login('13700000000')
  expect((await app.inject({url, headers: store})).statusCode).toBe(403)
  const code = 'contract_shuttle'
  const preview=(auth:typeof headers)=>app.inject({method:'POST',url:url+'/preview',headers:auth,payload:{externalCents:10000,storeCents:5000,discountBps:3000}})
  expect((await preview(store)).statusCode).toBe(403)
  const before=await app.prisma.handoffFinanceEntry.count()
  expect((await preview(headers)).json().data).toEqual({payerCents:3000,storeCents:3000,platformCents:0})
  expect(await app.prisma.handoffFinanceEntry.count()).toBe(before)
  const item = {name:'接送车', acceptance:'交接签收', unit:'occurrence', externalCents:8000, storeCents:4000}
  const create = () => app.inject({method:'POST',url,headers,payload:{...item,code}})
  const created = await create()
  expect(created.statusCode,created.body).toBe(200)
  expect((await create()).statusCode).toBe(409)
  const update = () => app.inject({method:'PATCH',url:url+'/'+code,headers,payload:{...item,externalCents:9000,expectedVersion:1,active:false}})
  expect((await update()).statusCode).toBe(200)
  expect((await update()).statusCode).toBe(409)
  const list = await app.inject({url,headers})
  expect(list.json().data).toContainEqual(expect.objectContaining({code,active:false,currentVersion:2,revisions:[expect.objectContaining({externalCents:9000})]}))
  expect(await app.prisma.handoffProjectRevision.findUniqueOrThrow({where:{projectCode_version:{projectCode:code,version:1}}})).toMatchObject({externalCents:8000,storeCents:4000})
})

it('仅还车的临时委托按选定版本开单，重复提交不建第二单', async () => {
  const headers = await login('13900000000')
  const code = 'contract_external_return'
  const project = {name:'还车验收', acceptance:'交接签收', unit:'occurrence', externalCents:7500, storeCents:3000}
  await app.prisma.handoffProject.create({data:{code,currentVersion:1,revisions:{create:{...project,trigger:'return',version:1,actorId:'test'}}}})
  const store=await app.prisma.store.findFirstOrThrow({where:{status:'active'}})
  const body={requestKey:'external-return-request-1', externalOrderNo:'LC001',vehiclePlate:'测试A',payer:{type:'temporary',name:'临时委托方',contact:'测试联系方式'},plannedReturnAt:new Date(Date.now() + 86_400_000).toISOString(),lines:[{code,version:1,storeId:store.id}]}
  const submit=(input:object)=>app.inject({method:'POST',url:'/api/admin/v1/handoff-services/orders',headers,payload:input})
  const opened=await submit(body)
  expect(opened.statusCode,opened.body).toBe(200)
  vi.stubEnv('HANDOFF_SERVICES_PAUSE_INTAKE','true')
  try {
    expect((await submit(body)).json().data.id).toBe(opened.json().data.id)
    expect((await submit({...body,requestKey:'paused-intake-new-order'})).statusCode).toBe(409)
  } finally {vi.stubEnv('HANDOFF_SERVICES_PAUSE_INTAKE','false')}
  const {id}=opened.json().data
  expect((await submit(body)).json().data.id).toBe(id)
  expect((await submit({...body,vehiclePlate:'测试B'})).statusCode).toBe(409)
  expect((await app.inject({method:'PATCH',url:url+'/'+code,headers,payload:{...project,storeCents:4500,expectedVersion:1,active:true}})).statusCode).toBe(200)
  expect((await submit({...body,requestKey:'external-return-request-2'})).statusCode).toBe(409)
  const saved=await app.prisma.handoffServiceOrder.findUniqueOrThrow({where:{id},include:{lines:{include:{revision:true}}}})
  const ordersUrl='/api/admin/v1/handoff-services/orders'
  const detail=await app.inject({url:ordersUrl+'/'+id,headers})
  expect(detail.statusCode,detail.body).toBe(200)
  expect(detail.json().data.lines[0].revision).toMatchObject({externalCents:7500,storeCents:3000})
  const list=await app.inject({url:ordersUrl+'?source=external&externalOrderNo=LC001',headers})
  expect(list.json().data.items.map((order:{id:string})=>order.id)).toContain(id)
  expect(saved.plannedPickupAt).toBeNull()
  expect(saved.lines).toHaveLength(1)
  expect(saved.lines[0]).toMatchObject({storeId:store.id,dueAt:new Date(body.plannedReturnAt),revision:{externalCents:7500,storeCents:3000}})
  const deadline = new Date(body.plannedReturnAt)
  const worker = await app.prisma.account.create({data:{phone:'13981111239',passwordHash:'disabled-test-login',nickname:'通知验收',userType:'staff',staffScope:'store',roles:[{id:5,code:'store_operator',name:'门店运营',type:'admin'}],staffStores:{create:{storeId:store.id}}}})
  const readLine = () => app.prisma.handoffServiceLine.findUniqueOrThrow({where:{id:saved.lines[0].id}})
  await activateDueHandoffLines(app.prisma, new Date(deadline.getTime() - 1))
  expect((await readLine()).status).toBe('scheduled')
  await activateDueHandoffLines(app.prisma, deadline)
  await activateDueHandoffLines(app.prisma, deadline)
  expect(await readLine()).toMatchObject({status:'pending',version:2})
  expect(await app.prisma.notificationMessage.count({where:{recipientAccountId:worker.id,type:'handoff_service_due',metadata:{path:'$.lineId',equals:saved.lines[0].id}}})).toBe(1)
  const immediate = {...body,requestKey:'external-immediate-return',plannedReturnAt:new Date(Date.now()-60000).toISOString(),lines:[{code,version:2,storeId:store.id}]}
  const immediateOrder = await submit(immediate)
  expect(immediateOrder.statusCode, immediateOrder.body).toBe(200)
  const immediateId = immediateOrder.json().data.id
  expect((await submit(immediate)).json().data.id).toBe(immediateId)
  expect(await app.prisma.notificationMessage.count({where:{recipientAccountId:worker.id,type:'handoff_service_due',metadata:{path:'$.orderId',equals:immediateId}}})).toBe(1)
})

it('跨店服务单只向门店提供本站任务及门店价', async () => {
  const admin=await login('13900000000')
  const [a,b]=await app.prisma.store.findMany({where:{status:'active'},take:2,orderBy:{id:'asc'}})
  const {hashPassword}=await import('../src/lib/auth.js')
  const employee=await app.prisma.account.create({data:{phone:'13981111234',passwordHash:await hashPassword('Passw0rd!'),nickname:'门店验收',userType:'staff',staffScope:'store',roles:[{id:5,code:'store_operator',name:'门店运营',type:'admin'}],staffStores:{create:{storeId:a.id}}}})
  const headers=await login(employee.phone)
  const workspace=await app.inject({method:'PUT',url:'/api/v1/auth/workspace',headers,payload:{storeId:a.id}})
  expect(workspace.statusCode,workspace.body).toBe(200)
  const codes=['contract_local','contract_remote']
  for(const code of codes){
    expect((await app.inject({method:'POST',url,headers:admin,payload:{code,name:'交接',acceptance:'签收',unit:'occurrence',externalCents:9600,storeCents:4800}})).statusCode).toBe(200)
  }
  const orders='/api/admin/v1/handoff-services/orders'
  const scopedPartner = async (storeId:string) => app.prisma.cooperationPartner.create({
    data:{partnerNo:'handoff-options-'+storeId,name:'门店合作方',entityType:'company',entityName:'测试组织',contactName:'测试人',contactPhone:'13900000001',
      createdById:employee.id,updatedById:employee.id,status:'active',stores:{create:{storeId}}}
  })
  const [localPartner,remotePartner]=await Promise.all([scopedPartner(a.id),scopedPartner(b.id)])
  const options=await app.inject({url:'/api/admin/v1/handoff-services/order-options',headers})
  expect(options.statusCode,options.body).toBe(200)
  expect(options.json().data.stores).toEqual([{id:a.id,name:a.name}])
  expect(options.json().data.partners).toContainEqual({id:localPartner.id,name:localPartner.name})
  expect(options.json().data.partners.map((p:{id:string})=>p.id)).not.toContain(remotePartner.id)
  expect(options.json().data.projects).toContainEqual({code:codes[0],version:1,name:'交接',trigger:'on_demand'})
  const base={requestKey:'cross-store-order-test',externalOrderNo:'CROSS',vehiclePlate:'测试C',payer:{type:'temporary',name:'委托人',contact:'测试联系方式'},lines:codes.map((code,i)=>({code,version:1,storeId:i?b.id:a.id}))}
  const customerHeaders = await login('13800000000')
  const optionsUrl = '/api/ops/v1/handoff-services/order-options'
  expect((await app.inject({url:optionsUrl,headers:customerHeaders})).statusCode).toBe(403)
  const mobileOptions=await app.inject({url:optionsUrl,headers})
  expect(mobileOptions.statusCode,mobileOptions.body).toBe(200)
  expect(mobileOptions.json().data).toEqual(options.json().data)
  const pilotOptions = async () => {
    const response = await app.inject({url:'/api/admin/v1/handoff-services/order-options',headers})
    expect(response.statusCode, response.body).toBe(200)
    return response.json().data
  }
  const emptyOptions = {projects:[],stores:[],partners:[]}
  try {
    vi.stubEnv('HANDOFF_EXTERNAL_PILOT_PARTNER_ID',localPartner.id)
    vi.stubEnv('HANDOFF_EXTERNAL_PILOT_STORE_ID','')
    expect(await pilotOptions()).toEqual(emptyOptions)
    vi.stubEnv('HANDOFF_EXTERNAL_PILOT_STORE_ID',a.id)
    expect(await pilotOptions()).toEqual({...options.json().data,partners:[{id:localPartner.id,name:localPartner.name}]})
    vi.stubEnv('HANDOFF_EXTERNAL_PILOT_PARTNER_ID',remotePartner.id)
    expect(await pilotOptions()).toEqual(emptyOptions)
    vi.stubEnv('HANDOFF_EXTERNAL_PILOT_STORE_ID',b.id)
    expect(await pilotOptions()).toEqual(emptyOptions)
  } finally { vi.unstubAllEnvs() }
  const mobilePayload={...base,requestKey:'mobile-local-order-test',externalOrderNo:'MOBILE',lines:base.lines.slice(0,1)}
  const expectCustomerDenied = async (url: string, payload: object, snapshot: () => Promise<unknown>) => {
    const before = await snapshot()
    const denied = await app.inject({method:'POST',url,headers:customerHeaders,payload})
    expect(denied.statusCode, url).toBe(403)
    expect(await snapshot(), url).toEqual(before)
  }
  const createUrl = '/api/ops/v1/handoff-services/orders'
  await expectCustomerDenied(createUrl, mobilePayload, () => app.prisma.handoffServiceOrder.findMany({
    where:{requestKey:mobilePayload.requestKey},include:{lines:true}
  }))
  const submitMobile=()=>app.inject({method:'POST',url:createUrl,headers,payload:mobilePayload})
  const mobileOrder=await submitMobile()
  expect(mobileOrder.statusCode,mobileOrder.body).toBe(200)
  expect((await submitMobile()).json().data.id).toBe(mobileOrder.json().data.id)
  const wrongPayer=await app.inject({method:'POST',url:orders,headers,payload:{...base,payer:{type:'partner',partnerId:remotePartner.id},lines:base.lines.slice(0,1)}})
  expect(wrongPayer.statusCode,wrongPayer.body).toBe(400)
  const opened=await app.inject({method:'POST',url:orders,headers:admin,payload:base})
  expect(opened.statusCode,opened.body).toBe(200)
  const page=await app.inject({url:orders+'/'+opened.json().data.id,headers})
  expect(page.statusCode,page.body).toBe(200)
  expect(page.json().data.lines).toHaveLength(1)
  expect(page.json().data.lines[0]).toMatchObject({storeId:a.id,revision:{storeCents:4800}})
  expect(page.json().data.lines[0].revision).not.toHaveProperty('externalCents')
  const localLine = page.json().data.lines[0].id
  const extraCode='system_handoff_on_occurrence'
  const catalogItem=await app.inject({method:'PATCH',url:url+'/'+extraCode,headers:admin,payload:{expectedVersion:1,active:true,name:'特殊清洁',acceptance:'现场照片',unit:'occurrence',externalCents:12000,storeCents:6000}})
  expect(catalogItem.statusCode,catalogItem.body).toBe(200)
  const extras='/api/ops/v1/handoff-services/orders/'+opened.json().data.id+'/extra-projects'
  const choices=await app.inject({url:extras,headers})
  expect(choices.statusCode, choices.body).toBe(200)
  expect((await app.inject({ url: extras, headers: customerHeaders })).statusCode).toBe(403)
  expect(choices.json().data).toContainEqual(expect.objectContaining({code:extraCode,storeCents:6000}))
  const orderSnapshot = () => app.prisma.handoffServiceOrder.findUniqueOrThrow({
    where:{id:opened.json().data.id},
    include:{lines:{orderBy:{id:'asc'},include:{discountRequests:true,financeEntries:true}}}
  })
  const extraPayload = {code:extraCode,version:2,requestKey:'special-clean-occurrence-001'}
  await expectCustomerDenied(extras, extraPayload, orderSnapshot)
  const append=()=>app.inject({method:'POST',url:extras,headers,payload:extraPayload})
  const extra=await append()
  expect(extra.statusCode,extra.body).toBe(200)
  expect((await append()).json().data.id).toBe(extra.json().data.id)
  expect((await app.prisma.handoffServiceLine.findUniqueOrThrow({where:{id:extra.json().data.id}})).status).toBe('pending')
  const lineUrl = '/api/ops/v1/handoff-services/lines/'+localLine
  const startPayload = {version:page.json().data.lines[0].version}
  await expectCustomerDenied(lineUrl+'/start', startPayload, orderSnapshot)
  const started = await app.inject({method:'POST',url:lineUrl+'/start',headers,payload:startPayload})
  expect(started.statusCode,started.body).toBe(200)
  const finishPayload = (assetIds:string[]) => ({version:started.json().data.version,note:'现场查验完成',assetIds})
  const finish = (assetIds:string[])=>app.inject({method:'POST',url:lineUrl+'/complete',headers,payload:finishPayload(assetIds)})
  expect((await finish(['unrelated-evidence'])).statusCode).toBe(400)
  const {resolveOssConfig}=await import('../src/services/oss-config-service.js')
  const prefix=(await resolveOssConfig(app.prisma)).pathPrefix
  const asset=await app.prisma.fileAsset.create({data:{kind:'handoff-evidence',filename:'proof.jpg',mimeType:'image/jpeg',size:3,uploadedBy:employee.id,storageProvider:'oss',url:'',path:'',objectKey:[prefix,'private/fulfillment/handoff-'+localLine+'/evidence/proof.jpg'].filter(Boolean).join('/')}})
  await expectCustomerDenied(lineUrl+'/complete', finishPayload([asset.id]), async () => ({
    order:await orderSnapshot(),
    references:await app.prisma.fileAssetReference.findMany({where:{assetId:asset.id}}),
    audits:await app.prisma.adminAuditLog.count({where:{targetId:localLine,action:'handoff.line.complete'}})
  }))
  const completed=await finish([asset.id])
  expect(completed.statusCode,completed.body).toBe(200)
  const replayed=await finish([asset.id])
  expect(replayed.statusCode,replayed.body).toBe(200)
  expect(replayed.json().data).toEqual(completed.json().data)
  expect((await finish(['different-evidence'])).statusCode).toBe(409)
  expect(await app.prisma.adminAuditLog.count({where:{targetId:localLine,action:'handoff.line.complete'}})).toBe(1)
  expect(await app.prisma.fileAssetReference.count({where:{ownerId:localLine,assetId:asset.id,visibility:'private'}})).toBe(1)
  const remoteLine = await app.prisma.handoffServiceLine.findFirstOrThrow({where:{serviceOrderId:opened.json().data.id,storeId:b.id}})
  const mobileDiscountPath='/api/ops/v1/handoff-services/lines/'+localLine+'/discount-requests'
  const discountPayload = {reason:'测试全免后撤回',requestKey:'mobile-discount-withdraw',discountBps:0}
  await expectCustomerDenied(mobileDiscountPath, discountPayload, orderSnapshot)
  const submitted=await app.inject({method:'POST',url:mobileDiscountPath,headers,payload:discountPayload})
  expect(submitted.statusCode,submitted.body).toBe(200)
  const mobileDecision='/api/ops/v1/handoff-services/discount-requests/'+submitted.json().data.id+'/decision'
  expect((await app.inject({method:'POST',url:mobileDecision,headers,payload:{action:'approve',reason:'不能自行批准'}})).statusCode).toBe(403)
  const withdrawn=await app.inject({method:'POST',url:mobileDecision,headers,payload:{action:'withdraw',reason:'更正申请'}})
  expect(withdrawn.statusCode,withdrawn.body).toBe(200)
  const history=await app.inject({url:mobileDiscountPath,headers})
  expect(history.statusCode, history.body).toBe(200)
  expect((await app.inject({ url: mobileDiscountPath, headers: customerHeaders })).statusCode).toBe(403)
  expect(history.json().data).toContainEqual(expect.objectContaining({id:submitted.json().data.id,status:'withdrawn',decisionReason:'更正申请'}))
  expect((await app.prisma.handoffServiceLine.findUniqueOrThrow({where:{id:localLine}})).approvedDiscountBps).toBeNull()
  const apply = (id:string) => app.inject({method:'POST',url:'/api/admin/v1/handoff-services/lines/'+id+'/discount-requests',headers,
    payload:{reason:'临时委托减免',requestKey:'discount-cross-store-001',discountBps:3000}})
  expect((await apply(remoteLine.id)).statusCode).toBe(404)
  const application = await apply(localLine)
  expect(application.statusCode,application.body).toBe(200)
  const pendingUrl='/api/admin/v1/handoff-services/discount-requests/pending'
  expect((await app.inject({url:pendingUrl,headers})).statusCode).toBe(403)
  const queue=await app.inject({url:pendingUrl,headers:admin})
  expect(queue.statusCode,queue.body).toBe(200)
  expect(queue.json().data.items).toContainEqual(expect.objectContaining({id:application.json().data.id,line:expect.objectContaining({store:{name:a.name},serviceOrder:{externalOrderNo:'CROSS'}})}))
  expect(queue.json().data.items.map((r:{id:string})=>r.id)).not.toContain(submitted.json().data.id)
  expect((await apply(localLine)).json().data.id).toBe(application.json().data.id)
  const decision = '/api/admin/v1/handoff-services/discount-requests/'+application.json().data.id+'/decision'
  const approve = {action:'approve',reason:'核实服务情况'}
  expect((await app.inject({method:'POST',url:decision,headers,payload:approve})).statusCode).toBe(403)
  const mobileApproval = await app.inject({
    method: 'POST', url: `/api/ops/v1/handoff-services/discount-requests/${application.json().data.id}/decision`,
    headers: admin, payload: approve
  })
  expect(mobileApproval.statusCode, mobileApproval.body).toBe(200)
  expect(mobileApproval.json().data).toEqual({ id: application.json().data.id, status: 'approved' })
  const reviewer = await app.prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
  expect(reviewer.id).not.toBe(employee.id)
  expect(await app.prisma.handoffDiscountRequest.findUniqueOrThrow({ where: { id: application.json().data.id } }))
    .toMatchObject({ status: 'approved', decidedBy: reviewer.id, decisionReason: approve.reason })
  expect((await app.prisma.handoffServiceLine.findUniqueOrThrow({ where: { id: localLine } })).approvedDiscountBps).toBe(3000)
  for (let retry=0;retry<2;retry++) {
    const reviewed = await app.inject({method:'POST',url:decision,headers:admin,payload:approve})
    expect(reviewed.statusCode,reviewed.body).toBe(200)
  }
  expect((await app.prisma.handoffServiceLine.findUniqueOrThrow({where:{id:localLine}})).approvedDiscountBps).toBe(3000)
  expect(remoteLine.approvedDiscountBps).toBeNull()
  const {accrueHandoffOrder} = await import('../src/services/handoff-finance.js')
  await app.prisma.$transaction(tx=>accrueHandoffOrder(tx,opened.json().data.id))
  const billed = await app.inject({url:orders+'/'+opened.json().data.id,headers})
  const billedLine = billed.json().data.lines.find((line:{id:string})=>line.id===localLine)
  expect(billedLine).toMatchObject({postedStoreCents:2880,revision:{storeCents:4800}})
  expect(billedLine).not.toHaveProperty('financeEntries')
  const remote=await app.inject({method:'POST',url:orders,headers:admin,payload:{...base,requestKey:'other-store-order-test',lines:base.lines.slice(1)}})
  expect(remote.statusCode,remote.body).toBe(200)
  expect((await app.inject({url:orders+'/'+remote.json().data.id,headers})).statusCode).toBe(404)
  const list=await app.inject({url:orders+'?externalOrderNo=CROSS',headers})
  expect(list.json().data.items.map((o:{id:string})=>o.id)).toEqual([opened.json().data.id])
  const filterByNames=(storeName:string,payerName:string)=>app.inject({url:orders+'?'+new URLSearchParams({externalOrderNo:'CROSS',storeName,payerName}),headers})
  const matching=await filterByNames(a.name,'委托')
  expect(matching.json().data.items.map((o:{id:string})=>o.id)).toEqual([opened.json().data.id])
  expect((await filterByNames(b.name,'委托')).json().data.items).toEqual([])
  expect((await filterByNames(a.name,'不存在的付款方')).json().data.items).toEqual([])
})

it('独立查验无需交车：约定时间可改，换车不丢时间，不接受其他行编号',async()=>{
  const headers=await login('13900000000'), code='system_handoff_before_pickup_48h'
  const store=await app.prisma.store.findFirstOrThrow({where:{status:'active'}})
  const project=await app.inject({method:'PATCH',url:url+'/'+code,headers,payload:{expectedVersion:1,active:true,name:'独立查验',acceptance:'查验清单',unit:'occurrence',externalCents:100,storeCents:50}})
  expect(project.statusCode,project.body).toBe(200)
  const orders='/api/admin/v1/handoff-services/orders', agreedAt='2090-05-18T03:00:00Z'
  const created=await app.inject({method:'POST',url:orders,headers,payload:{externalOrderNo:'inspection-only',requestKey:'inspection-only-test-order',vehiclePlate:'临查验',payer:{type:'temporary',name:'测试',contact:'测试'},lines:[{code,version:2,storeId:store.id,agreedAt}]}})
  expect(created.statusCode,created.body).toBe(200)
  const id=created.json().data.id, line=()=>app.prisma.handoffServiceLine.findFirstOrThrow({where:{serviceOrderId:id}})
  const saved=await line();expect(saved).toMatchObject({dueAt:new Date(agreedAt),status:'scheduled'})
  const patch=(version:number,inspectionTimes?:Record<string,string>)=>app.inject({method:'PATCH',url:`${orders}/${id}/schedule`,headers,payload:{version,vehiclePlate:'临查验二',plannedPickupAt:null,plannedReturnAt:null,reason:'调整查验',inspectionTimes}})
  expect((await patch(1)).statusCode).toBe(200)
  expect((await line()).dueAt).toEqual(new Date(agreedAt))
  const later='2090-05-20T03:00:00Z'
  expect((await patch(2,{unknown:later})).statusCode).toBe(400)
  expect((await patch(2,{[saved.id]:later})).statusCode).toBe(200)
  expect((await line()).dueAt).toEqual(new Date(later))
})

it('录入发车后开单只使用已录入的发车项目和价格', async () => {
  const headers = await login('13900000000')
  const code = 'catalog_pickup'
  const payload = {code,name:'发车',acceptance:'验车签收',unit:'vehicle',externalCents:10000,storeCents:3000}
  const saved = await app.inject({method:'POST',url,headers,payload})
  expect(saved.statusCode,saved.body).toBe(200)
  expect(saved.json().data.revisions[0]).toMatchObject({trigger:'pickup',externalCents:10000,storeCents:3000})
  const catalog = await app.inject({url,headers})
  expect(catalog.json().data.map((p:{code:string})=>p.code)).not.toContain('system_handoff_pickup')
  const options = await app.inject({url:'/api/admin/v1/handoff-services/order-options',headers})
  expect(options.json().data.projects.filter((p:{trigger:string})=>p.trigger==='pickup'))
    .toEqual([{code,name:'发车',version:1,trigger:'pickup'}])
})

it('交接关闭启动时不注册移动服务路由，开启时逐一注册', async () => {
  const routes = [
    ['GET', 'orders/:id/extra-projects'], ['POST', 'orders/:id/extra-projects'],
    ['POST', 'lines/:id/start'], ['POST', 'lines/:id/evidence/upload'], ['POST', 'lines/:id/complete'],
    ['GET', 'order-options'], ['GET', 'finance/orders'], ['GET', 'orders'], ['GET', 'orders/:id'],
    ['PATCH', 'orders/:id/schedule'], ['POST', 'orders/:id/cancel'], ['POST', 'orders'],
    ['GET', 'orders/:id/parking-projects'], ['GET', 'orders/:id/parking'], ['GET', 'parking/:id/quote'],
    ['POST', 'orders/:id/parking-entry'], ['POST', 'parking/:id/exit'], ['GET', 'orders/:id/finance'],
    ['POST', 'lines/:id/finance-movements'], ['GET', 'finance/export'], ['GET', 'discount-requests/pending'],
    ['GET', 'lines/:id/discount-requests'], ['POST', 'lines/:id/discount-requests'], ['POST', 'discount-requests/:id/decision']
  ] as const
  await app.ready()
  vi.stubEnv('HANDOFF_SERVICES_ENABLED', 'false')
  try {
    const disabled = await createApp()
    try {
      await disabled.ready()
      expect(disabled.hasRoute({ method: 'GET', url: '/api/ops/v1/finance/refunds' })).toBe(true)
      for (const [method, path] of routes) {
        const route = { method, url: `/api/ops/v1/handoff-services/${path}` }
        expect(app.hasRoute(route), `${method} ${path} 开启`).toBe(true)
        expect(disabled.hasRoute(route), `${method} ${path} 关闭`).toBe(false)
      }
    } finally {
      await disabled.close()
    }
  } finally {
    vi.stubEnv('HANDOFF_SERVICES_ENABLED', 'true')
  }
})

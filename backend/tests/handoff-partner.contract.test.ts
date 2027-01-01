import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
import { rebindChangedRentalCommission } from '../src/services/rental-vehicle-change-commission.js'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { hashPassword } from '../src/lib/auth.js'
import { accrueHandoffOrder } from '../src/services/handoff-finance.js'

let app: Awaited<ReturnType<typeof createApp>>
const base = '/api/v1/handoff-services/partner'
const accountIds: string[] = []
const partnerIds: string[] = []
const projectCodes: string[] = []
const vehicleIds: string[] = []
beforeAll(async () => {
  vi.stubEnv('COOPERATION_MANAGEMENT_ENABLED', 'false')
  vi.stubEnv('HANDOFF_SERVICES_ENABLED', 'true')
  app = await createApp()
  await assertIsolatedContractApp(app)
})
afterAll(async () => {
  try {
    if (!app || !accountIds.length) return
    await app.prisma.$transaction(async (tx) => {
      const createdByFixture = { in: accountIds }
      const serviceOrders = await tx.handoffServiceOrder.findMany({
        where: { creatorId: createdByFixture },
        select: { id: true }
      })
      const serviceOrderId = { in: serviceOrders.map(order => order.id) }
      const line = { serviceOrderId }
      await tx.handoffFinanceEntry.deleteMany({ where: { line } })
      await tx.handoffDiscountRequest.deleteMany({ where: { line } })
      await tx.handoffParkingInterval.deleteMany({ where: { serviceOrderId } })
      await tx.vehicleLock.deleteMany({ where: { orderNo: { in: serviceOrders.map(order => `HANDOFF:${order.id}`) } } })
      await tx.handoffServiceLine.deleteMany({ where: line })
      await tx.handoffServiceOrder.deleteMany({ where: { id: serviceOrderId } })
      await tx.handoffProjectRevision.deleteMany({ where: { projectCode: { in: projectCodes } } })
      await tx.handoffProject.deleteMany({ where: { code: { in: projectCodes } } })
      await tx.order.deleteMany({ where: { accountId: createdByFixture } })
      await tx.vehicle.deleteMany({ where: { id: { in: vehicleIds } } })
      await tx.fileAsset.deleteMany({ where: { uploadedBy: createdByFixture } })
      await tx.handoffPayerDiscount.deleteMany({ where: { partnerId: { in: partnerIds } } })
      await tx.cooperationPartnerStore.deleteMany({ where: { partnerId: { in: partnerIds } } })
      await tx.cooperationPartner.deleteMany({ where: { id: { in: partnerIds } } })
      await tx.account.deleteMany({ where: { id: createdByFixture } })
    })
  } finally {
    try {
      await app?.close()
    } finally {
      vi.unstubAllEnvs()
    }
  }
})

it('合作方独立登录并按项目委托，只能看到自己的单和对外价，解除绑定后立即失效', async () => {
  const password = 'TestHandoff1!'
  const passwordHash = await hashPassword(password)
  const [store, otherStore] = await app.prisma.store.findMany({ where: { status: 'active' }, take: 2 })
  async function fixture(phone: string) {
    const account = await app.prisma.account.create({data:{phone,passwordHash,nickname:'委托人',userType:'customer',roles:[]}})
    accountIds.push(account.id)
    const partner = await app.prisma.cooperationPartner.create({data:{
      name:'委托方',partnerNo:phone,entityType:'company',entityName:'测试公司',contactName:'代办',contactPhone:phone,
      createdById:account.id,updatedById:account.id,status:'active',stores:{create:{storeId:store.id}},
      accountBindings:{create:{accountId:account.id,createdById:account.id,updatedById:account.id}}
    }})
    partnerIds.push(partner.id)
    const login = await app.inject({method:'POST',url:base+'/login',payload:{phone,password}})
    expect(login.statusCode,login.body).toBe(200)
    return {account,partner,headers:{authorization:'Bearer '+login.json().data.accessToken}}
  }
  const own = await fixture('13900015001')
  const other = await fixture('13900015002')
  const login = await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{phone:own.account.phone,password}})
  expect(login.json().data.user.permissions).toContain('handoff.orders.self')
  const deniedEdit = await app.inject({method:'PATCH',url:'/api/admin/v1/handoff-services/projects/test',
    headers:{authorization:'Bearer '+login.json().data.token},payload:{active:false,expectedVersion:1}})
  expect(deniedEdit.statusCode).toBe(403)
  const session = await app.inject({method:'POST',url:base+'/session',headers:{authorization:'Bearer '+login.json().data.token}})
  expect(session.statusCode,session.body).toBe(200)
  own.headers.authorization='Bearer '+session.json().data.accessToken
  const vehicle = await app.prisma.vehicle.findFirstOrThrow()
  const attributedVehicle = await app.prisma.vehicle.create({ data: { id: 'partner-attributed-vehicle', storeId: vehicle.storeId,
    vehicleType: vehicle.vehicleType, businessForms: ['rental'], brandModelProfileId: vehicle.brandModelProfileId,
    licensePlate: '归A10001', name: '归属期间车辆甲', brand: vehicle.brand, model: vehicle.model, status: 'available',
    seats: vehicle.seats, beds: vehicle.beds, transmission: vehicle.transmission, fuelType: vehicle.fuelType,
    image: vehicle.image, images: vehicle.images as object, features: vehicle.features as object, tags: vehicle.tags as object,
    sourceType: 'partner', sourceOwnerId: own.partner.id } })
  vehicleIds.push(attributedVehicle.id)
  for (const [index, source] of [own, other, own].entries()) {
    await app.prisma.order.create({data:{orderNo:`PARTNER-PORTAL-RENTAL-${index}`,vehicleId:vehicle.id,accountId:other.account.id,
      pickupStoreId:store.id,returnStoreId:otherStore.id,pickupTime:new Date(),returnTime:new Date(Date.now()+86400000),
      status:'ready',totalAmount:1000,actualAmount:1000,contactName:'测试',contactPhone:'不可见',
      attributionSnapshot: { partners: [{ partnerId: source.partner.id, relationRole: 'vehicle_source' }], ...(source === own ? { rentalFulfillmentSegments: [
        { vehicleId: attributedVehicle.id, sourceType: 'partner', partyId: own.partner.id, role: 'vehicle_source', startedAt: new Date().toISOString() }
      ] } : {}) } }})
  }
  // Each order matches exactly one predicate. Both partners use the same current vehicle.
  for (const source of [own, other]) {
    const segment = { vehicleId: source === own ? attributedVehicle.id : vehicle.id, sourceType: 'partner', partyId: source.partner.id }
    const outside = { vehicleId: vehicle.id, sourceType: 'platform', role: 'vehicle_source' }
    const snapshots = {
      source: { resourceType: 'vehicle', resourceId: attributedVehicle.id, rentalSource: { sourceType: 'partner', sourceOwnerId: source.partner.id } },
      middle: { rentalFulfillmentSegments: [outside, { ...segment, role: 'vehicle_source' }, outside] },
      floor: { rentalFulfillmentSegments: [{ ...segment, role: 'vehicle_source_floor' }] }
    }
    for (const [kind, attributionSnapshot] of Object.entries(snapshots)) {
      await app.prisma.order.create({ data: { orderNo: 'PERIOD-' + (source === own ? 'A-' : 'B-') + kind,
        vehicleId: attributedVehicle.id, accountId: other.account.id, pickupStoreId: store.id, returnStoreId: otherStore.id,
        pickupTime: new Date(), returnTime: new Date(Date.now() + 86400000), status: 'ready', totalAmount: 1000,
        actualAmount: 1000, contactName: '测试', contactPhone: '不可见', attributionSnapshot } })
    }
  }
  // Without commission rebinding a pre-pickup swap retains the original partners snapshot.
  vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'false')
  await app.prisma.$transaction(async tx => {
    const before = await tx.order.findUniqueOrThrow({ where: { orderNo: 'PARTNER-PORTAL-RENTAL-1' } })
    const after = await tx.order.update({ where: { id: before.id }, data: {
      vehicleId: attributedVehicle.id, ...await rebindChangedRentalCommission(tx, before, attributedVehicle.id, 1000)
    } })
    expect(after.attributionSnapshot).toEqual(before.attributionSnapshot)
  })
  const partnerVehicleData = { storeId: vehicle.storeId,
    vehicleType: vehicle.vehicleType, businessForms: ['rental'], brandModelProfileId: vehicle.brandModelProfileId,
    brand: vehicle.brand, model: vehicle.model, status: 'available',
    seats: vehicle.seats, beds: vehicle.beds, transmission: vehicle.transmission, fuelType: vehicle.fuelType,
    image: vehicle.image, images: vehicle.images as object, features: vehicle.features as object, tags: vehicle.tags as object,
    sourceType: 'partner', sourceOwnerId: own.partner.id }
  const replacement = await app.prisma.vehicle.create({ data: {
    ...partnerVehicleData, id: 'partner-replacement-vehicle', licensePlate: '归A10002', name: '同方改派车辆乙'
  } })
  vehicleIds.push(replacement.id)
  const rentals = (headers:typeof own.headers) => app.inject({url:base+'/vehicle-orders',headers})
  const result = await rentals(own.headers)
  expect(result.json().data.items.map((item: { orderNo: string }) => item.orderNo).sort()).toEqual(['PARTNER-PORTAL-RENTAL-0', 'PARTNER-PORTAL-RENTAL-2', 'PERIOD-A-floor', 'PERIOD-A-middle', 'PERIOD-A-source'])
  expect(result.json().data.items.find((item: { orderNo: string }) => item.orderNo === 'PARTNER-PORTAL-RENTAL-0').vehicle)
    .toEqual({ name: attributedVehicle.name, licensePlate: attributedVehicle.licensePlate })
  expect(result.json().data.items.find((item: { orderNo: string }) => item.orderNo === 'PERIOD-A-source').vehicle)
    .toEqual({ name: attributedVehicle.name, licensePlate: attributedVehicle.licensePlate })
  expect(result.body).not.toContain(vehicle.licensePlate)
  expect(result.body).not.toContain('contactPhone')
  const sameOwner = await app.prisma.order.findUniqueOrThrow({ where: { orderNo: 'PERIOD-A-source' } })
  await app.prisma.order.update({ where: { id: sameOwner.id }, data: { vehicleId: replacement.id,
    ...await rebindChangedRentalCommission(app.prisma, sameOwner, replacement.id, 1000) } })
  const swapped = await rentals(own.headers)
  expect(swapped.json().data.items.find((item: { orderNo: string }) => item.orderNo === sameOwner.orderNo).vehicle)
    .toEqual({ name: '归属期间车辆', licensePlate: null })
  expect(swapped.body).not.toContain(replacement.licensePlate)
  expect(swapped.body).not.toContain(replacement.name)
  const previousOwner = await rentals(other.headers)
  expect(previousOwner.body).not.toContain(attributedVehicle.licensePlate)
  expect(previousOwner.body).not.toContain(attributedVehicle.name)
  expect(previousOwner.json().data.items.map((item: { orderNo: string }) => item.orderNo).sort())
    .toEqual(['PARTNER-PORTAL-RENTAL-1', 'PERIOD-B-floor', 'PERIOD-B-middle', 'PERIOD-B-source'])
  const staff = await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{phone:'13900000000',password:'Passw0rd!'}})
  const configureDiscount = (expectedVersion:number,discountBps:number) => app.inject({
    method:'PUT',url:'/api/admin/v1/handoff-services/payer-discounts/'+own.partner.id,
    headers:{authorization:'Bearer '+staff.json().data.token},payload:{expectedVersion,discountBps}
  })
  const configured = await configureDiscount(0,8000)
  expect(configured.statusCode,configured.body).toBe(200)
  expect((await configureDiscount(0,3000)).statusCode).toBe(409)
  const code = 'partner_pickup'
  await app.prisma.handoffProject.create({data:{code,currentVersion:1,revisions:{create:{name:'发车',acceptance:'签收',version:1,
    unit:'occurrence',trigger:'pickup',externalCents:10000,storeCents:5000,actorId:own.account.id}}}})
  projectCodes.push(code)
  const options = await app.inject({url:base+'/order-options',headers:own.headers})
  expect(options.statusCode,options.body).toBe(200)
  expect(options.json().data.stores).toEqual([{id:store.id,name:store.name}])
  expect(options.json().data.projects).toContainEqual({code,name:'发车',acceptance:'签收',version:1,unit:'occurrence',trigger:'pickup',externalCents:10000})
  const body = {requestKey:'partner-test-request',externalOrderNo:'LC-SH',vehiclePlate:'测试牌',
    plannedPickupAt:'2027-01-01T00:00:00Z',lines:[{code,version:1,storeId:store.id}]}
  const submit = (payload:object) => app.inject({method:'POST',url:base+'/orders',headers:own.headers,payload})
  expect((await submit({...body,payer:{type:'partner',partnerId:other.partner.id}})).statusCode).toBe(400)
  expect((await submit({...body,lines:[{code,version:1,storeId:otherStore.id}]})).statusCode).toBe(400)
  vi.stubEnv('HANDOFF_EXTERNAL_PILOT_PARTNER_ID',other.partner.id)
  expect((await submit(body)).statusCode).toBe(403)
  vi.stubEnv('HANDOFF_EXTERNAL_PILOT_STORE_ID',store.id)
  expect((await submit(body)).statusCode).toBe(403)
  expect((await app.inject({url:base+'/order-options',headers:own.headers})).json().data).toEqual({projects:[],stores:[]})
  expect(await app.prisma.handoffServiceOrder.count({where:{externalOrderNo:body.externalOrderNo}})).toBe(0)
  vi.stubEnv('HANDOFF_EXTERNAL_PILOT_PARTNER_ID',own.partner.id)
  vi.stubEnv('HANDOFF_EXTERNAL_PILOT_STORE_ID',otherStore.id)
  expect((await submit(body)).statusCode).toBe(403)
  vi.stubEnv('HANDOFF_EXTERNAL_PILOT_STORE_ID',store.id)
  // A return-only commission must not synthesize a pickup task or fee.
  const returnCode = 'partner_return_only'
  await app.prisma.handoffProject.create({data:{code:returnCode,currentVersion:1,revisions:{create:{name:'仅收车',acceptance:'签收',version:1,
    unit:'occurrence',trigger:'return',externalCents:7500,storeCents:3000,actorId:own.account.id}}}})
  projectCodes.push(returnCode)
  const plannedReturnAt = '2027-01-02T08:00:00Z'
  const returned = await submit({requestKey:'partner-return-only-test',externalOrderNo:'RETURN-ONLY',vehiclePlate:'测试牌',plannedReturnAt,
    lines:[{code:returnCode,version:1,storeId:store.id}]})
  expect(returned.statusCode,returned.body).toBe(200)
  const returnId = returned.json().data.id
  const persisted = await app.prisma.handoffServiceLine.findMany({where:{serviceOrderId:returnId}})
  expect(persisted).toEqual([expect.objectContaining({projectCode:returnCode,storeId:store.id,dueAt:new Date(plannedReturnAt)})])
  if (process.env.HANDOFF_H5_DIST) {
    const { verifyPartnerH5 } = await import('./helpers/handoff-h5.js')
    const h5Vehicle = await app.prisma.vehicle.create({ data: {
      ...partnerVehicleData, id: 'partner-h5-vehicle', licensePlate: '粤H5TEST', name: '合作方库存占用测试车辆'
    } })
    vehicleIds.push(h5Vehicle.id)
    expect(await app.prisma.order.count({ where: { vehicleId: h5Vehicle.id } })).toBe(0)
    expect(await app.prisma.vehicleLock.count({ where: { vehicleId: h5Vehicle.id } })).toBe(0)
    await verifyPartnerH5(await app.listen({host:'127.0.0.1',port:0}), process.env.HANDOFF_H5_DIST, '13900015001', password)
    const booked=await app.prisma.handoffServiceOrder.findFirstOrThrow({where:{externalOrderNo:'H5-FLEET'}})
    expect(await app.prisma.vehicleLock.count({where:{vehicleId:h5Vehicle.id,orderNo:`HANDOFF:${booked.id}`}})).toBe(1)
    expect(await app.prisma.handoffServiceOrder.count({where:{externalOrderNo:'H5-CONFLICT'}})).toBe(0)
  }
  const inspectedOrder = process.env.HANDOFF_H5_DIST
    ? await app.prisma.handoffServiceOrder.findFirstOrThrow({where:{externalOrderNo:'H5-RETURN-ONLY',payerPartnerId:own.partner.id}})
    : {id:returnId}
  if (process.env.HANDOFF_H5_DIST) {
    expect(await app.prisma.vehicleLock.count({where:{orderNo:`HANDOFF:${inspectedOrder.id}`}})).toBe(0)
    expect(await app.prisma.vehicle.count({where:{licensePlate:'测H5'}})).toBe(0)
  }
  const operator = await app.prisma.account.create({data:{phone:'13900015103',passwordHash,nickname:'收车员',userType:'staff',staffScope:'store',
    roles:[{id:5,code:'store_operator',name:'门店运营',type:'admin'}],staffStores:{create:{storeId:store.id}}}})
  accountIds.push(operator.id)
  const employeeLogin = await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{phone:operator.phone,password}})
  expect(employeeLogin.statusCode).toBe(200)
  const operatorHeaders = {authorization:'Bearer '+employeeLogin.json().data.token}
  expect((await app.inject({method:'PUT',url:'/api/v1/auth/workspace',headers:operatorHeaders,payload:{storeId:store.id}})).statusCode).toBe(200)
  const customerLogin = await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{phone:'13800000000',password:'Passw0rd!'}})
  expect(customerLogin.statusCode).toBe(200)
  const customerHeaders = {authorization:'Bearer '+customerLogin.json().data.token}
  const detailUrl = '/api/ops/v1/handoff-services/orders/'+inspectedOrder.id
  expect((await app.inject({url:detailUrl,headers:customerHeaders})).statusCode).toBe(403)
  const storeView = await app.inject({url:detailUrl,headers:operatorHeaders})
  expect(storeView.statusCode,storeView.body).toBe(200)
  const partnerView = await app.inject({url:base+'/orders/'+inspectedOrder.id,headers:own.headers})
  expect(partnerView.statusCode).toBe(200)
  const [sameLine] = partnerView.json().data.lines
  expect(partnerView.json().data.lines).toHaveLength(1)
  expect(sameLine).toMatchObject({estimatedPayableCents:6000,postedPayableCents:null})
  expect(storeView.json().data.lines).toEqual([expect.objectContaining({id:sameLine.id,storeId:store.id,revision:expect.objectContaining({storeCents:3000})})])
  expect(storeView.json().data.lines[0].revision).not.toHaveProperty('externalCents')
  expect(sameLine.revision).not.toHaveProperty('storeCents')
  const returnBill = await app.inject({url:base+'/orders/'+returnId,headers:own.headers})
  expect(returnBill.json().data.lines).toEqual([expect.objectContaining({id:persisted[0].id,estimatedPayableCents:6000,postedPayableCents:null})])
  expect(await app.prisma.handoffFinanceEntry.count({where:{lineId:persisted[0].id}})).toBe(0)
  const {activateDueHandoffLines}=await import('../src/services/handoff-schedule-worker.js')
  const selected=await app.prisma.handoffServiceLine.findUniqueOrThrow({where:{id:sameLine.id}})
  await activateDueHandoffLines(app.prisma,selected.dueAt!)
  const pending=await app.prisma.handoffServiceLine.findUniqueOrThrow({where:{id:sameLine.id}})
  const linePath='/api/ops/v1/handoff-services/lines/'+sameLine.id
  const started=await app.inject({method:'POST',url:linePath+'/start',headers:operatorHeaders,payload:{version:pending.version}})
  expect(started.statusCode,started.body).toBe(200)
  const {resolveOssConfig}=await import('../src/services/oss-config-service.js')
  const prefix=(await resolveOssConfig(app.prisma)).pathPrefix
  const proof=await app.prisma.fileAsset.create({data:{kind:'handoff-evidence',filename:'proof.jpg',mimeType:'image/jpeg',size:3,uploadedBy:operator.id,storageProvider:'oss',url:'',path:'',objectKey:[prefix,'private/fulfillment/handoff-'+sameLine.id+'/evidence/proof.jpg'].filter(Boolean).join('/')}})
  const missingReceipt=await app.inject({method:'POST',url:linePath+'/complete',headers:operatorHeaders,payload:{version:started.json().data.version,note:'收车验收',assetIds:[proof.id]}})
  expect(missingReceipt.statusCode,missingReceipt.body).toBe(400)
  const video=await app.prisma.fileAsset.create({data:{kind:'handoff-evidence',filename:'video.mp4',mimeType:'video/mp4',size:3,uploadedBy:operator.id,storageProvider:'oss',url:'',path:'',objectKey:[prefix,'private/fulfillment/handoff-'+sameLine.id+'/evidence/video.mp4'].filter(Boolean).join('/')}})
  const videoReceipt=await app.inject({method:'POST',url:linePath+'/complete',headers:operatorHeaders,payload:{version:started.json().data.version,note:'收车验收',assetIds:[video.id],signedReceiptId:video.id}})
  expect(videoReceipt.statusCode,videoReceipt.body).toBe(400)
  const finish=await app.inject({method:'POST',url:linePath+'/complete',headers:operatorHeaders,payload:{version:started.json().data.version,note:'收车验收',assetIds:[proof.id],signedReceiptId:proof.id}})
  expect(finish.statusCode,finish.body).toBe(200)
  await app.prisma.$transaction(tx=>accrueHandoffOrder(tx,inspectedOrder.id))
  const afterPartner=await app.inject({url:base+'/orders/'+inspectedOrder.id,headers:own.headers})
  const afterStore=await app.inject({url:'/api/ops/v1/handoff-services/orders/'+inspectedOrder.id,headers:operatorHeaders})
  const afterFinance=await app.inject({url:'/api/admin/v1/handoff-services/orders/'+inspectedOrder.id+'/finance',headers:{authorization:'Bearer '+staff.json().data.token}})
  expect(afterPartner.json().data.lines[0]).toMatchObject({id:sameLine.id,postedPayableCents:6000})
  expect(afterStore.json().data.lines[0]).toMatchObject({id:sameLine.id,postedStoreCents:3000})
  expect(afterFinance.json().data.lines).toEqual([expect.objectContaining({id:sameLine.id,payerCents:6000,storeCents:3000,platformCents:3000,posted:true})])
  const opened=await submit(body)
  expect(opened.statusCode,opened.body).toBe(200)
  const {id}=opened.json().data
  expect((await submit(body)).json().data.id).toBe(id)
  expect((await configureDiscount(1,0)).statusCode).toBe(200)
  expect(await app.prisma.handoffServiceOrder.findUniqueOrThrow({where:{id}})).toMatchObject({payerPartnerId:own.partner.id,creatorId:own.account.id,payerDiscountBps:8000,discountVersion:1})
  const staffDetail = await app.inject({url:'/api/admin/v1/handoff-services/orders/'+id,headers:{authorization:'Bearer '+staff.json().data.token}})
  expect(staffDetail.json().data).toMatchObject({id, externalOrderNo:body.externalOrderNo})
  const detail=await app.inject({url:base+'/orders/'+id,headers:own.headers})
  expect(detail.json().data.lines[0].revision.externalCents).toBe(10000)
  expect(detail.json().data.lines[0].estimatedPayableCents).toBe(8000)
  expect(detail.json().data.lines[0].postedPayableCents).toBeNull()
  const lineId = detail.json().data.lines[0].id
  await app.prisma.handoffServiceLine.update({where:{id:lineId},data:{status:'completed'}})
  await app.prisma.$transaction(tx=>accrueHandoffOrder(tx,id))
  const readPosted = async () => (await app.inject({url:base+'/orders/'+id,headers:own.headers})).json().data.lines[0]
  expect(await readPosted()).toMatchObject({postedPayableCents:8000})
  await app.prisma.handoffServiceLine.update({where:{id:lineId},data:{approvedDiscountBps:0}})
  await app.prisma.$transaction(tx=>accrueHandoffOrder(tx,id))
  const waived = await readPosted()
  expect(waived.postedPayableCents).toBe(0)
  expect(waived).not.toHaveProperty('financeEntries')
  const parkingCode = 'partner_parking_daily'
  await app.prisma.handoffProject.create({data:{code:parkingCode,currentVersion:1,revisions:{create:{name:'停车',acceptance:'实际出场',version:1,unit:'day',trigger:'parking_entry',externalCents:24000,storeCents:12000,actorId:own.account.id}}}})
  projectCodes.push(parkingCode)
  const parkingLine = await app.prisma.handoffServiceLine.create({data:{serviceOrderId:id,storeId:store.id,projectCode:parkingCode,projectVersion:1,status:'in_progress'}})
  const enteredAt = new Date('2027-01-01T00:00:00Z')
  const interval = await app.prisma.handoffParkingInterval.create({data:{serviceOrderId:id,storeId:store.id,parkingLineId:parkingLine.id,enteredAt,enteredBy:own.account.id,entryKey:'partner-parking-bill',openPlate:'测试牌'}})
  const parkingBill = async () => (await app.inject({url:base+'/orders/'+id,headers:own.headers})).json().data.lines.find((line:{id:string})=>line.id===parkingLine.id)
  expect(await parkingBill()).toMatchObject({estimatedPayableCents:null,postedPayableCents:null})
  const {closeHandoffParking} = await import('../src/services/handoff-parking-exit.js')
  await app.prisma.$transaction(async tx=>{
    await closeHandoffParking(tx,interval.id,{storeId:store.id,actorId:own.account.id,requestKey:'partner-parking-exit',reason:'departure',exitedAt:new Date(enteredAt.getTime()+60000)})
    await accrueHandoffOrder(tx,id)
  })
  const billedParking = await parkingBill()
  expect(billedParking).toMatchObject({revision:{externalCents:24000},parkingSubtotalCents:1000,estimatedPayableCents:800,postedPayableCents:800})
  expect(billedParking.revision).not.toHaveProperty('storeCents')
  expect(detail.json().data.lines[0].revision).not.toHaveProperty('storeCents')
  expect((await app.inject({url:base+'/orders/'+id,headers:other.headers})).statusCode).toBe(404)
  expect((await app.inject({url:base+'/orders',headers:other.headers})).json().data.items).toEqual([])
  await app.prisma.cooperationPartnerAccountBinding.update({where:{accountId:own.account.id},data:{status:'inactive'}})
  expect((await app.inject({url:base+'/orders',headers:own.headers})).statusCode).toBe(403)
  expect((await submit(body)).statusCode).toBe(403)
}, process.env.HANDOFF_H5_DIST ? 90_000 : undefined)

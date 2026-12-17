import { expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { resolveOssConfig } from '../src/services/oss-config-service.js'
import { checkRentalInventory, hasSpecialOfferRentalWindow } from '../src/services/rental-inventory.js'

const scenarios = ['建单','改期','历史纠正','免费停车','计费停车']
it.each(scenarios)('纯发车委托%s在完工后恢复普通和特惠库存且不可重新入场', async scenario => {
  vi.stubEnv('HANDOFF_SERVICES_ENABLED','true')
  const app = await createApp()
  const db = app.prisma
  try {
    const admin = await db.account.findUniqueOrThrow({where:{phone:'13900000000'}})
    const phone = '1398123300' + scenarios.indexOf(scenario)
    const {id:storeId} = await db.store.findFirstOrThrow({where:{status:'active'}})
    const vehicle = await db.vehicle.create({data:{id:phone,storeId,licensePlate:'沪A'+phone.slice(-5),name:'发车测试',brand:'测试',model:'测试',status:'available',businessForms:['rental'],seats:2,beds:1,transmission:'automatic',fuelType:'diesel',image:'',images:[],features:[],tags:[]}})
    const vehicleId = vehicle.id
    const worker = await db.account.create({data:{phone,passwordHash:admin.passwordHash,nickname:'发车验收',userType:'staff',staffScope:'store',roles:[{id:5,code:'store_operator',name:'门店运营',type:'admin'}],staffStores:{create:{storeId}}}})
    const login = async (phone:string) => {
      const res = await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{phone,password:'Passw0rd!'}})
      expect(res.statusCode,res.body).toBe(200)
      return {authorization:'Bearer '+res.json().data.token}
    }
    const headers = await login(admin.phone)
    const url = '/api/admin/v1/handoff-services/orders'
    const now = new Date(), day = 86400000
    const plannedPickupAt = new Date(+now-2*day).toISOString(), inventoryEndAt = new Date(+now-day).toISOString()
    const code = 'pickup_'+phone
    await db.handoffProject.create({data:{code,currentVersion:1,revisions:{create:{version:1,name:'交车',acceptance:'签收',unit:'occurrence',trigger:'pickup',externalCents:0,storeCents:0,actorId:admin.id}}}})
    const schedule = {vehiclePlate:vehicle.licensePlate!,plannedPickupAt,inventoryEndAt}
    const payload = {...schedule,requestKey:'pickup-'+phone,externalOrderNo:phone,payer:{type:'temporary',name:'委托人',contact:'测试'},lines:[{code,version:1,storeId}]}
    if (scenario==='建单') {
      const bad = await app.inject({method:'POST',url,headers,payload:{...payload,plannedReturnAt:inventoryEndAt}})
      expect(bad.statusCode,bad.body).toBe(400)
      expect(await db.handoffServiceOrder.count({where:{requestKey:payload.requestKey}})).toBe(0)
    }
    const created = await app.inject({method:'POST',url,headers,payload})
    expect(created.statusCode,created.body).toBe(200)
    await db.handoffProject.update({where:{code},data:{active:false}})
    const id:string = created.json().data.id
    const lock = await db.vehicleLock.findFirstOrThrow({where:{orderNo:'HANDOFF:'+id,releasedAt:null}})
    if (scenario==='改期') {
      const bad = await app.inject({method:'PATCH',url:url+'/'+id+'/schedule',headers,payload:{...schedule,version:1,plannedReturnAt:inventoryEndAt,reason:'调整发车'}})
      expect(bad.statusCode,bad.body).toBe(400)
      expect(await db.handoffServiceOrder.findUniqueOrThrow({where:{id}})).toMatchObject({version:1,plannedReturnAt:null})
      expect(await db.vehicleLock.findUniqueOrThrow({where:{id:lock.id}})).toEqual(lock)
    }
    const correct = () => app.inject({method:'POST',url:url+'/'+id+'/correct-return',headers,payload:{version:1,reason:'已核实仅发车，无收车约定'}})
    if (scenario==='历史纠正') {
      await db.handoffServiceOrder.update({where:{id},data:{plannedReturnAt:new Date(inventoryEndAt)}})
      expect((await correct()).statusCode).toBe(409)
    }
    const pickupTime = new Date(+now+day), returnTime = new Date(+now+2*day)
    const window = {id:storeId,open:0,close:1440}
    const inventory = async (available:boolean) => {
      expect(await checkRentalInventory(db,{vehicleId,pickupTime,returnTime,pickupStoreId:storeId,returnStoreId:storeId,now})).toMatchObject(available?{available:true}:{reason:'locked'})
      expect(await hasSpecialOfferRentalWindow(db,{vehicleId,pickupMidnight:pickupTime,lastPickupMidnight:pickupTime,rentalDays:1,pickup:window,destinations:[window],turnaroundMinutes:null})).toBe(available)
    }
    await inventory(false)
    const actor = await login(phone)
    await app.inject({method:'PUT',url:'/api/v1/auth/workspace',headers:actor,payload:{storeId}})
    const line = await db.handoffServiceLine.findFirstOrThrow({where:{serviceOrderId:id}})
    const billable = scenario==='计费停车' || scenario==='改期'
    const project = await db.handoffProject.findUniqueOrThrow({where:{code:'system_handoff_parking_entry'}})
    const enter = (key:string) => app.inject({method:'POST',url:url+'/'+id+'/parking-entry',headers:actor,
      payload:{requestKey:key+'-'+phone,billable,...(billable?{project:{code:project.code,version:project.currentVersion}}:{})}})
    let intervalId:string|undefined
    if (scenario.endsWith('停车')) {
      const entry = await enter('first-entry')
      expect(entry.statusCode,entry.body).toBe(200)
      intervalId = entry.json().data.id
      await inventory(false)
    }
    const base = '/api/ops/v1/handoff-services/lines/'+line.id
    const started = await app.inject({method:'POST',url:base+'/start',headers:actor,payload:{version:line.version}})
    expect(started.statusCode,started.body).toBe(200)
    const prefix = (await resolveOssConfig(db)).pathPrefix
    const asset = await db.fileAsset.create({data:{kind:'handoff-evidence',filename:'proof.jpg',mimeType:'image/jpeg',size:3,uploadedBy:worker.id,storageProvider:'oss',url:'',path:'',objectKey:[prefix,'private/fulfillment/handoff-'+line.id+'/evidence/proof.jpg'].filter(Boolean).join('/')}})
    const done = await app.inject({method:'POST',url:base+'/complete',headers:actor,payload:{version:started.json().data.version,note:'已交车',assetIds:[asset.id],signedReceiptId:asset.id}})
    expect(done.statusCode,done.body).toBe(200)
    if (scenario==='历史纠正') {
      await inventory(false)
      const correction = {version:1,reason:'已核实仅发车，无收车约定'}
      expect((await app.inject({method:'POST',url:url+'/'+id+'/correct-return',headers:actor,payload:correction})).statusCode).toBe(404)
      const parking = await db.handoffParkingInterval.create({data:{serviceOrderId:id,storeId,enteredAt:now,enteredBy:worker.id,entryKey:phone}})
      expect((await correct()).statusCode).toBe(409)
      await db.handoffParkingInterval.update({where:{id:parking.id},data:{exitedAt:new Date()}})
      await inventory(false)
      const results = await Promise.all([correct(),correct()])
      expect(results.map(r=>r.statusCode)).toEqual([200,200])
      expect(await db.handoffServiceOrder.findUniqueOrThrow({where:{id}})).toMatchObject({version:2,plannedReturnAt:null})
      expect(await db.adminAuditLog.findMany({where:{targetId:id,action:'handoff.orders.correct_return'}})).toMatchObject([{actorId:admin.id,before:{lockId:lock.id,plannedReturnAt:inventoryEndAt},after:{plannedReturnAt:null,version:2}}])
    }
    await inventory(true)
    if (intervalId) {
      const replay = await enter('first-entry')
      expect(replay.statusCode,replay.body).toBe(200)
      expect(replay.json().data).toMatchObject({id:intervalId,billable,exitReason:'pickup',exitedAt:expect.any(String)})
    }
    const intervals = () => db.handoffParkingInterval.findMany({where:{serviceOrderId:id},orderBy:{id:'asc'}})
    const closed = await intervals()
    expect(closed.every(row=>row.exitedAt && !row.openPlate)).toBe(true)
    const lines = await db.handoffServiceLine.findMany({where:{serviceOrderId:id},orderBy:{id:'asc'}})
    const released = await db.vehicleLock.findUniqueOrThrow({where:{id:lock.id}})
    expect(released.releasedAt).not.toBeNull()
    const denied = await enter('after-release')
    expect(denied.statusCode,denied.body).toBe(409)
    expect(await intervals()).toEqual(closed)
    expect(await db.handoffServiceLine.findMany({where:{serviceOrderId:id},orderBy:{id:'asc'}})).toEqual(lines)
    expect(await db.vehicleLock.findUniqueOrThrow({where:{id:lock.id}})).toEqual(released)
    await inventory(true)
  } finally { await app.close(); vi.unstubAllEnvs() }
})

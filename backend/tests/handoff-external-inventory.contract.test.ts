import {readFileSync} from 'node:fs'
import { expect,it,vi } from 'vitest'
import { createApp } from '../src/app.js'
import { createHandoffExternalOrder } from '../src/services/handoff-external-order.js'
import { isRentalInventoryWindowAvailable } from '../src/services/special-offer-service.js'

it('同车并发外部委托仅一笔占用；包含整备，重放不重复锁车，纯代办车不造库存',async()=>{
  vi.stubEnv('HANDOFF_SERVICES_ENABLED','true')
  const app=await createApp()
  try {
    const db=app.prisma
    const account=await db.account.findFirstOrThrow({where:{phone:'13900000000'}})
    const vehicle=await db.vehicle.findFirstOrThrow({where:{status:'available',businessForms:{array_contains:'rental'},hostingBindings:{none:{}}}})
    const store=await db.store.findFirstOrThrow({where:{status:'active'}})
    const plate='粤A7I9X2', code='external_inventory_prep'
    await db.vehicle.update({where:{id:vehicle.id},data:{licensePlate:plate}})
    await db.handoffProject.create({data:{code,currentVersion:1,revisions:{create:{version:1,name:'整备',acceptance:'验收',unit:'occurrence',trigger:'before_pickup_24h',externalCents:200,storeCents:100,actorId:account.id}}}})
    const start=new Date('2090-05-10T10:00:00Z'), end=new Date('2090-05-12T18:00:00Z')
    const payload={requestKey:'external-inventory-test-1',externalOrderNo:'ext-1',vehiclePlate:plate,payer:{type:'temporary' as const,name:'临时',contact:'测试'},plannedPickupAt:start.toISOString(),plannedReturnAt:end.toISOString(),lines:[{code,version:1,storeId:store.id}]}
    const submit=(body:typeof payload)=>createHandoffExternalOrder(db,account.id,body)
    const bodies=[payload,{...payload,requestKey:'external-inventory-test-2',externalOrderNo:'ext-2'}]
    const results=await Promise.allSettled(bodies.map(submit))
    expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1)
    const losing=results.find(r=>r.status==='rejected'); expect(losing?.reason).toMatchObject({statusCode:409})
    const order=await submit(bodies[results.findIndex(r=>r.status==='fulfilled')])
    const locks=await db.vehicleLock.findMany({where:{orderNo:`HANDOFF:${order.id}`}})
    expect(locks).toHaveLength(1)
    expect(locks[0]).toMatchObject({vehicleId:vehicle.id,startDate:new Date(start.getTime()-86400000),endDate:end})
    expect(await isRentalInventoryWindowAvailable(db,vehicle.id,start,end)).toBe(false)
    // Overriding only the end must not disable automatic pre-pickup coverage.
    const extended=await createHandoffExternalOrder(db,account.id,{...payload,requestKey:'external-end-only',externalOrderNo:'ext-end-only',plannedPickupAt:'2095-05-10T10:00:00Z',plannedReturnAt:'2095-05-12T18:00:00Z',inventoryEndAt:'2095-05-13T18:00:00Z'})
    expect(await db.vehicleLock.findMany({where:{orderNo:`HANDOFF:${extended.id}`}})).toEqual([expect.objectContaining({vehicleId:vehicle.id,startDate:new Date('2095-05-09T10:00:00Z'),endDate:new Date('2095-05-13T18:00:00Z')})])
    const temp=await submit({...payload,vehiclePlate:'纯代办车',requestKey:'external-inventory-test-3'})
    expect(await db.vehicleLock.count({where:{orderNo:`HANDOFF:${temp.id}`}})).toBe(0)
    expect(await db.vehicle.count({where:{licensePlate:'纯代办车'}})).toBe(0)
    const login=await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{phone:'13900000000',password:'Passw0rd!'}})
    expect(login.statusCode,login.body).toBe(200)
    const repair=(from:string,to:string)=>app.inject({method:'POST',url:'/api/admin/v1/service-work-orders',headers:{authorization:`Bearer ${login.json().data.token}`},payload:{serviceType:'repair',vehicleId:vehicle.id,publishedAmountCents:0,executorAmountCents:0,inventoryStartAt:from,inventoryEndAt:to}})
    // External order first: even its pre-pickup prep time is unavailable for repair.
    expect((await repair('2090-05-09T12:00:00Z','2090-05-09T14:00:00Z')).statusCode).toBe(409)
    const other={...payload,requestKey:'external-inventory-cross-4',plannedPickupAt:'2091-06-10T10:00:00Z',plannedReturnAt:'2091-06-12T18:00:00Z'}
    const created=await repair(other.plannedPickupAt,other.plannedReturnAt)
    expect(created.statusCode,created.body).toBe(200)
    await expect(submit(other)).rejects.toMatchObject({statusCode:409})
    const race={...other,requestKey:'external-inventory-cross-5',plannedPickupAt:'2092-06-10T10:00:00Z',plannedReturnAt:'2092-06-12T18:00:00Z'}
    const [external,status]=await Promise.all([submit(race).then(()=>200,(err:{statusCode:number})=>err.statusCode),repair(race.plannedPickupAt,race.plannedReturnAt).then(r=>r.statusCode)])
    expect([external,status].sort()).toEqual([200,409])
    const customerLock=(from:string,to:string)=>app.inject({method:'POST',url:'/api/v1/vehicles/lock',headers:{authorization:`Bearer ${login.json().data.token}`},payload:{vehicleId:vehicle.id,startDate:from,endDate:to}})
    const clientRace={...race,requestKey:'external-inventory-platform-6',plannedPickupAt:'2093-06-10T10:00:00Z',plannedReturnAt:'2093-06-12T18:00:00Z'}
    const publicFirst=await customerLock(clientRace.plannedPickupAt,clientRace.plannedReturnAt)
    expect(publicFirst.statusCode,publicFirst.body).toBe(200)
    await expect(submit(clientRace)).rejects.toMatchObject({statusCode:409})
    expect((await customerLock(start.toISOString(),end.toISOString())).statusCode).toBe(409)
    const cross={...clientRace,requestKey:'external-inventory-platform-7',plannedPickupAt:'2094-06-10T10:00:00Z',plannedReturnAt:'2094-06-12T18:00:00Z'}
    const outcomes=await Promise.all([submit(cross).then(()=>200,(err:{statusCode:number})=>err.statusCode),customerLock(cross.plannedPickupAt,cross.plannedReturnAt).then(r=>r.statusCode)])
    expect(outcomes.sort()).toEqual([200,409])
    const repairWindow=['2097-06-10T10:00:00Z','2097-06-12T18:00:00Z'] as const
    const repairVsBooking=await Promise.all([repair(...repairWindow),customerLock(...repairWindow)])
    expect(repairVsBooking.map(r=>r.statusCode).sort(),repairVsBooking.map(r=>r.body).join(' / ')).toEqual([200,409])
    expect(await db.vehicleLock.count({where:{vehicleId:vehicle.id,releasedAt:null,startDate:new Date(repairWindow[0]),endDate:new Date(repairWindow[1])}})).toBe(1)
    // Exercise both serial orderings independently of which request won the race.
    for (const [first,second,year] of [[repair,customerLock,2087],[customerLock,repair,2088]] as const) {
      const from=`${year}-06-10T10:00:00Z`,to=`${year}-06-12T18:00:00Z`
      const winner=await first(from,to), conflict=await second(from,to)
      expect(winner.statusCode,winner.body).toBe(200)
      expect(conflict.statusCode,conflict.body).toBe(409)
      expect(await db.vehicleLock.count({where:{vehicleId:vehicle.id,releasedAt:null,startDate:{lt:new Date(to)},endDate:{gt:new Date(from)}}})).toBe(1)
    }
    expect(await db.vehicleLock.count({where:{vehicleId:vehicle.id,releasedAt:null,startDate:{lt:new Date(race.plannedReturnAt)},endDate:{gt:new Date(race.plannedPickupAt)}}})).toBe(1)
    const details=()=>app.inject({url:'/api/admin/v1/handoff-services/orders/'+order.id,headers:{authorization:'Bearer '+login.json().data.token}})
    expect((await details()).json().data.canCancel).toBe(true)
    const reschedule=(year:number,version:number,targetPlate=plate)=>app.inject({method:'PATCH',url:`/api/admin/v1/handoff-services/orders/${order.id}/schedule`,headers:{authorization:`Bearer ${login.json().data.token}`},payload:{version,vehiclePlate:targetPlate,plannedPickupAt:`${year}-06-10T10:00:00Z`,plannedReturnAt:`${year}-06-12T18:00:00Z`,reason:'调整交车档期'}})
    const otherStore=await db.store.findFirstOrThrow({where:{id:{not:store.id}}})
    const staff=(phone:string,storeId:string,execute:boolean)=>db.account.create({data:{phone,nickname:'改期通知测试',passwordHash:'disabled-test-login',userType:'staff',staffScope:'store',roles:execute?[{id:5,code:'store_operator',name:'门店运营',type:'admin'}]:[],staffStores:{create:{storeId}}}})
    const worker=await staff('13981111911',store.id,true)
    const observer=await staff('13981111912',store.id,false)
    const outsider=await staff('13981111913',otherStore.id,true)
    const notices=()=>db.notificationMessage.findMany({where:{recipientAccountId:{in:[worker.id,observer.id,outsider.id]},type:'handoff_schedule_changed',metadata:{path:'$.orderId',equals:order.id}},select:{recipientAccountId:true,storeId:true}})
    const conflict=await reschedule(2091,1)
    expect(conflict.statusCode,conflict.body).toBe(409)
    expect(await notices()).toEqual([])
    expect((await db.vehicleLock.findUniqueOrThrow({where:{id:locks[0].id}})).releasedAt).toBeNull()
    expect((await details()).json().data.version).toBe(1)
    const changed=await reschedule(2096,1)
    expect(changed.statusCode,changed.body).toBe(200)
    expect((await reschedule(2097,1)).statusCode).toBe(409)
    expect(await notices()).toEqual([{recipientAccountId:worker.id,storeId:store.id}])
    expect(await db.vehicleLock.findMany({where:{orderNo:`HANDOFF:${order.id}`,releasedAt:null}})).toMatchObject([{startDate:new Date('2096-06-09T10:00:00Z'),endDate:new Date('2096-06-12T18:00:00Z')}])
    const replacement=await db.vehicle.create({data:{id:'external-swap-fixture',storeId:vehicle.storeId,licensePlate:'粤A7I9X3',name:'换车测试',brand:'测试',model:'测试',status:'available',seats:2,beds:1,transmission:'automatic',fuelType:'diesel',image:'',images:[],features:[],tags:[]}})
    const windowStart=new Date('2096-06-09T10:00:00Z'),windowEnd=new Date('2096-06-12T18:00:00Z')
    const blocked=await db.vehicleLock.create({data:{vehicleId:replacement.id,accountId:account.id,orderNo:'SW-swap-test',lockType:'maintenance',startDate:windowStart,endDate:windowEnd,expiresAt:windowEnd}})
    for(const target of [replacement.licensePlate!,'未登记的错误车牌']){
      expect((await reschedule(2096,2,target)).statusCode).toBe(409)
      expect((await details()).json().data).toMatchObject({version:2,vehiclePlate:plate})
      expect(await isRentalInventoryWindowAvailable(db,vehicle.id,windowStart,windowEnd)).toBe(false)
    }
    await db.vehicleLock.update({where:{id:blocked.id},data:{releasedAt:new Date()}})
    const swapped=await reschedule(2096,2,replacement.licensePlate!)
    expect(swapped.statusCode,swapped.body).toBe(200)
    expect((await details()).json().data).toMatchObject({version:3,vehiclePlate:replacement.licensePlate})
    expect(await isRentalInventoryWindowAvailable(db,vehicle.id,windowStart,windowEnd)).toBe(true)
    expect(await isRentalInventoryWindowAvailable(db,replacement.id,windowStart,windowEnd)).toBe(false)
    const cancel=()=>app.inject({method:'POST',url:`/api/admin/v1/handoff-services/orders/${order.id}/cancel`,headers:{authorization:`Bearer ${login.json().data.token}`},payload:{reason:'客户撤销尚未执行的委托'}})
    for(let i=0;i<2;i++){const response=await cancel();expect(response.statusCode,response.body).toBe(200)}
    expect(await db.notificationMessage.findMany({where:{type:'handoff_order_cancelled',recipientAccountId:{in:[worker.id,observer.id,outsider.id]},metadata:{path:'$.orderId',equals:order.id}},select:{recipientAccountId:true,storeId:true}})).toEqual([{recipientAccountId:worker.id,storeId:store.id}])
    expect(await isRentalInventoryWindowAvailable(db,replacement.id,windowStart,windowEnd)).toBe(true)
    expect((await details()).json().data.canCancel).toBe(false)
    expect((await db.vehicleLock.findUniqueOrThrow({where:{id:locks[0].id}})).releasedAt).not.toBeNull()
    expect(await db.handoffServiceLine.count({where:{serviceOrderId:order.id,status:{not:'cancelled'}}})).toBe(0)
    expect(await db.adminAuditLog.count({where:{targetId:order.id,action:'handoff.orders.cancel'}})).toBe(1)
    expect(await isRentalInventoryWindowAvailable(db,vehicle.id,start,end)).toBe(true)
    const inspection=readFileSync(new URL('../../docs/handoff-service-review/rollout-inspection.sql',import.meta.url),'utf8')
    const query=inspection.match(/SELECT orderNo, COUNT\(\*\) AS liveLockCount[^;]+;/)?.[0]
    if (!query) throw new Error('缺少外部单重复占用巡检查询')
    const inspect=()=>db.$queryRawUnsafe<Array<{orderNo:string;liveLockCount:bigint}>>(query)
    const auditNo='HANDOFF:'+order.id
    const auditLock={vehicleId:vehicle.id,accountId:account.id,lockType:'handoff_external',orderNo:auditNo,startDate:start,endDate:end,expiresAt:end}
    await db.vehicleLock.create({data:auditLock})
    await db.vehicleLock.create({data:{...auditLock,expiresAt:new Date(0)}})
    expect((await inspect()).some(row=>row.orderNo===auditNo)).toBe(false)
    await db.vehicleLock.create({data:auditLock})
    expect(await inspect()).toContainEqual({orderNo:auditNo,liveLockCount:2n})
  } finally { await app.close();vi.unstubAllEnvs() }
})

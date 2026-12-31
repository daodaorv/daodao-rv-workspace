import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
import {afterAll,beforeAll,expect,it,vi} from 'vitest'
import {createApp} from '../src/app.js'
import {hashPassword} from '../src/lib/auth.js'
import {syncFulfillmentOrderAfterTaskCompletion} from '../src/services/fulfillment-service.js'

let app: Awaited<ReturnType<typeof createApp>>
const base = '/api/admin/v1/handoff-services'
beforeAll(async () => {
  vi.stubEnv('HANDOFF_SERVICES_ENABLED','true')
  app = await createApp()
  app.addHook('onError', async (_req, _reply, error) => { if ((error.statusCode ?? 500) >= 500) console.error(error) })
  await assertIsolatedContractApp(app)
})
afterAll(async () => {await app?.close(); vi.unstubAllEnvs()})

async function login(phone: string) {
  const reply = await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{phone,password:'Passw0rd!'}})
  expect(reply.statusCode,reply.body).toBe(200)
  return {authorization:'Bearer '+reply.json().data.token}
}

it('入场可现场选双价日租项目、同车只能开启一段；实际交车结束停车，自行离场可重试', async () => {
  const admin = await login('13900000000')
  const [a,b] = await app.prisma.store.findMany({where:{status:'active'},orderBy:{id:'asc'},take:2})
  const worker = await app.prisma.account.create({data:{phone:'13981111888',passwordHash:await hashPassword('Passw0rd!'),nickname:'停车员工',userType:'staff',staffScope:'store',
    roles:[{id:5,code:'store_operator',name:'门店运营',type:'admin'}],staffStores:{create:[{storeId:a.id},{storeId:b.id}]}}})
  const staff = await login(worker.phone)
  const select = async (storeId:string) => {
    const result = await app.inject({method:'PUT',url:'/api/v1/auth/workspace',headers:staff,payload:{storeId}})
    expect(result.statusCode,result.body).toBe(200)
  }
  await select(a.id)
  const parking = {code:'system_handoff_parking_entry',version:2}
  const returnCode = 'return_park_test'
  const item = {name:'停车',acceptance:'车辆确认',unit:'day',externalCents:1000,storeCents:401}
  const rejected = await app.inject({method:'POST',url:base+'/projects',headers:admin,payload:{...item,code:'park_day_test',trigger:'parking_entry'}})
  expect(rejected.statusCode).toBe(400)
  const edit = (unit:string) => app.inject({method:'PATCH',url:base+'/projects/'+parking.code,headers:admin,payload:{...item,unit,expectedVersion:1,active:true}})
  const editUnit = await edit('vehicle')
  expect(editUnit.statusCode).toBe(400)
  expect(editUnit.json().message).toContain('按天')
  expect(await app.prisma.handoffProjectRevision.count({where:{projectCode:parking.code}})).toBe(1)
  const made = await edit('day')
  expect(made.statusCode,made.body).toBe(200)
  await app.prisma.handoffProject.create({data:{code:returnCode,currentVersion:1,revisions:{create:{...item,name:returnCode,unit:'occurrence',trigger:'return',version:1,actorId:'test'}}}})
  const plate = '京A验收'
  const create = () => app.inject({method:'POST',url:base+'/orders',headers:admin,payload:{requestKey:'order-park-test-001',externalOrderNo:'PARK-01',vehiclePlate:plate,payer:{type:'temporary',name:'测试',contact:'12345'},plannedReturnAt:new Date().toISOString(),lines:[{code:returnCode,version:1,storeId:a.id}]}})
  const order = await create()
  expect(order.statusCode,order.body).toBe(200)
  const url = base+'/orders/'+order.json().data.id
  const body = {requestKey:'entry-park-test-01',billable:true,project:parking}
  const enter = (payload:object,headers=staff) => app.inject({method:'POST',url:url+'/parking-entry',headers,payload})
  expect((await enter(body,admin)).statusCode).toBe(403)
  const options = await app.inject({url:url+'/parking-projects',headers:staff})
  expect(options.json().data.projects).toContainEqual({...parking,name:item.name})
  const plan = await app.prisma.staticParkingPlan.create({data:{id:'parking-test-plan',code:'parking-test-plan',vehicleType:'测试房车',months:3,name:'停车',packageFee:100,benefits:[]}})
  const application = await app.prisma.staticParkingApplication.create({data:{id:'parking-application',applicationNo:'T-PARK',accountId:worker.id,planId:plan.id,months:3,totalFee:100,storeId:a.id}})
  const staticVehicle = await app.prisma.staticParkingVehicle.create({data:{applicationId:application.id,licensePlate:plate,vehicleName:'测试',mileage:0,inspectorId:worker.id}})
  expect((await enter(body)).statusCode).toBe(409)
  await app.prisma.staticParkingVehicle.update({where:{id:staticVehicle.id},data:{status:'checked_out',checkedOutAt:new Date()}})
  const opened = await Promise.all([enter(body),enter(body)])
  for (const response of opened) expect(response.statusCode,response.body).toBe(200)
  const interval = opened[0].json().data
  vi.stubEnv('HANDOFF_SERVICES_PAUSE_INTAKE','true')
  expect(opened[1].json().data.id).toBe(interval.id)
  expect(interval).not.toHaveProperty('externalCents')
  expect((await enter({...body,requestKey:'entry-park-test-02'})).statusCode).toBe(409)
  await select(b.id)
  expect((await app.inject({url:base+'/parking/'+interval.id+'/quote',headers:staff})).statusCode).toBe(404)
  expect((await enter(body)).statusCode).toBe(404)
  await select(a.id)
  const enteredAt = new Date(Date.now()-8*3_600_000-10_000)
  await app.prisma.handoffParkingInterval.update({where:{id:interval.id},data:{enteredAt}})
  const quote = await app.inject({url:base+'/parking/'+interval.id+'/quote',headers:admin})
  expect(quote.json().data).toMatchObject({externalCents:500,storeCents:201,exitedAt:null})
  const vehicle = await app.prisma.vehicle.create({data:{id:'handoff-parking-rental-test',name:'租赁测试',storeId:a.id,licensePlate:plate,brand:'测试',model:'测试',sourceType:'self_operated',status:'available',businessForms:['rental'],seats:2,beds:1,transmission:'automatic',fuelType:'diesel',image:'',images:[],features:[],tags:[]}})
  const rental = await app.prisma.order.create({data:{orderNo:'parking-rental-pickup',vehicleId:vehicle.id,pickupStoreId:a.id,returnStoreId:a.id,pickupTime:new Date(),returnTime:new Date(Date.now()+86_400_000),accountId:worker.id,status:'ready',actualAmount:100,totalAmount:100,contactName:'验收',contactPhone:'13800000000',pricingSnapshot:{guarantees:{vehicleDepositCents:0,violationDepositCents:0}}}})
  const delivery = () => app.prisma.$transaction(async tx => {
    const current = await tx.order.findUniqueOrThrow({where:{id:rental.id}})
    return syncFulfillmentOrderAfterTaskCompletion(tx,{id:'confirmed-pickup',taskType:'pickup',handoffStaffId:worker.id,order:current,completedAt:new Date()})
  })
  await expect(delivery()).rejects.toThrow('签署')
  expect((await app.prisma.handoffParkingInterval.findUniqueOrThrow({where:{id:interval.id}})).exitedAt).toBeNull()
  await app.prisma.electronicContract.create({data:{businessType:'rental',businessId:rental.id,accountId:worker.id,storeId:a.id,templateId:'test',version:1,title:'租赁',html:'测试',contentHash:'test',signers:[],status:'signed',createdBy:worker.id}})
  vi.stubEnv('HANDOFF_SERVICES_ENABLED','false')
  try {
    await delivery()
    await delivery()
  } finally { vi.stubEnv('HANDOFF_SERVICES_ENABLED','true') }
  const final = await app.prisma.handoffParkingInterval.findUniqueOrThrow({where:{id:interval.id},include:{parkingLine:true}})
  expect(final).toMatchObject({openPlate:null,exitReason:'pickup',externalCents:500,storeCents:201,exitedBy:worker.id,parkingLine:{status:'completed',version:2}})
  const free = await enter({requestKey:'entry-free-test-001',billable:false})
  expect(free.statusCode,free.body).toBe(200)
  const id = free.json().data.id
  const ops='/api/ops/v1/handoff-services'
  const customer = await login('13800000000')
  const recordsUrl = ops+'/orders/'+order.json().data.id+'/parking'
  expect((await app.inject({url:recordsUrl,headers:customer})).statusCode).toBe(403)
  const mobileRecords=await app.inject({url:recordsUrl,headers:staff})
  expect(mobileRecords.statusCode,mobileRecords.body).toBe(200)
  const mobileFree=mobileRecords.json().data.find((row:{id:string})=>row.id===id)
  expect(mobileFree).toMatchObject({billable:false,storeCents:0,exitedAt:null})
  expect(mobileFree).not.toHaveProperty('externalCents')
  const exitMobile = (staffHeaders: typeof staff) => app.inject({method:'POST',url:ops+'/parking/'+id+'/exit',headers:staffHeaders,payload:{requestKey:'exit-free-test-001',reason:'departure'}})
  const parkingSnapshot = () => app.prisma.handoffParkingInterval.findUniqueOrThrow({where:{id},include:{parkingLine:true}})
  const beforeExit = await parkingSnapshot()
  expect((await exitMobile(customer)).statusCode).toBe(403)
  expect(await parkingSnapshot()).toEqual(beforeExit)
  const mobileExit = await exitMobile(staff)
  expect(mobileExit.statusCode,mobileExit.body).toBe(200)
  const exit = () => app.inject({method:'POST',url:base+'/parking/'+id+'/exit',headers:staff,payload:{requestKey:'exit-free-test-001',reason:'departure'}})
  expect((await exit()).json().data).toMatchObject({storeCents:0,billable:false,exitReason:'departure'})
  expect((await exit()).statusCode).toBe(200)
  expect(await app.prisma.handoffParkingInterval.count({where:{serviceOrderId:order.json().data.id}})).toBe(2)
})

import {afterAll,beforeAll,expect,it,vi} from 'vitest'
import {createApp} from '../src/app.js'
import {accrueHandoffOrder, scanHandoffAccruals} from '../src/services/handoff-finance.js'
import {hashPassword} from '../src/lib/auth.js'

let app: Awaited<ReturnType<typeof createApp>>
const base = '/api/admin/v1/handoff-services'
beforeAll(async () => {vi.stubEnv('HANDOFF_SERVICES_ENABLED','true');app=await createApp()})
afterAll(async () => {await app?.close();vi.unstubAllEnvs()})
async function login(phone:string) {
  const res = await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{phone,password:'Passw0rd!'}})
  expect(res.statusCode,res.body).toBe(200)
  return {authorization:'Bearer '+res.json().data.token}
}

it('完工分账、重试、独立收付款、减免后冲销及按门店导出',async () => {
  const admin = await login('13900000000')
  const [a,b] = await app.prisma.store.findMany({where:{status:'active'},take:2,orderBy:{id:'asc'}})
  const code='finance_line_test'
  await app.prisma.handoffProject.create({data:{code,currentVersion:1,revisions:{create:{version:1,name:'验车项目',acceptance:'查验签收',unit:'occurrence',trigger:'on_demand',externalCents:10000,storeCents:5000,actorId:'admin'}}}})
  const order = await app.prisma.handoffServiceOrder.create({data:{source:'external',creatorId:'test',requestKey:'fixture',requestHash:'f'.repeat(64),vehiclePlate:'财务测试',payerDiscountBps:8000,
    lines:{create:[{storeId:a.id,projectCode:code,projectVersion:1,status:'completed',completedAt:new Date()},{storeId:b.id,projectCode:code,projectVersion:1,occurrence:2,status:'pending'}]}},include:{lines:true}})
  const lineId=order.lines.find(l=>l.storeId===a.id)!.id
  vi.stubEnv('HANDOFF_SERVICES_PAUSE_INTAKE','true')
  const accrue = () => app.prisma.$transaction(tx=>accrueHandoffOrder(tx,order.id))
  await Promise.all([accrue(),accrue()])
  expect(await app.prisma.handoffFinanceEntry.count({where:{lineId}})).toBe(1)
  expect((await app.prisma.handoffFinanceEntry.findFirstOrThrow({where:{lineId,kind:'accrual'}})).snapshot).toMatchObject({currency:'CNY',externalStandard:10000,storeStandard:5000})
  const view = (headers=admin) => app.inject({url:base+'/orders/'+order.id+'/finance',headers})
  const lines=(await view()).json().data.lines
  expect(lines).toContainEqual(expect.objectContaining({id:lineId,payerCents:8000,storeCents:5000,platformCents:3000,posted:true}))
  expect(lines).toContainEqual(expect.objectContaining({storeId:b.id,payerCents:0,posted:false}))
  const move=(kind:string,amountCents:number,headers=admin)=>app.inject({method:'POST',url:base+'/lines/'+lineId+'/finance-movements',headers,payload:{kind,amountCents,reference:'凭据-'+kind,requestKey:'test-handoff-ledger-'+kind}})
  const [received,replayed]=await Promise.all([move('receipt',8000),move('receipt',8000)])
  expect(replayed.statusCode,replayed.body).toBe(200)
  expect(replayed.json().data).toEqual(received.json().data)
  expect(await app.prisma.handoffFinanceEntry.count({where:{lineId,kind:'receipt'}})).toBe(1)
  expect(received.statusCode,received.body).toBe(200)
  expect((await move('receipt',8000)).json().data).toEqual(received.json().data)
  expect((await view()).json().data.lines).toContainEqual(expect.objectContaining({paidCents:0,storeBalanceCents:5000,receivedCents:8000}))
  expect((await move('payout',5000)).statusCode).toBe(200)
  await app.prisma.handoffServiceLine.update({where:{id:lineId},data:{approvedDiscountBps:3000}})
  expect((await scanHandoffAccruals(app.prisma)).failures).toEqual([])
  const adjusted=(await view()).json().data
  expect(adjusted.entries).toContainEqual(expect.objectContaining({kind:'adjustment',payerDelta:-5000,storeDelta:-2000,platformDelta:-3000}))
  expect(adjusted.lines).toContainEqual(expect.objectContaining({id:lineId,payerBalanceCents:-5000,storeBalanceCents:-2000}))
  expect((await move('refund',5001)).statusCode).toBe(409)
  expect((await move('refund',5000)).statusCode).toBe(200)
  expect((await move('recovery',2000)).statusCode).toBe(200)
  expect((await view()).json().data.lines).toContainEqual(expect.objectContaining({id:lineId,payerBalanceCents:0,storeBalanceCents:0}))
  const platform=await app.prisma.handoffServiceOrder.create({data:{source:'platform',creatorId:'test',requestKey:'platform',requestHash:'f'.repeat(64),vehiclePlate:'平台财务测试',lines:{create:{storeId:b.id,projectCode:code,projectVersion:1,status:'completed',completedAt:new Date()}}}})
  await app.prisma.$transaction(tx=>accrueHandoffOrder(tx,platform.id))
  const platformView=await app.inject({url:base+'/orders/'+platform.id+'/finance',headers:admin})
  expect(platformView.json().data.lines[0]).toMatchObject({payerCents:0,platformCents:0,storeCents:5000,fundingCents:5000})
  const account=await app.prisma.account.create({data:{phone:'13981111777',passwordHash:await hashPassword('Passw0rd!'),nickname:'门店财务',userType:'staff',staffScope:'store',roles:[{id:13,code:'store_finance',name:'门店财务',type:'admin'}],staffStores:{create:{storeId:a.id}}}})
  const staff=await login(account.phone)
  await app.inject({method:'PUT',url:'/api/v1/auth/workspace',headers:staff,payload:{storeId:a.id}})
  const storeData=(await view(staff)).json().data
  expect(storeData.lines).toHaveLength(1)
  expect(storeData.lines[0]).not.toHaveProperty('payerCents')
  expect(storeData.entries.map((e:{kind:string})=>e.kind)).not.toContain('receipt')
  expect((await move('receipt',1,staff)).statusCode).toBe(403)
  const exportFile=await app.inject({url:base+'/finance/export?from=2020-01-01T00:00:00Z&to=2099-01-01T00:00:00Z',headers:staff})
  expect(exportFile.statusCode,exportFile.body).toBe(200)
  expect(exportFile.body).toContain('门店应结变动')
  expect(exportFile.body).not.toContain('应收变动')
  expect(exportFile.body).not.toContain(platform.id)
})

it('已记账的历史单不占用扫描批次，新完工行在本批入账', async () => {
  const db = app.prisma
  const store = await db.store.findFirstOrThrow()
  const code = 'scan_batch_test'
  await db.handoffProject.create({data:{code,currentVersion:1,revisions:{create:{
    version:1,name:'扫描测试',acceptance:'完工',unit:'occurrence',trigger:'on_demand',
    externalCents:100,storeCents:80,actorId:'test'
  }}}})
  const ids = Array.from({length:51}, (_, i) => 'scan-test-' + String(i).padStart(2,'0'))
  await db.handoffServiceOrder.createMany({data:ids.map(id => ({
    id,source:'platform',creatorId:'scan-test',requestKey:id,requestHash:'a'.repeat(64),vehiclePlate:'测试'
  }))})
  await db.handoffServiceLine.createMany({data:ids.map(id => ({
    id,serviceOrderId:id,storeId:store.id,projectCode:code,projectVersion:1,status:'completed'
  }))})
  await db.handoffFinanceEntry.createMany({data:ids.slice(0,50).map(id => ({
    lineId:id,kind:'accrual',accrualVersion:1,storeDelta:80,fundingDelta:80
  }))})
  expect(await scanHandoffAccruals(db,'scan-test-')).toEqual({after:undefined,failures:[]})
  expect(await db.handoffFinanceEntry.findFirstOrThrow({where:{lineId:ids[50]}})).toMatchObject({storeDelta:80})
})

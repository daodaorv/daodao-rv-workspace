import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {mkdtempSync} from 'node:fs'
import {unlink} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {randomUUID,randomInt} from 'node:crypto'
import {assertCooperationScriptTarget,cooperationTestBackendOrigin,verifyCooperationBackendIdentity} from './isolated-http-test.lib.mjs'
const require=createRequire(import.meta.url)
const {chromium}=require('../admin-console/node_modules/@playwright/test')
const {PrismaClient}=require('../backend/node_modules/@prisma/client')
const databaseUrl=process.env.TEST_DATABASE_URL
assertCooperationScriptTarget(databaseUrl,process.env.ISOLATED_TEST_TOKEN)
const backendPort=process.env.PORT??'3119'
await verifyCooperationBackendIdentity(databaseUrl,process.env.ISOLATED_TEST_TOKEN,fetch,backendPort)
const password=process.env.COOPERATION_TEST_PASSWORD
if(!password)throw new Error('请设置隔离测试密码COOPERATION_TEST_PASSWORD')
const frontendPort=process.env.ADMIN_CONSOLE_E2E_FRONTEND_PORT??'5180'
if(!/^[1-9]\d{0,4}$/.test(frontendPort)||Number(frontendPort)>65535)throw new Error('隔离前端端口无效')
const api=cooperationTestBackendOrigin(backendPort)+'/api',site=`http://127.0.0.1:${frontendPort}`
const prisma=new PrismaClient({datasources:{db:{url:databaseUrl}}})
const marker='TEST-UI-FIN-'+randomUUID(),partnerId=marker+'-P',ruleId=marker+'-R',serviceId=marker+'-S'
const output=mkdtempSync(path.join(tmpdir(),'rv-finance-ui-'))
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=','base64')
let browser:any,page:any,reviewPage:any,reviewerId=''
const errors:string[]=[]
async function session(phone:string){
  const response=await fetch(api+'/v1/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({phone,password})})
  assert.equal(response.status,200)
  const value=(await response.json()).data
  const profileResponse=await fetch(api+'/v1/users/profile',{headers:{authorization:'Bearer '+value.token}})
  assert.equal(profileResponse.status,200)
  return {token:value.token,refreshToken:value.refreshToken,profile:(await profileResponse.json()).data}
}
async function createPage(auth: { refreshToken: string }) {
  const result = await browser.newPage({ viewport: { width: 1500, height: 1100 } })
  result.on('pageerror', (e: Error) => errors.push(e.message))
  await result.context().addCookies([{ name: 'pc_refresh', value: auth.refreshToken, domain: new URL(api).hostname, path: '/api/v1/auth', httpOnly: true, sameSite: 'Strict' }])
  return result
}
const field=(p:any,label:string)=>p.getByRole('dialog',{name:'合作账单详情',exact:true}).locator('.el-form-item').filter({has:p.locator('.el-form-item__label',{hasText:new RegExp('^'+label.replace(/[()]/g,'\\$&')+'$')})})
async function openFinance(p:any){
  await p.goto(site+'/finance/rental-settlements/reconciliation')
  await p.getByRole('button',{name:'服务费对账与收款凭证',exact:true}).click()
  await p.getByRole('dialog',{name:'服务费对账与收款凭证',exact:true}).getByRole('heading',{name:'合作对账与收款',exact:true}).waitFor()
}
async function openBill(p:any){await openFinance(p);await p.getByRole('row').filter({has:p.getByRole('cell',{name:'浙A财务验收',exact:true})}).getByRole('button',{name:'查看账单',exact:true}).click()}
async function submit(p:any,kind:'receipt'|'waiver',amount:string){
  const detail=p.getByRole('dialog',{name:'合作账单详情',exact:true})
  if(kind==='waiver')await detail.locator('label.el-radio').filter({hasText:'申请减免'}).click()
  await field(p,'金额（元）').locator('input').fill(amount)
  await field(p,'说明及核验依据').locator('textarea').fill(kind==='receipt'?'隔离测试银行到账凭证已收100元':'隔离测试协议减免剩余275元')
  if(kind==='receipt'){
    await field(p,'到账流水唯一编号').locator('input').fill(marker+'-BANK-001')
    const input=field(p,'实际到账时间（北京时间）').locator('input')
    await input.fill(new Date(Date.now()+7*3600000).toISOString().slice(0,19).replace('T',' '));await input.press('Enter')
  }
  const upload=p.waitForResponse((r:any)=>r.url().endsWith('/proofs')&&r.request().method()==='POST')
  await detail.locator('input[type=file]').setInputFiles({name:'test-proof.png',mimeType:'image/png',buffer:png})
  assert.equal((await upload).status(),200)
  const response=p.waitForResponse((r:any)=>r.url().endsWith('/requests')&&r.request().method()==='POST')
  await detail.getByRole('button',{name:'提交待复核',exact:true}).click()
  const result=await response;assert.equal(result.status(),200,await result.text())
  await detail.getByText('待其他财务人员复核',{exact:true}).waitFor()
  assert.equal(await detail.getByRole('button',{name:'核验通过',exact:true}).count(),0)
}
async function approve(p:any){
  const detail=p.getByRole('dialog',{name:'合作账单详情',exact:true})
  await detail.getByRole('button',{name:'凭证1',exact:true}).first().click()
  const proof=p.getByRole('dialog',{name:'财务凭证',exact:true});await proof.getByRole('img',{name:'财务凭证'}).waitFor();await proof.getByRole('button',{name:/关闭|Close/}).click()
  await detail.getByRole('button',{name:'核验通过',exact:true}).click()
  const box=p.getByRole('dialog',{name:'独立财务复核',exact:true})
  await box.locator('input').fill('已逐项核对凭证与对应账单金额')
  const response=p.waitForResponse((r:any)=>r.url().endsWith('/review')&&r.request().method()==='POST')
  await box.getByRole('button',{name:'凭证核验无误，批准',exact:true}).click()
  const result=await response;assert.equal(result.status(),200,await result.text())
  await box.waitFor({state:'hidden'})
}
async function adjust(p:any,kind:'refund'|'receipt_reversal'|'waiver_reversal',amount:string){
  const detail=p.getByRole('dialog',{name:'合作账单详情',exact:true})
  const labels={refund:'登记线下退款',receipt_reversal:'冲销错误收款',waiver_reversal:'撤销减免'}
  await detail.locator('label.el-radio').filter({hasText:labels[kind]}).click()
  await field(p,'关联原始记录').locator('.el-select').click()
  await p.getByRole('option').filter({hasText:'可调整'}).first().click()
  await field(p,'金额（元）').locator('input').fill(amount)
  await field(p,'说明及核验依据').locator('textarea').fill('隔离测试核验原始记录与调整依据')
  if(kind==='refund'){
    await field(p,'退款流水唯一编号').locator('input').fill(marker+'-REFUND-001')
    const input=field(p,'实际退款时间（北京时间）').locator('input')
    await input.fill(new Date(Date.now()+7.5*3600000).toISOString().slice(0,19).replace('T',' '));await input.press('Enter')
  }
  const upload=p.waitForResponse((r:any)=>r.url().endsWith('/adjustments/proofs')&&r.request().method()==='POST')
  await detail.locator('input[type=file]').setInputFiles({name:'adjustment-proof.png',mimeType:'image/png',buffer:png})
  assert.equal((await upload).status(),200)
  const response=p.waitForResponse((r:any)=>r.url().endsWith('/adjustments')&&r.request().method()==='POST')
  await detail.getByRole('button',{name:'提交待复核',exact:true}).click()
  const result=await response;assert.equal(result.status(),200,await result.text())
  await detail.getByText('待其他财务人员复核',{exact:true}).waitFor()
}
try{
  const auth=await session('13900000000'),actor=await prisma.account.findUniqueOrThrow({where:{phone:'13900000000'}})
  const reviewer=await prisma.account.create({data:{phone:'136'+String(randomInt(10000000,99999999)),passwordHash:actor.passwordHash,nickname:'隔离财务界面复核',userType:'staff',staffScope:'headquarters',roles:[{id:1,code:'pc_admin',name:'平台管理员',type:'admin'}]}})
  reviewerId=reviewer.id
  await prisma.cooperationPartner.create({data:{id:partnerId,partnerNo:partnerId,name:'隔离财务验收合作方',entityType:'company',entityName:'隔离财务付款主体',contactName:'测试经办',contactPhone:'13800000000',status:'active',createdById:actor.id,updatedById:actor.id,stores:{create:{storeId:'store_hz_001'}}}})
  const last=await prisma.cooperationBusinessRule.findFirst({where:{businessType:'temporary'},orderBy:{version:'desc'}})
  const config={businessType:'temporary',handoverPairCents:37500,parkingDayCents:1000,longStayRule:'calendar_boundary_eight_hours',revenueShare:[]}
  const rule=await prisma.cooperationBusinessRule.create({data:{id:ruleId,name:'隔离财务测试规则',businessType:'temporary',version:(last?.version??0)+1,status:'approved',config,createdById:actor.id}})
  // 仅在隔离库构造已验收历史服务；真实现场双边签署另有完整合同测试。
  await prisma.cooperationServiceOrder.create({data:{id:serviceId,serviceNo:'CS'+randomUUID().replaceAll('-','').slice(0,18),partnerId,ruleId,storeId:'store_hz_001',status:'completed',vehicleName:'隔离财务验收房车',licensePlate:'浙A财务验收',vehicleType:'motorhome_c',contactName:'测试经办',contactPhone:'13800000000',services:['pickup','return'],expectedStartAt:new Date(),payer:{kind:'partner',partnerId,name:'隔离财务付款主体'},partnerSnapshot:{name:'隔离财务验收合作方'},ruleSnapshot:{id:ruleId,name:rule.name,version:rule.version,config},createdById:actor.id,updatedById:actor.id,handoverAmountCents:37500,handoverChargedAt:new Date(),tasks:{create:['cooperation_pickup','cooperation_return'].map((taskType,i)=>({taskNo:marker+'-T'+i,taskType,status:'completed',acceptance:{create:{status:'completed',content:{},contentHash:'a'.repeat(64),createdById:actor.id,updatedById:actor.id}}}))}}})
  browser=await chromium.launch({channel:'msedge',headless:true});page=await createPage(auth)
  await openFinance(page)
  await page.getByRole('row').filter({has:page.getByRole('cell',{name:'浙A财务验收',exact:true})}).getByRole('button',{name:'核对并出账',exact:true}).click()
  const issue=page.waitForResponse((r:any)=>r.url().endsWith('/finance/cooperation/bills')&&r.request().method()==='POST')
  await page.getByRole('button',{name:'核对无误，出账',exact:true}).click();const issued=await issue;assert.equal(issued.status(),200,await issued.text())
  await page.getByRole('dialog',{name:'合作账单详情',exact:true}).getByText('原始费用',{exact:false}).waitFor()
  await submit(page,'receipt','100')
  assert.equal((await prisma.cooperationBill.findUniqueOrThrow({where:{serviceId}})).paidCents,0)
  reviewPage=await createPage(await session(reviewer.phone));await openBill(reviewPage);await approve(reviewPage)
  await reviewPage.getByRole('heading',{name:/部分收款/}).waitFor()
  await reviewPage.screenshot({path:path.join(output,'partial-receipt.png'),fullPage:true})
  await openBill(page);await submit(page,'waiver','275')
  await openBill(reviewPage);await approve(reviewPage)
  await reviewPage.getByRole('heading',{name:/已收款/}).waitFor()
  await reviewPage.waitForFunction(()=>!document.querySelector('.dialog-fade-enter-active,.dialog-fade-leave-active'))
  await reviewPage.screenshot({path:path.join(output,'reviewed-bill.png'),fullPage:true})
  const bill=await prisma.cooperationBill.findUniqueOrThrow({where:{serviceId}})
  for(const storeId of ['store_hz_001','store_hz_002']) {
    const staff=await prisma.account.create({data:{phone:'135'+String(randomInt(10000000,99999999)),passwordHash:actor.passwordHash,nickname:'隔离门店财务',userType:'staff',staffScope:'store',roles:actor.roles,staffStores:{create:{storeId}}}})
    try {
      const {token}=await session(staff.phone)
      const headers={authorization:'Bearer '+token,'content-type':'application/json'}
      const selected=await fetch(api+'/v1/auth/workspace',{method:'PUT',headers,body:JSON.stringify({storeId})})
      assert.equal(selected.status,200)
      const endpoint=api+'/admin/v1/finance/cooperation/bills'
      const list=await fetch(endpoint+'?keyword='+encodeURIComponent(bill.billNo),{headers})
      assert.equal(list.status,200)
      const own=storeId==='store_hz_001'
      assert.equal((await list.json()).data.items.some((row:any)=>row.id===bill.id),own)
      assert.equal((await fetch(endpoint+'/'+bill.id,{headers})).status,own?200:404)
    } finally {
      await prisma.session.deleteMany({where:{accountId:staff.id}})
      await prisma.account.delete({where:{id:staff.id}})
    }
  }
  assert.equal(bill.grossCents,37500);assert.equal(bill.paidCents,10000);assert.equal(bill.waivedCents,27500)
  assert.equal(await prisma.cooperationBillRequest.count({where:{billId:bill.id,status:'approved'}}),2)
  for(const [kind,amount] of [['refund','20'],['receipt_reversal','80'],['waiver_reversal','275']] as const){
    await openBill(page);await adjust(page,kind,amount)
    await openBill(reviewPage);await approve(reviewPage)
  }
  const adjusted=await prisma.cooperationBill.findUniqueOrThrow({where:{serviceId}})
  assert.equal(adjusted.paidCents,10000);assert.equal(adjusted.waivedCents,27500)
  assert.equal(adjusted.refundedCents,2000);assert.equal(adjusted.reversedReceiptCents,8000);assert.equal(adjusted.reversedWaiverCents,27500)
  await reviewPage.getByRole('heading',{name:/待收款/}).waitFor()
  await reviewPage.getByRole('heading',{name:/待收款/}).scrollIntoViewIfNeeded()
  await reviewPage.waitForFunction(()=>!document.querySelector('.dialog-fade-enter-active,.dialog-fade-leave-active'))
  await reviewPage.screenshot({path:path.join(output,'adjusted-bill.png'),fullPage:true})
  assert.deepEqual(errors,[])
  console.log('合作财务真实浏览器出账、凭证、独立复核、收款减免及退款、收款冲销、减免撤销通过。截图：'+output)
}catch(error){for(const [name,p] of [['submitter',page],['reviewer',reviewPage]])if(p){await p.screenshot({path:path.join(output,name+'-failure.png'),fullPage:true});console.error(name,p.url(),(await p.locator('body').innerText()).slice(0,1200))}throw error}
finally{
  await browser?.close()
  const bills=await prisma.cooperationBill.findMany({where:{serviceId}}),billIds=bills.map((b:any)=>b.id)
  const assets=await prisma.fileAsset.findMany({where:{kind:{in:billIds.map((id:string)=>'cooperation-finance:'+id)}}})
  for(const asset of assets)await unlink(asset.path).catch(()=>undefined)
  await prisma.fileAsset.deleteMany({where:{id:{in:assets.map((a:any)=>a.id)}}})
  await prisma.cooperationBillRequest.deleteMany({where:{billId:{in:billIds},sourceRequestId:{not:null}}})
  await prisma.cooperationBillRequest.deleteMany({where:{billId:{in:billIds}}});await prisma.cooperationBill.deleteMany({where:{serviceId}})
  await prisma.vehicleAcceptance.deleteMany({where:{task:{cooperationServiceId:serviceId}}});await prisma.fulfillmentTask.deleteMany({where:{cooperationServiceId:serviceId}})
  await prisma.adminAuditLog.deleteMany({where:{OR:[{targetId:{in:[serviceId,...billIds]}},{actorId:reviewerId||'__none__'}]}})
  await prisma.cooperationServiceOrder.deleteMany({where:{id:serviceId}});await prisma.cooperationBusinessRule.deleteMany({where:{id:ruleId}});await prisma.cooperationPartnerStore.deleteMany({where:{partnerId}});await prisma.cooperationPartner.deleteMany({where:{id:partnerId}})
  if(reviewerId){await prisma.session.deleteMany({where:{accountId:reviewerId}});await prisma.account.deleteMany({where:{id:reviewerId}})}
  await prisma.$disconnect()
}

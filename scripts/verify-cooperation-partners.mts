import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { unlink } from 'node:fs/promises'
import { assertCooperationScriptTarget, verifyCooperationBackendIdentity } from './isolated-http-test.lib.mjs'
const require = createRequire(import.meta.url)
const { chromium } = require('../admin-console/node_modules/@playwright/test')
const databaseUrl = process.env.TEST_DATABASE_URL
assertCooperationScriptTarget(databaseUrl, process.env.ISOLATED_TEST_TOKEN)
process.env.DATABASE_URL = databaseUrl
process.env.COOPERATION_MANAGEMENT_ENABLED = 'true'
process.env.COMMISSION_MANAGEMENT_ENABLED = 'true'
const { createApp } = await import('../backend/src/app.js')
const { prisma } = await import('../backend/src/lib/prisma.js')
const app = await createApp()
const marker = 'TEST-PARTNER-UI-' + randomUUID()
let partnerId = ''
let creditSettlementId = ''
let cancelledBatchId = ''
let browser: any
let frontend: ReturnType<typeof spawn> | undefined
try {
  await app.listen({host:'127.0.0.1',port:3119})
  await verifyCooperationBackendIdentity(databaseUrl, process.env.ISOLATED_TEST_TOKEN)
  frontend = spawn(process.execPath, ['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5180','--strictPort'], {
    cwd: fileURLToPath(new URL('../admin-console',import.meta.url)), windowsHide:true,stdio:'ignore',
    env:{...process.env,VITE_API_BASE_URL:'http://127.0.0.1:3119/api',VITE_COOPERATION_MANAGEMENT_ENABLED:'true',VITE_COMMISSION_MANAGEMENT_ENABLED:'true'}
  })
  let ready=false
  for(let i=0;i<60;i++) {
    if(frontend.exitCode!==null) throw new Error('隔离前端未能启动')
    try { ready=(await fetch('http://127.0.0.1:5180')).ok } catch { /* 前端启动期间连接失败，继续等待限定次数。 */ }
    if(ready) break
    await new Promise(resolve=>setTimeout(resolve,250))
  }
  assert.ok(ready,'隔离前端未就绪')
  browser=await chromium.launch({channel:'msedge',headless:true})
  const page=await browser.newPage({viewport:{width:1440,height:1100}})
  page.setDefaultTimeout(12000)
  const errors:string[]=[]
  page.on('pageerror',(error:Error)=>errors.push(error.message))
  await page.goto('http://127.0.0.1:5180/login')
  await page.getByPlaceholder('13900000000').fill('13900000000')
  await page.getByPlaceholder('请输入密码').fill(process.env.COOPERATION_TEST_PASSWORD || 'Passw0rd!')
  await page.getByRole('button',{name:'进入工作台'}).click()
  await page.locator('.sidebar').waitFor()
  await page.goto('http://127.0.0.1:5180/cooperation/partners')
  await page.getByRole('button',{name:'录入合作方',exact:true}).click()
  const dialog=page.getByRole('dialog',{name:'录入合作方',exact:true})
  const field=(label:string)=>dialog.locator('.el-form-item').filter({has:page.locator('.el-form-item__label',{hasText:new RegExp('^'+label+'$')})})
  for(const [label,value] of [['合作方名称',marker],['结算主体全称',marker],['联系人','隔离验收'],['联系电话','13800000000']]) await field(label).locator('input').fill(value)
  await field('适用门店').locator('.el-select').click()
  await page.getByRole('option',{name:'杭州西湖门店',exact:true}).click()
  await field('联系人').locator('.el-form-item__label').click()
  const saved=page.waitForResponse((r:any)=>r.url().endsWith('/cooperation/partners')&&r.request().method()==='POST')
  await dialog.getByRole('button',{name:'保存草稿'}).click()
  const response=await saved
  assert.equal(response.status(),200,await response.text())
  partnerId=(await response.json()).data.id
  const row=page.getByRole('row').filter({has:page.getByRole('cell',{name:marker,exact:true}).first()})
  for(const action of ['提交审核','审核通过/恢复']) {
    await row.getByRole('button',{name:action,exact:true}).click()
    const prompt=page.locator('.el-message-box')
    await prompt.locator('input').fill('隔离测试资料已核对')
    const changed=page.waitForResponse((r:any)=>r.url().endsWith('/'+partnerId+'/status')&&r.request().method()==='POST')
    await prompt.getByRole('button',{name:'确认',exact:true}).click()
    assert.equal((await changed).status(),200)
  }
  await row.getByRole('button',{name:'关联管理'}).click()
  const profile=page.getByRole('dialog',{name:'合作方关联管理'})
  await profile.getByText('车辆来源方',{exact:true}).click()
  const roleSaved=page.waitForResponse((r:any)=>r.url().endsWith('/roles')&&r.request().method()==='POST')
  await profile.getByRole('button',{name:'保存身份'}).click()
  assert.equal((await roleSaved).status(),200)
  await profile.getByPlaceholder('账户名称',{exact:true}).fill('隔离验收账户')
  await profile.getByPlaceholder('开户行',{exact:true}).fill('测试银行')
  await profile.getByPlaceholder('账号/收款号',{exact:true}).fill('6222000012345678')
  const accountSaved=page.waitForResponse((r:any)=>r.url().endsWith('/settlement-accounts')&&r.request().method()==='POST')
  await profile.getByRole('button',{name:'保存账户',exact:true}).click()
  const accountResponse=await accountSaved
  assert.equal(accountResponse.status(),200,await accountResponse.text())
  assert.equal((await accountResponse.json()).data.accountNumber,'************5678')
  const resource=profile.locator('.resource-form')
  await resource.locator('.el-select').nth(1).click()
  await page.getByRole('option').filter({visible:true}).first().click()
  await resource.locator('.el-select').nth(2).click()
  await page.getByRole('option',{name:'车辆来源方',exact:true}).click()
  await resource.getByRole('spinbutton').fill('1250')
  const bindingSaved=page.waitForResponse((r:any)=>r.url().endsWith('/resources')&&r.request().method()==='POST')
  await resource.getByRole('button',{name:'保存关联'}).click()
  const bindingResponse=await bindingSaved
  assert.equal(bindingResponse.status(),200,await bindingResponse.text())
  const binding=(await bindingResponse.json()).data
  await page.reload()
  await page.getByPlaceholder('名称、编号或联系电话').fill(marker)
  await page.getByRole('button',{name:'查询',exact:true}).click()
  await row.getByRole('button',{name:'关联管理'}).click()
  await profile.getByRole('cell',{name:'************5678',exact:true}).waitFor()
  await profile.getByRole('cell',{name:binding.resourceId,exact:true}).waitFor()
  assert.equal((await prisma.cooperationResourceBinding.findUniqueOrThrow({where:{id:binding.id}})).basisPoints,1250)
  assert.equal(await prisma.cooperationPartnerRole.count({where:{partnerId,role:'vehicle_source',status:'active'}}),1)
  await profile.locator('label.el-checkbox').filter({hasText:/^供应商$/}).click()
  const supplierSaved=page.waitForResponse((r:any)=>r.url().endsWith('/roles')&&r.request().method()==='POST')
  await profile.getByRole('button',{name:'保存身份'}).click()
  assert.equal((await supplierSaved).status(),200)
  const productBindings:Array<{id:string;resourceId:string;resourceType:string}>=[]
  for(const [resourceType,label] of [['campsite','营地'],['tour','旅游产品']]) {
    await resource.locator('.el-select').first().click()
    const optionsLoaded=page.waitForResponse((r:any)=>new URL(r.url()).pathname==='/api/admin/v1/'+(resourceType==='campsite'?'campsites':'tours')&&r.request().method()==='GET')
    await page.getByRole('option',{name:label,exact:true}).click()
    const optionsResponse=await optionsLoaded
    assert.equal(optionsResponse.status(),200)
    const candidates=(await optionsResponse.json()).data
    assert.ok(candidates.length>0,'隔离库缺少待关联产品')
    await resource.locator('.el-select').nth(1).click()
    await page.getByRole('option',{name:resourceType==='campsite'?candidates[0].name:candidates[0].title,exact:true}).click()
    await resource.locator('.el-select').nth(2).click()
    await page.getByRole('option',{name:'供应商',exact:true}).click()
    await resource.getByRole('spinbutton').fill('8000')
    await resource.getByPlaceholder('生效时间',{exact:true}).fill('2026-01-01 00:00:00')
    await resource.getByPlaceholder('生效时间',{exact:true}).press('Enter')
    await resource.getByPlaceholder('失效时间',{exact:true}).fill('2099-12-31 23:59:59')
    await resource.getByPlaceholder('失效时间',{exact:true}).press('Enter')
    const savedBinding=page.waitForResponse((r:any)=>r.url().endsWith('/resources')&&r.request().method()==='POST')
    await resource.getByRole('button',{name:'保存关联'}).click()
    const savedResponse=await savedBinding
    assert.equal(savedResponse.status(),200,await savedResponse.text())
    const savedRecord=(await savedResponse.json()).data
    productBindings.push(savedRecord)
    const persisted=await prisma.cooperationResourceBinding.findUniqueOrThrow({where:{id:savedRecord.id}})
    assert.equal(persisted.resourceType,resourceType)
    assert.equal(persisted.relationRole,'supplier')
    assert.equal(persisted.basisPoints,8000)
    assert.ok(persisted.effectiveFrom && persisted.effectiveTo && persisted.effectiveFrom < persisted.effectiveTo)
  }
  const accountRow=profile.getByRole('row').filter({has:page.getByRole('cell',{name:'************5678',exact:true})})
  await accountRow.getByRole('button',{name:'编辑',exact:true}).click()
  assert.equal(await profile.getByPlaceholder('账号/收款号',{exact:true}).inputValue(),'')
  await profile.getByPlaceholder('账户名称',{exact:true}).fill('修改后账户')
  await profile.getByPlaceholder('开户行',{exact:true}).fill('修改后银行')
  await profile.getByPlaceholder('账号/收款号',{exact:true}).fill('6222000087654321')
  const edited=page.waitForResponse((r:any)=>r.url().includes('/settlement-accounts/')&&r.request().method()==='PUT')
  await profile.getByRole('button',{name:'保存修改',exact:true}).click()
  assert.equal((await edited).status(),200)
  await page.reload()
  await page.getByPlaceholder('名称、编号或联系电话').fill(marker)
  await page.getByRole('button',{name:'查询',exact:true}).click()
  await row.getByRole('button',{name:'关联管理'}).click()
  const updatedRow=profile.getByRole('row').filter({has:page.getByRole('cell',{name:'************4321',exact:true})})
  for(const savedRecord of productBindings) await profile.getByRole('cell',{name:savedRecord.resourceId,exact:true}).waitFor()
  await updatedRow.getByRole('cell',{name:'修改后银行',exact:true}).waitFor()
  const deactivated=page.waitForResponse((r:any)=>r.url().includes('/settlement-accounts/')&&r.request().method()==='DELETE')
  await updatedRow.getByRole('button',{name:'停用',exact:true}).click()
  assert.equal((await deactivated).status(),200)
  await updatedRow.waitFor({state:'hidden'})
  assert.equal(await prisma.cooperationSettlementAccount.count({where:{partnerId,status:'active'}}),0)
  assert.equal(await prisma.cooperationSettlementAccount.count({where:{partnerId,status:'inactive',accountNumber:'6222000087654321'}}),1)
  for(const binding of productBindings) {
    await page.goto('http://127.0.0.1:5180/cooperation/supplier-cost-rules')
    const toolbar=page.locator('.toolbar')
    if(binding.resourceType==='tour') {
      await toolbar.locator('.el-select').first().click()
      await page.getByRole('option',{name:'旅游产品',exact:true}).click()
    }
    const product=binding.resourceType==='campsite'
      ? await prisma.campsite.findUniqueOrThrow({where:{id:binding.resourceId},select:{name:true}})
      : await prisma.tour.findUniqueOrThrow({where:{id:binding.resourceId},select:{title:true}})
    await toolbar.locator('.el-select').nth(1).click()
    await page.getByRole('option',{name:'name' in product?product.name:product.title,exact:true}).click()
    const supplierSelect=toolbar.locator('.el-select').nth(2)
    await supplierSelect.click()
    await supplierSelect.locator('input').fill(marker)
    await page.getByRole('option').filter({hasText:marker}).click()
    const feeType = binding.resourceType === 'campsite' ? 'site_fee' : 'adult_fee'
    const feeCatalog = toolbar.locator('.el-select').nth(3)
    await feeCatalog.click()
    await page.getByRole('option').filter({ hasText: feeType }).click()
    await toolbar.getByRole('spinbutton').fill('10000')
    const costSaved=page.waitForResponse((r:any)=>r.url().endsWith('/supplier-cost-rules')&&r.request().method()==='PUT')
    await toolbar.getByRole('button',{name:'保存底价',exact:true}).click()
    const costResponse=await costSaved
    assert.equal(costResponse.status(),200,await costResponse.text())
    const cost=(await costResponse.json()).data
    const costRow=page.getByRole('row').filter({has:page.getByRole('cell',{name:feeType,exact:true})})
    await costRow.getByText('¥100.00',{exact:true}).waitFor()
    await costRow.getByRole('button',{name:'编辑',exact:true}).click()
    const edit=page.getByRole('dialog',{name:'编辑供应商底价',exact:true})
    await edit.getByRole('spinbutton').fill('12000')
    const costEdited=page.waitForResponse((r:any)=>r.url().endsWith('/supplier-cost-rules')&&r.request().method()==='PUT')
    await edit.getByRole('button',{name:'保存修改',exact:true}).click()
    assert.equal((await costEdited).status(),200)
    await costRow.getByText('¥120.00',{exact:true}).waitFor()
    const persisted=await prisma.supplierCostRule.findUniqueOrThrow({where:{id:cost.id}})
    assert.equal(persisted.quotedCents,12000)
    assert.equal(persisted.version,2)
  }
  await prisma.commissionAllocation.createMany({data:[
    {orderId:marker,orderNo:marker,planId:marker,planVersion:1,partyId:'platform',partyRole:'platform',basisCents:100000,basisPoints:3000,amountCents:30000,status:'approved',feeSnapshot:{},planSnapshot:{},attributionSnapshot:{sourceShareOutsideOperation:true,partners:[{partnerId,relationRole:'vehicle_source',basisPoints:1000}]}},
    {orderId:marker,orderNo:marker,planId:marker,planVersion:1,partyId:partnerId,partyRole:'vehicle_source',basisCents:100000,basisPoints:1000,amountCents:10000,status:'pending_review',feeSnapshot:{},planSnapshot:{}}
  ]})
  await page.goto('http://127.0.0.1:5180/finance/commission')
  await page.getByRole('tab',{name:'订单分润',exact:true}).click()
  const platformRow=page.getByRole('row').filter({has:page.getByRole('cell',{name:marker,exact:true})}).filter({has:page.getByRole('cell',{name:'平台',exact:true})})
  await platformRow.getByText('200.00',{exact:true}).waitFor()
  await platformRow.getByText('额外分佣：100.00元',{exact:true}).waitFor()
  assert.equal(await platformRow.getByRole('button',{name:'结算入钱包',exact:true}).count(),0)
  const creditSettlement=await prisma.supplierSettlement.create({data:{subjectId:partnerId,subjectType:'supplier',sourceType:'campsite',sourceId:marker,sourceNo:marker,approvedCents:10000,quotedCents:10000,status:'approved',privateCostSnapshot:{},createdById:'browser-test'}})
  creditSettlementId=creditSettlement.id
  await page.reload()
  await page.getByRole('tab',{name:'供应商应付',exact:true}).click()
  const payableRow=page.getByRole('row').filter({has:page.getByRole('cell',{name:marker,exact:true})}).filter({has:page.getByRole('button',{name:'退费调整',exact:true})})
  await payableRow.getByRole('button',{name:'退费调整',exact:true}).click()
  const creditDialog=page.getByRole('dialog',{name:'供应商应付调整',exact:true})
  await creditDialog.getByRole('spinbutton').fill('3000')
  await creditDialog.locator('textarea').fill('供应商确认部分退费，隔离页面验证')
  const creditSaved=page.waitForResponse((r:any)=>r.url().endsWith('/credits')&&r.request().method()==='POST')
  await creditDialog.getByRole('button',{name:'提交调整复核',exact:true}).click()
  const creditResponse=await creditSaved
  assert.equal(creditResponse.status(),200,await creditResponse.text())
  await creditDialog.getByText('待复核',{exact:true}).waitFor()
  assert.equal((await prisma.supplierSettlement.findUniqueOrThrow({where:{id:creditSettlementId}})).approvedCents,10000)
  await creditDialog.getByRole('button',{name:'通过',exact:true}).click()
  const creditPrompt=page.locator('.el-message-box')
  await creditPrompt.locator('input').fill('已核对退费依据与金额')
  const creditReviewed=page.waitForResponse((r:any)=>r.url().includes('/credits/')&&r.url().endsWith('/review')&&r.request().method()==='POST')
  await creditPrompt.getByRole('button',{name:'确定',exact:true}).click()
  const reviewedResponse=await creditReviewed
  assert.equal(reviewedResponse.status(),200,await reviewedResponse.text())
  await creditDialog.getByText('已通过',{exact:true}).waitFor()
  const adjustedPayable=await prisma.supplierSettlement.findUniqueOrThrow({where:{id:creditSettlementId}})
  assert.equal(adjustedPayable.approvedCents,7000)
  assert.equal(adjustedPayable.paidCents,0)
  const cancelBatch=await prisma.settlementBatch.create({data:{batchNo:marker,batchType:'supplier',status:'approved',totalCents:7000,createdById:'browser-test'}})
  cancelledBatchId=cancelBatch.id
  await prisma.supplierSettlement.update({where:{id:creditSettlementId},data:{batchId:cancelBatch.id}})
  await page.reload()
  await page.getByRole('tab',{name:'供应商应付',exact:true}).click()
  const batchRow=page.getByRole('row').filter({has:page.getByRole('cell',{name:marker,exact:true})}).filter({has:page.getByRole('button',{name:'撤回批次',exact:true})})
  await batchRow.getByRole('button',{name:'撤回批次',exact:true}).click()
  const cancelPrompt=page.locator('.el-message-box')
  await cancelPrompt.locator('input').fill('浏览器验证撤回后重新组批')
  const batchCancelled=page.waitForResponse((r:any)=>r.url().endsWith('/'+cancelBatch.id+'/cancel')&&r.request().method()==='POST')
  await cancelPrompt.getByRole('button',{name:'确定',exact:true}).click()
  assert.equal((await batchCancelled).status(),200)
  assert.equal((await prisma.supplierSettlement.findUniqueOrThrow({where:{id:creditSettlementId}})).batchId,null)
  const historyRow=page.getByRole('row').filter({has:page.getByRole('cell',{name:marker,exact:true})}).filter({has:page.getByRole('button',{name:'查看明细',exact:true})})
  await historyRow.getByRole('button',{name:'查看明细',exact:true}).click()
  const historyDialog=page.getByRole('dialog',{name:'结算批次明细',exact:true})
  await historyDialog.getByText('批次已撤回：浏览器验证撤回后重新组批',{exact:true}).waitFor()
  await historyDialog.getByRole('cell',{name:'7000',exact:true}).waitFor()
  await prisma.supplierSettlement.update({where:{id:creditSettlementId},data:{paidCents:10000,status:'paid'}})
  await page.reload()
  await page.getByRole('tab',{name:'供应商应付',exact:true}).click()
  const recoveryRow=page.getByRole('row').filter({has:page.getByRole('cell',{name:marker,exact:true})}).filter({has:page.getByRole('button',{name:'退回款核销',exact:true})})
  await recoveryRow.getByRole('button',{name:'退回款核销',exact:true}).click()
  const recoveryDialog=page.getByRole('dialog',{name:'供应商退回款核销',exact:true})
  await recoveryDialog.locator('.el-form-item').filter({hasText:'到账流水号'}).locator('input').fill(marker)
  await recoveryDialog.getByRole('spinbutton').fill('3000')
  await recoveryDialog.locator('textarea').fill('隔离浏览器核销测试，不代表真实资金')
  const proofUploaded=page.waitForResponse((r:any)=>r.url().endsWith('/recovery-proofs')&&r.request().method()==='POST')
  await recoveryDialog.locator('input[type="file"]').setInputFiles({name:'recovery.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jS1cAAAAASUVORK5CYII=','base64')})
  assert.equal((await proofUploaded).status(),200)
  const recoverySaved=page.waitForResponse((r:any)=>r.url().endsWith('/recoveries')&&r.request().method()==='POST')
  await recoveryDialog.getByRole('button',{name:'登记待复核',exact:true}).click()
  const recoveryResponse=await recoverySaved
  assert.equal(recoveryResponse.status(),200,await recoveryResponse.text())
  await recoveryDialog.getByText('待复核',{exact:true}).waitFor()
  assert.equal(await prisma.supplierSettlementRecovery.count({where:{settlementId:creditSettlementId,status:'approved'}}),0)
  await recoveryDialog.getByRole('button',{name:'通过核销',exact:true}).click()
  const recoveryPrompt=page.locator('.el-message-box')
  await recoveryPrompt.locator('input').fill('隔离收款凭证和金额已核对')
  const recoveryReviewed=page.waitForResponse((r:any)=>r.url().includes('/recoveries/')&&r.url().endsWith('/review')&&r.request().method()==='POST')
  await recoveryPrompt.getByRole('button',{name:'确定',exact:true}).click()
  assert.equal((await recoveryReviewed).status(),200)
  await recoveryDialog.getByText('已核销',{exact:true}).waitFor()
  assert.equal((await prisma.supplierSettlementRecovery.aggregate({where:{settlementId:creditSettlementId,status:'approved'},_sum:{amountCents:true}}))._sum.amountCents,3000)
  assert.equal((await prisma.supplierSettlement.findUniqueOrThrow({where:{id:creditSettlementId}})).paidCents,10000)
  await recoveryDialog.getByRole('button',{name:'冲正核销',exact:true}).click()
  const reversalPrompt=page.locator('.el-message-box')
  await reversalPrompt.locator('input').fill('浏览器验证错误冲正')
  const reversed=page.waitForResponse((r:any)=>r.url().includes('/recoveries/')&&r.url().endsWith('/reverse')&&r.request().method()==='POST')
  await reversalPrompt.getByRole('button',{name:'确定',exact:true}).click()
  assert.equal((await reversed).status(),200)
  await recoveryDialog.getByText('已冲正',{exact:true}).waitFor()
  const afterReverse=await prisma.supplierSettlement.findUniqueOrThrow({where:{id:creditSettlementId}})
  assert.equal(afterReverse.paidCents,10000)
  assert.equal((await prisma.supplierSettlementRecovery.findFirstOrThrow({where:{settlementId:creditSettlementId}})).status,'reversed')
  assert.equal(await prisma.walletTransaction.count({where:{relatedId:{in:(await prisma.commissionAllocation.findMany({where:{orderId:marker},select:{id:true}})).map(row=>row.id)}}}),0)
  assert.deepEqual(errors,[])
  console.log('合作方浏览器验收通过：档案、底价、余额、应付调整、批次撤回、退回款核销与冲正')
} finally {
  await browser?.close()
  frontend?.kill()
  if(partnerId) {
    if(creditSettlementId) {
      await prisma.supplierSettlementRecovery.deleteMany({where:{settlementId:creditSettlementId}})
      const proofs=await prisma.fileAsset.findMany({where:{kind:`supplier-recovery-${creditSettlementId}`}})
      await prisma.fileAsset.deleteMany({where:{kind:`supplier-recovery-${creditSettlementId}`}})
      for(const proof of proofs)await unlink(proof.path)
      await prisma.supplierSettlementCredit.deleteMany({where:{settlementId:creditSettlementId}})
      await prisma.supplierSettlement.delete({where:{id:creditSettlementId}})
    }
    if(cancelledBatchId) {
      await prisma.adminAuditLog.deleteMany({where:{targetId:cancelledBatchId,action:'supplier.batch.cancel'}})
      await prisma.settlementBatch.delete({where:{id:cancelledBatchId}})
    }
    await prisma.commissionAllocation.deleteMany({where:{orderId:marker}})
    await prisma.supplierCostRule.deleteMany({where:{supplierId:partnerId}})
    await prisma.cooperationResourceBinding.deleteMany({where:{partnerId}})
    await prisma.cooperationSettlementAccount.deleteMany({where:{partnerId}})
    await prisma.cooperationPartnerRole.deleteMany({where:{partnerId}})
    await prisma.cooperationPartnerStore.deleteMany({where:{partnerId}})
    await prisma.adminAuditLog.deleteMany({where:{targetId:partnerId}})
    await prisma.cooperationPartner.delete({where:{id:partnerId}})
  }
  await app.close()
  await prisma.$disconnect()
}

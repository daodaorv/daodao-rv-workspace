import { test, expect } from '@playwright/test'

test('handoff finance registers independent receipts and store payments and exports dated entries',async({page,request})=>{
  test.skip(process.env.VITE_HANDOFF_SERVICES_ENABLED!=='true','需启用取还车服务')
  test.setTimeout(150_000)
  const api=process.env.ADMIN_CONSOLE_E2E_API_BASE_URL
  const stamp=String(Date.now()), storeId='store_hz_001',code='finance_'+stamp
  async function login(phone:string){
    const response=await request.post(api+'/v1/auth/login',{data:{phone,password:'Passw0rd!'}})
    expect(response.ok(),await response.text()).toBeTruthy()
    return (await response.json()).data
  }
  const admin=await login('13900000000')
  const auth=(token:string)=>({authorization:'Bearer '+token})
  async function post(path:string,data:object,token=admin.token){
    const response=await request.post(api+'/admin/v1/'+path,{headers:auth(token),data})
    expect(response.ok(),await response.text()).toBeTruthy()
    return (await response.json()).data
  }
  await post('handoff-services/projects',{code,name:'停车财务验收',unit:'day',acceptance:'登记离场',externalCents:24000,storeCents:12000,trigger:'parking_entry'})
  const orderNo='财务'+stamp
  const order=await post('handoff-services/orders',{requestKey:crypto.randomUUID(),externalOrderNo:orderNo,vehiclePlate:'测'+stamp,payer:{type:'temporary',name:'临时付款方',contact:'验收'},lines:[{code,version:1,storeId}]})
  const phone='139'+stamp.slice(-8)
  await post('system/account-invitations',{phone,nickname:'停车履约员',staffScope:'store',storeIds:[storeId],roleCode:'store_operator',password:'Passw0rd!',reason:'财务隔离验收'})
  const staff=await login(phone)
  expect((await request.put(api+'/v1/auth/workspace',{headers:auth(staff.token),data:{storeId}})).ok()).toBeTruthy()
  const interval=await post(`handoff-services/orders/${order.id}/parking-entry`,{requestKey:crypto.randomUUID(),billable:true,project:{code,version:1}},staff.token)
  await post(`handoff-services/parking/${interval.id}/exit`,{requestKey:crypto.randomUUID(),reason:'departure'},staff.token)
  // Test HTTP servers do not start background workers. A partial receipt posts the order through the normal accounting path.
  await post(`handoff-services/lines/${interval.parkingLineId}/finance-movements`,{
    kind:'receipt',amountCents:1,requestKey:crypto.randomUUID(),reference:'首笔-'+stamp
  })
  await page.addInitScript(s=>localStorage.setItem('daodao-admin-auth',JSON.stringify(s)),{token:admin.token,refreshToken:admin.refreshToken,profile:admin.user})
  await page.goto('/value-fees/handoff-services')
  await page.getByRole('tab',{name:'服务单'}).click()
  await page.getByRole('row').filter({hasText:orderNo}).locator('.el-table__expand-icon').click()
  await page.getByRole('button',{name:'账务明细'}).click()
  const panel=page.getByRole('dialog',{name:'账务明细'})
  await expect(panel).toContainText('待收 ¥9.99')
  await panel.getByRole('button',{name:'登记收款'}).click()
  await panel.getByLabel('收付款凭据号').fill('收款-'+stamp)
  await panel.getByRole('button',{name:'确认登记'}).click()
  await expect(panel).toContainText('实收 ¥10.00')
  await expect(panel).toContainText('已付 ¥0.00')
  await panel.getByRole('button',{name:'登记门店付款'}).click()
  await panel.getByLabel('收付款凭据号').fill('付款-'+stamp)
  await panel.getByRole('button',{name:'确认登记'}).click()
  await expect(panel).toContainText('已付 ¥5.00')
  await panel.getByRole('button',{name:'关闭',exact:true}).last().click()
  await page.getByText('导出对账流水',{exact:true}).click()
  const date=new Date().toLocaleDateString('sv-SE')
  await page.getByLabel('开始日期').fill(date);await page.getByLabel('结束日期（含当日）').fill(date)
  const downloading=page.waitForEvent('download');await page.getByRole('button',{name:'导出当前工作范围流水'}).click()
  const file=await downloading
  expect(file.suggestedFilename()).toContain('对账流水')
  const chunks:Buffer[]=[]
  const stream=await file.createReadStream()
  for await (const chunk of stream!) chunks.push(Buffer.from(chunk))
  const csv=Buffer.concat(chunks).toString('utf8')
  expect(csv).toContain('收款-'+stamp)
  expect(csv).toContain('付款-'+stamp)
})

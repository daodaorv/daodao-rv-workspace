import { test, expect } from '@playwright/test'

test('handoff discount store applies and headquarters approves the service line', async ({page,request,browser}) => {
  test.skip(process.env.VITE_HANDOFF_SERVICES_ENABLED !== 'true', '需启用取还车服务')
  const api = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL
  const stamp = String(Date.now())
  const login = async (phone:string) => {
    const response = await request.post(api + '/v1/auth/login', {data:{phone,password:'Passw0rd!'}})
    expect(response.ok(),await response.text()).toBeTruthy()
    return (await response.json()).data
  }
  const admin = await login('13900000000')
  const headers = {authorization:'Bearer ' + admin.token}
  const post = async (path:string, data:object) => {
    const r = await request.post(api + '/admin/v1/' + path,{headers,data})
    expect(r.ok(),await r.text()).toBeTruthy()
    return (await r.json()).data
  }
  const code = 'discount_' + stamp
  const storeId = 'store_hz_001'
  const orderNo = '减免验收' + stamp
  await post('handoff-services/projects',{code,name:'收车'+stamp,unit:'occurrence',acceptance:'核实车辆',externalCents:10000,storeCents:5000,trigger:'on_demand'})
  await post('handoff-services/orders',{requestKey:crypto.randomUUID(),externalOrderNo:orderNo,vehiclePlate:'测'+stamp,payer:{type:'temporary',name:'临时委托人',contact:'验收'},lines:[{code,version:1,storeId}]})
  const phone = '139' + stamp.slice(-8)
  await post('system/account-invitations',{phone, nickname:'停车测试员工',staffScope:'store',storeIds:[storeId],roleCode:'store_operator',password:'Passw0rd!',reason:'停车隔离验收'})
  const staff = await login(phone)
  const staffHeaders = {authorization:'Bearer '+staff.token}
  const workspace = await request.put(api + '/v1/auth/workspace',{headers:staffHeaders,data:{storeId}})
  expect(workspace.ok()).toBeTruthy()
  const profile = (await (await request.get(api + '/v1/users/profile',{headers:staffHeaders})).json()).data
  await page.addInitScript(s => localStorage.setItem('daodao-admin-auth',JSON.stringify(s)), {token:staff.token,refreshToken:staff.refreshToken,profile})
  await page.goto('/value-fees/handoff-services')
  await page.getByRole('row').filter({hasText:orderNo}).locator('.el-table__expand-icon').click()
  await page.getByRole('button',{name:'项目减免'}).click()
  const apply = page.getByRole('dialog',{name:/单次减免/})
  await apply.getByLabel('申请折扣（折）').fill('8')
  await apply.getByLabel('申请原因').fill('本次临时委托协商八折')
  await apply.getByRole('button',{name:'提交减免申请'}).click()
  await expect(apply).toContainText('待审核 · 8折')
  await expect(apply.getByRole('button',{name:'批准减免'})).toHaveCount(0)
  const context = await browser.newContext()
  try {
    await context.addInitScript(s => localStorage.setItem('daodao-admin-auth',JSON.stringify(s)), {token:admin.token,refreshToken:admin.refreshToken,profile:admin.user})
    const finance = await context.newPage()
    await finance.goto(new URL('/',page.url()).href)
    await finance.getByRole('button',{name:'待审取还车减免'}).click()
    const review = finance.getByRole('dialog',{name:'待审取还车减免'})
    const pending = review.locator('article').filter({hasText:orderNo})
    await expect(pending).toContainText('申请 8 折')
    await pending.getByLabel('审核意见').fill('核实委托方，批准八折')
    await pending.getByRole('button',{name:'批准',exact:true}).click()
    await expect(pending).toHaveCount(0)
    await apply.getByRole('button',{name:'刷新申请'}).click()
    await expect(apply).toContainText('已批准 · 8折')
  } finally {
    await context.close()
  }
})

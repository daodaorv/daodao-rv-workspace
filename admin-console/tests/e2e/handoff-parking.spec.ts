import { createHandoffProject } from './handoff-fixture'
import { expect } from '@playwright/test'
import { test, loginSession } from './admin-session'

test('handoff parking store opens a paid interval, refreshes its quote and records departure', async ({page,request,adminSession:admin}) => {
  test.skip(process.env.VITE_HANDOFF_SERVICES_ENABLED !== 'true', '需启用取还车服务')
  const api = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL
  const stamp = String(Date.now())
  const headers = {authorization:'Bearer ' + admin.token}
  const post = async (path:string, data:object) => {
    const r = await request.post(api + '/admin/v1/' + path,{headers,data})
    expect(r.ok(),await r.text()).toBeTruthy()
    return (await r.json()).data
  }
  const code = 'parking_' + stamp
  const storeId = 'store_hz_001'
  const orderNo = '停车验收' + stamp
  await createHandoffProject(code, '停车计时'+stamp, 'parking_entry')
  await post('handoff-services/orders',{requestKey:crypto.randomUUID(),externalOrderNo:orderNo,vehiclePlate:'测'+stamp,payer:{type:'temporary',name:'临时委托人',contact:'验收'},lines:[{code,version:1,storeId}]})
  const phone = '139' + stamp.slice(-8)
  await post('system/account-invitations',{phone, nickname:'停车测试员工',staffScope:'store',storeIds:[storeId],roleCode:'store_operator',password:'Passw0rd!',reason:'停车隔离验收'})
  test.setTimeout(120_000)
  const staff = await loginSession(request, phone)
  const staffHeaders = {authorization:'Bearer '+staff.token}
  const workspace = await request.put(api + '/v1/auth/workspace',{headers:staffHeaders,data:{storeId}})
  expect(workspace.ok()).toBeTruthy()
  const profile = (await (await request.get(api + '/v1/users/profile',{headers:staffHeaders})).json()).data
  await page.addInitScript(s => localStorage.setItem('daodao-admin-auth',JSON.stringify(s)), {token:staff.token,refreshToken:staff.refreshToken,profile})
  await page.goto('/value-fees/handoff-services')
  await page.getByRole('row').filter({hasText:orderNo}).locator('.el-table__expand-icon').click()
  await page.getByRole('button',{name:'停车记录'}).click()
  const panel = page.getByRole('dialog',{name:'停车记录'})
  await panel.getByLabel('收取停车费').check()
  await panel.getByLabel('停车项目').selectOption(code + '/1')
  await panel.getByRole('button',{name:'确认入场'}).click()
  await expect(panel).toContainText('停车中 · 收费停车')
  const refreshed = page.waitForResponse(r => r.url().endsWith('/quote'))
  await panel.getByRole('button',{name:'刷新报价'}).click()
  expect((await refreshed).ok()).toBeTruthy()
  await expect(panel).toContainText('门店 ¥5.00')
  await expect(panel).not.toContainText('对外')
  await panel.getByRole('button',{name:'确认出场'}).click()
  await expect(panel).toContainText('已出场 · 收费停车')
  await expect(panel).toContainText('自行离场')
  await expect(panel).toContainText('门店 ¥5.00')
  await panel.getByLabel('收取停车费').uncheck()
  await panel.getByRole('button',{name:'确认入场'}).click()
  const free = panel.locator('article').filter({hasText:'免费停车'})
  await expect(free).toContainText('停车中 · 免费停车')
  await free.getByLabel('出场原因').selectOption('pickup')
  await free.getByRole('button',{name:'确认出场'}).click()
  await expect(free).toContainText('已出场 · 免费停车')
  await expect(free).toContainText('实际发车')
  await expect(free).toContainText('门店 ¥0.00')
  await expect(panel.locator('article').filter({hasText:'收费停车'})).toContainText('门店 ¥5.00')
  await panel.getByRole('button',{name:'关闭',exact:true}).last().click()
  await expect(page.getByRole('row').filter({hasText:'停车计时'+stamp}).last()).toContainText('已完成')
})

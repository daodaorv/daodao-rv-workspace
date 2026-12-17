import { expect, test } from '@playwright/test'
import { withIsolatedDatabase } from './rental-fixture'

test('partner handoff portal places a return-only order and shows the external rate', async ({page}) => {
  test.skip(process.env.VITE_HANDOFF_SERVICES_ENABLED !== 'true', '需要启用取还车服务')
  const stamp=String(Date.now())
  const phone='139'+stamp.slice(-8)
  const project='合作方收车'+stamp
  await withIsolatedDatabase(async tx=>{
    const staff=await tx.account.findUniqueOrThrow({where:{phone:'13900000000'}})
    const account=await tx.account.create({data:{phone,nickname:'合作商验收',roles:[],userType:'customer',passwordHash:staff.passwordHash}})
    const store=await tx.store.findFirstOrThrow({where:{status:'active'}})
    const partner=await tx.cooperationPartner.create({data:{partnerNo:stamp,name:'验收合作方',entityType:'company',entityName:'验收合作方',contactName:'验收',contactPhone:phone,
      status:'active',createdById:staff.id,updatedById:staff.id,stores:{create:{storeId:store.id}},accountBindings:{create:{accountId:account.id,createdById:staff.id,updatedById:staff.id}}}})
    await tx.handoffPayerDiscount.create({data:{partnerId:partner.id,version:1,discountBps:8000,actorId:staff.id}})
    await tx.handoffProject.create({data:{code:'portal_'+stamp,currentVersion:1,revisions:{create:{version:1,name:project,trigger:'return',unit:'occurrence',acceptance:'确认车况',externalCents:10000,storeCents:5000,actorId:staff.id}}}})
    await tx.handoffProject.create({data:{code:'inspect_'+stamp,currentVersion:1,revisions:{create:{version:1,name:'独立查验'+stamp,trigger:'before_pickup_48h',unit:'occurrence',acceptance:'查验清单',externalCents:1000,storeCents:500,actorId:staff.id}}}})
  })
  await page.goto('/login')
  await page.locator('input').nth(0).fill(phone)
  await page.locator('input').nth(1).fill('Passw0rd!')
  await page.getByRole('button',{name:'进入工作台'}).click()
  await expect(page).toHaveURL(/cooperation-services\/orders$/)
  await expect(page.getByRole('heading',{name:'服务单',exact:true})).toBeVisible()
  await page.route('**/api/v1/handoff-services/partner/vehicle-orders*', async route => {
    const items = ['suspended', 'settled_pending_payment', 'unmapped_state'].map((status, index) => ({
      orderNo: `状态验收-${index}`, status, pickupTime: '2027-01-01T08:00:00Z', returnTime: '2027-01-03T08:00:00Z',
      vehicle: { name: '验收车辆', licensePlate: '测A12345' }, pickupStore: { name: '验收门店' }, returnStore: { name: '验收门店' }
    }))
    await route.fulfill({ json: { code: 0, data: { items, page: 1, hasMore: false } } })
  })
  await page.getByRole('button', { name: '车辆订单' }).click()
  await expect(page.getByText('状态验收-0 · 还车异常处理中')).toBeVisible()
  await expect(page.getByText('状态验收-1 · 异常费用待补款')).toBeVisible()
  await expect(page.getByText('状态验收-2 · 状态待核对')).toBeVisible()
  await page.getByRole('button', { name: '我的服务单' }).click()
  await page.getByRole('button',{name:'新增服务单'}).click()
  await expect(page.getByLabel('付款方类型')).toHaveCount(0)
  await expect(page.getByRole('button',{name:'新增服务项目'})).toHaveCount(0)
  await page.getByLabel('外部订单号').fill('外部'+stamp)
  await page.getByLabel('车牌').fill('测A12345')
  await page.getByRole('checkbox',{name:new RegExp(project)}).check()
  await expect(page.getByLabel('计划交车时间')).toHaveCount(0)
  await page.getByLabel('计划还车时间').fill('2027-01-01T15:00')
  await page.getByRole('button',{name:'创建服务单'}).click()
  await page.getByText('外部'+stamp,{exact:false}).click()
  await expect(page.locator('details[open]')).toContainText('100.00')
  await expect(page.locator('details[open]')).toContainText('8折')
  await expect(page.locator('details[open]')).toContainText('预计应付 ¥80.00')
  await expect(page.locator('details[open]')).not.toContainText('50.00')
  await page.getByRole('button',{name:'新增服务单'}).click()
  const externalOrderNo='查验'+stamp
  await page.getByLabel('外部订单号').fill(externalOrderNo)
  await page.getByLabel('车牌').fill('临时查验车')
  await page.getByRole('checkbox',{name:new RegExp('独立查验'+stamp)}).check()
  await page.getByLabel('独立查验'+stamp+'约定查验时间').fill('2028-04-03T09:00')
  await page.getByRole('button',{name:'创建服务单'}).click()
  await expect(page.locator('summary').filter({hasText:externalOrderNo})).toBeVisible()
  await withIsolatedDatabase(async tx=>{
    const order=await tx.handoffServiceOrder.findFirstOrThrow({where:{externalOrderNo},include:{lines:true}})
    expect(order.plannedPickupAt).toBeNull()
    expect(order.lines[0].dueAt?.toISOString()).toBe(await page.evaluate(()=>new Date('2028-04-03T09:00').toISOString()))
  })
})

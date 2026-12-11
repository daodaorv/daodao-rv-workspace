import { test, expect } from '@playwright/test'

let session:{token:string;refreshToken:string;user:Record<string,unknown>}
// Both scenarios exercise the same headquarters role against one isolated API.
test.beforeAll(async({request})=>{
  if(process.env.VITE_HANDOFF_SERVICES_ENABLED!=='true')return
  const login=await request.post(process.env.ADMIN_CONSOLE_E2E_API_BASE_URL+'/v1/auth/login',{data:{phone:'13900000000',password:'Passw0rd!'}})
  expect(login.ok(),await login.text()).toBeTruthy()
  session=(await login.json()).data
})

test('handoff schedule moves inventory only after a successful edit', async ({page,request})=>{
  test.skip(process.env.VITE_HANDOFF_SERVICES_ENABLED!=='true','需启用取还车服务')
  const api=process.env.ADMIN_CONSOLE_E2E_API_BASE_URL
  const headers={authorization:'Bearer '+session.token}
  const base=api+'/admin/v1/handoff-services', code='sched_'+Date.now(), plate='浙A-RV001'
  const project=await request.post(base+'/projects',{headers,data:{code,name:'改期收车',unit:'occurrence',acceptance:'验收',externalCents:100,storeCents:50,trigger:'return'}})
  expect(project.ok(),await project.text()).toBeTruthy()
  function create(slot:string,no:string){return request.post(base+'/orders',{headers,data:{requestKey:crypto.randomUUID(),externalOrderNo:no,vehiclePlate:plate,payer:{type:'temporary',name:'测试',contact:'验收'},inventoryStartAt:slot+'T01:00:00Z',plannedReturnAt:slot+'T10:00:00Z',lines:[{code,version:1,storeId:'store_hz_001'}]}})}
  const old='2094-07-10', next='2094-07-15', initial=await create(old,code)
  expect(initial.ok(),await initial.text()).toBeTruthy()
  await page.addInitScript(s=>localStorage.setItem('daodao-admin-auth',JSON.stringify(s)),{token:session.token,refreshToken:session.refreshToken,profile:session.user})
  await page.goto('/value-fees/handoff-services'); await page.getByRole('tab',{name:'服务单'}).click()
  await page.getByRole('row').filter({hasText:code}).getByRole('button',{name:'改期／换车'}).click()
  const dialog=page.getByRole('dialog')
  async function save(slot:string){
  for(const [label,hour] of [['库存占用开始','01'],['库存占用结束','10'],['计划还车','10']]){
    const value=await page.evaluate(iso=>{const d=new Date(iso);return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16)},slot+'T'+hour+':00:00Z')
    await dialog.getByLabel(new RegExp(label)).fill(value)
  }
  await dialog.getByLabel('变更原因').fill('验证新旧时段占用'); await dialog.getByRole('button',{name:'保存变更'}).click()
  }
  const occupied='2094-07-12', blocker=await create(occupied,code+'-已有委托')
  expect(blocker.ok(),await blocker.text()).toBeTruthy()
  await save(occupied)
  await expect(dialog.getByRole('alert')).toContainText('占用')
  expect((await create(old,code+'-检查原占用')).status()).toBe(409)
  await save(next)
  await expect(dialog).not.toBeVisible()
  expect((await create(next,code+'-冲突')).status()).toBe(409)
  const reclaimed=await create(old,code+'-旧档期'); expect(reclaimed.ok(),await reclaimed.text()).toBeTruthy()
})

test('handoff standalone inspection keeps pickup empty through creation and rescheduling',async({page,request})=>{
  test.skip(process.env.VITE_HANDOFF_SERVICES_ENABLED!=='true','需启用取还车服务')
  const api=process.env.ADMIN_CONSOLE_E2E_API_BASE_URL, stamp=String(Date.now()), code='inspect_'+stamp, name='专项'+stamp
  const headers={authorization:'Bearer '+session.token}, base=api+'/admin/v1/handoff-services'
  expect((await request.post(base+'/projects',{headers,data:{code,name,unit:'occurrence',acceptance:'查验',externalCents:100,storeCents:50,trigger:'before_pickup_48h'}})).ok()).toBeTruthy()
  await page.addInitScript(s=>localStorage.setItem('daodao-admin-auth',JSON.stringify(s)),{token:session.token,refreshToken:session.refreshToken,profile:session.user})
  await page.goto('/value-fees/handoff-services'); await page.getByRole('tab',{name:'服务单',exact:true}).click()
  await page.getByRole('button',{name:'新建外部服务单'}).click()
  const dialog=page.getByRole('dialog'), no='独立-'+stamp
  await dialog.getByLabel('外部订单号').fill(no);await dialog.getByLabel('车牌').fill('临查车')
  await dialog.getByLabel('付款方类型').selectOption('temporary');await dialog.getByLabel('委托方名称').fill('测试');await dialog.getByLabel('联系方式').fill('线下')
  await dialog.getByRole('checkbox',{name}).check();await dialog.getByLabel('执行门店').selectOption({index:1})
  const at=name+'约定查验时间', initial='2090-01-02T10:00', later='2090-01-04T11:15'
  await dialog.getByLabel(at).fill(initial);await dialog.getByRole('button',{name:'创建服务单'}).click()
  await page.getByRole('row').filter({hasText:no}).getByRole('button',{name:'改期／换车'}).click()
  await expect(dialog.getByLabel('计划交车',{exact:false})).toHaveValue('');await expect(dialog.getByLabel(at)).toHaveValue(new RegExp('^'+initial))
  await dialog.getByLabel(at).fill(later);await dialog.getByLabel('变更原因').fill('调整独立查验时间');await dialog.getByRole('button',{name:'保存变更'}).click()
  await expect(dialog).not.toBeVisible()
  const result=await request.get(base+'/orders',{headers,params:{externalOrderNo:no}});expect(result.ok()).toBeTruthy()
  const [saved]=(await result.json()).data.items;expect(saved.plannedPickupAt).toBeNull();expect(saved.lines[0].dueAt).toBe(await page.evaluate(v=>new Date(v).toISOString(),later))
})

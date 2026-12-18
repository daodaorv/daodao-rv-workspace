import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import path from 'node:path'
import { existsSync } from 'node:fs'

// Opt-in browser check: serve a prebuilt H5 bundle and forward partner API requests to the isolated Fastify listener.
export async function verifyPartnerH5(api: string, dist: string, phone: string, password: string) {
  const { chromium } = createRequire(new URL('../../../admin-console/package.json', import.meta.url))('playwright') as typeof import('../../../admin-console/node_modules/playwright/index.js')
  const browser = await chromium.launch({ channel: process.env.HANDOFF_BROWSER_CHANNEL || 'msedge' })
  try {
    const timeZone = 'Asia/Shanghai'
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, timezoneId: timeZone })
    const date = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
    // UniApp pickers default to the browser clock when opening a new form.
    await page.clock.setFixedTime(new Date(`${date}T12:00:00+08:00`))
    await page.route('**/*', async route => {
      const url = new URL(route.request().url())
      const partnerPath = '/v1/handoff-services/partner/'
      const offset = url.pathname.indexOf(partnerPath)
      if (offset >= 0) {
        const response = await route.fetch({ url: api+'/api'+url.pathname.slice(offset)+url.search, maxRedirects: 0 })
        return route.fulfill({ response })
      }
      if (url.origin !== 'http://localhost:5198') return route.abort()
      const file = path.resolve(dist, '.'+(url.pathname === '/' ? '/index.html' : url.pathname))
      if (!file.startsWith(path.resolve(dist)+path.sep) || !existsSync(file)) return route.abort()
      return route.fulfill({ path: file })
    })
    await page.goto('http://localhost:5198/#/pages/cooperation/handoff')
    await page.locator('input').nth(0).fill(phone)
    await page.locator('input').nth(1).fill(password)
    await page.locator('uni-button').filter({ hasText: /^登录$/ }).click()
    await page.getByText(/RETURN-ONLY · 测试牌/).waitFor()
    await page.getByText(/预计应付 ¥60\.00/).waitFor()
    await page.getByText('新建服务委托',{exact:true}).click()
    await page.getByText(/选择 · 仅收车/).click()
    await page.getByText(/约定还车时间/).first().waitFor()
    await page.locator('input').nth(0).fill('H5-RETURN-ONLY')
    await page.locator('input').nth(1).fill('测H5')
    for (const label of ['选择日期','选择时间']) {
      await page.getByText('约定还车时间（北京时间）',{exact:true}).locator('..').getByText(label,{exact:true}).click()
      await page.locator('.uni-picker-toggle .uni-picker-action-confirm').click()
    }
    await page.getByText('提交委托',{exact:true}).click()
    await page.getByText('H5-RETURN-ONLY · 测H5',{exact:true}).waitFor()
    let firstHold: { vehiclePlate: string; inventoryStartAt: string; inventoryEndAt: string; requestKey: string } | undefined
    for (const [orderNo, expectedStatus] of [['H5-FLEET', 200], ['H5-CONFLICT', 409]] as const) {
      await page.getByText('新建服务委托',{exact:true}).click()
      await page.getByText(/选择 · 仅收车/).click()
      await page.locator('input').nth(0).fill(orderNo)
      await page.locator('input').nth(1).fill('粤H5TEST')
      for (const [field,years] of [['约定还车时间',1],['库存占用开始（默认取交车时间）',0],['库存占用结束（默认取还车时间）',2]] as const) {
        const row=page.getByText(field+'（北京时间）',{exact:true}).locator('..')
        for(const label of ['选择日期','选择时间']) {
          await row.getByText(label,{exact:true}).click()
          if(label==='选择日期') {
            const year=page.locator('.uni-picker-toggle .uni-picker-view-group').first()
            for(let i=0;i<years;i++) await year.dispatchEvent('wheel',{deltaY:100})
          }
          await page.locator('.uni-picker-toggle .uni-picker-action-confirm').click()
        }
      }
      const submission=page.waitForResponse(r=>r.request().method()==='POST' && new URL(r.url()).pathname.endsWith('/partner/orders'))
      await page.getByText('提交委托',{exact:true}).click()
      const response=await submission
      const { vehiclePlate, inventoryStartAt, inventoryEndAt, requestKey } = response.request().postDataJSON()
      assert.equal(response.status(), expectedStatus, `${orderNo}: ${await response.text()}`)
      assert.ok(inventoryStartAt && inventoryEndAt && requestKey)
      if (firstHold) {
        assert.equal(vehiclePlate, firstHold.vehiclePlate)
        assert.equal(inventoryStartAt, firstHold.inventoryStartAt)
        assert.equal(inventoryEndAt, firstHold.inventoryEndAt)
        assert.notEqual(requestKey, firstHold.requestKey)
      } else {
        firstHold = { vehiclePlate, inventoryStartAt, inventoryEndAt, requestKey }
      }
      await page.getByText(orderNo==='H5-FLEET'?'H5-FLEET · 粤H5TEST':'车辆在所选时段已被占用',{exact:true}).waitFor({timeout:5000})
    }
  } finally { await browser.close() }
}

import { createRequire } from 'node:module'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import { renderAcceptancePrint } from '../backend/src/services/acceptance-print.js'
import { emptyAcceptanceContent } from '../backend/src/services/vehicle-acceptance-content.js'

const require = createRequire(new URL('../admin-console/package.json', import.meta.url))
const { chromium } = require('@playwright/test')
const browser = await chromium.launch({ channel: process.env.ACCEPTANCE_TEST_BROWSER || 'msedge', headless: true })
const output = mkdtempSync(path.join(tmpdir(), 'rv-acceptance-print-'))
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 1000 } })
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 720; canvas.height = 400
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#edf1f5'; ctx.fillRect(0, 0, 720, 400)
    ctx.strokeStyle = '#24344b'; ctx.lineWidth = 4; ctx.strokeRect(90, 110, 500, 180)
    ctx.strokeRect(120, 140, 150, 70); ctx.strokeRect(360, 140, 120, 70)
    ctx.beginPath();ctx.arc(190,300,35,0,Math.PI*2);ctx.arc(500,300,35,0,Math.PI*2);ctx.stroke()
    ctx.fillStyle = '#24344b'; ctx.font = '24px sans-serif'; ctx.fillText('验收打印测试示意图（非真实车况）', 100, 60)
    return canvas.toDataURL('image/png')
  })
  const content = emptyAcceptanceContent()
  content.mileage = 12345; content.conclusion = 'normal'; content.checks.forEach(c => { c.result = 'normal'; c.remark = '现场已核对' })
  content.photos = ['front', 'rear', 'left', 'right', 'interior', 'dashboard'].map((position, index) => ({ assetId: `p${index}`, position: position as typeof content.photos[number]['position'], remark: `第${index + 1}张：中文说明及长文本检查。` }))
  content.remark = '<script>window.bad=true</script> 应作为文字显示，不得执行。'
  for (const format of ['a4', 'thermal80'] as const) {
    const html = renderAcceptancePrint({ format, content, photos: Object.fromEntries(content.photos.map(p => [p.assetId, image])), taskNo: '验收-TEST-001', orderNo: '订单-TEST-001', action: 'pickup', licensePlate: '浙A12345', version: 2, contentHash: 'a'.repeat(64), signatures: [] })
    await page.setContent(html, { waitUntil: 'load' })
    await page.emulateMedia({ media: 'print' })
    assert.equal(await page.locator('h1').textContent(), format === 'a4' ? '车辆交接验收单' : '车辆交接清单（摘要）')
    assert.equal(await page.locator('img').count(), format === 'a4' ? 6 : 0)
    assert.equal(await page.locator('script').count(), 0)
    const pageSize = await page.evaluate(() => {
      const rule = Array.from(document.styleSheets[0].cssRules).find(r => r instanceof CSSPageRule) as CSSPageRule | undefined
      return rule?.style.getPropertyValue('size')
    })
    assert.equal(pageSize, format === 'a4' ? 'a4' : 'auto')
    assert.equal(await page.evaluate(() => Array.from(document.images).every(i => i.complete && i.naturalWidth > 0)), true)
    assert.equal(await page.evaluate(() => document.body.scrollWidth <= document.body.clientWidth + 2), true)
    await page.screenshot({ path: path.join(output, `${format}.png`), fullPage: true })
    const pdfPath = path.join(output, format + '.pdf')
    if (format === 'a4') {
      await page.pdf({ path: pdfPath, preferCSSPageSize: true, printBackground: true })
    } else {
      await page.setViewportSize({ width: 272, height: 1000 })
      const contentHeight = await page.locator('body').evaluate(body => Math.ceil(body.getBoundingClientRect().bottom))
      await page.pdf({ path: pdfPath, width: '80mm', height: (contentHeight + 40) + 'px', printBackground: true })
    }
  }
  console.log(`A4及80mm真实浏览器布局检查通过；截图与 PDF：${output}`)
  console.log('未验证实体打印及纸质签署效力。')
} finally { await browser.close() }

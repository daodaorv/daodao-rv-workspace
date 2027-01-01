import { readFile, realpath, stat, mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { parseArgs } from 'node:util'

const headings = new Map([
  ['/login', '登录管理端'], ['/dashboard', '运营工作台'],
  ['/orders', '租赁订单处理台'], ['/system/settings', '地图、支付与基础平台参数'],
  ['/cooperation-services/orders', '服务单'], ['/campsite/resources', '营地与营位配置'],
  ['/tour/resources', '可售旅游产品与团期'], ['/content/home', '小程序页面装修']
])
const viewports = [{ width: 1440, height: 900 }, { width: 1280, height: 800 }, { width: 1024, height: 768 }]
const resourceRoutes = new Set(['/campsite/resources', '/tour/resources'])
const mime = new Map(Object.entries({
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.avif': 'image/avif'
}))
const profile = {
  id: 'audit-admin', nickname: '视觉巡检员', realName: '视觉巡检员', avatar: '', phone: '13800000000', gender: 0,
  roles: [{ id: 1, code: 'platform_admin', name: '平台管理员', type: 'admin' }],
  permissions: [
    'dashboard.view', 'orders.view', 'system.settings.manage', 'cooperation.partners.manage',
    'handoff.orders.view', 'handoff.orders.create', 'campsite.resources.manage',
    'tour.resources.manage', 'content.page_decoration.manage'
  ]
}
const order = {
  id: 'audit-order', orderNo: 'DD20261226001', status: 'pending', statusText: '待付款',
  contactName: '陈女士', vehicleName: '旅居四座房车', pickupStoreName: '杭州西溪门店', returnStoreName: '杭州西溪门店',
  totalAmount: 980, actualAmount: 980, createdAt: '2026-12-26T08:00:00+08:00', pickupTime: '2026-12-28T10:00:00+08:00',
  returnTime: '2026-12-29T16:00:00+08:00'
}
const orderError = '订单列表加载失败，请稍后重试'

function ordersPayload(state) {
  const orders = state === 'normal' ? [order] : []
  return {
    orders,
    summary: {
      evaluatedAt: '2026-12-26T09:00:00+08:00',
      statusCounts: { all: orders.length, pending: orders.length, paid: 0, pickup: 0, return: 0, completed: 0, aftersale: 0 },
      operationCounts: { payment_review: 0, order_confirm: 0, pickup_handover: 0, return_handover: 0, aftersale: 0, overdue: 0 },
      riskQueue: []
    },
    pagination: { current: 1, pageSize: 20, total: orders.length, pages: orders.length ? 1 : 0 }
  }
}

const decorationHome = {
  key: 'home', title: '小程序首页', channel: 'miniprogram', description: '首页装修巡检', status: 'draft',
  publishedVersionNo: null, publishedAt: null, createdAt: order.createdAt, updatedAt: order.createdAt,
  blocks: [], versions: []
}

const responses = new Map([
  ['/api/v1/agreements/published', {
    consentRecordingEnabled: true,
    documents: [
      { businessType: 'user_agreement', title: '服务协议', version: 1, pdfPath: '/v1/agreements/user-agreement.pdf' },
      { businessType: 'privacy_policy', title: '隐私政策', version: 1, pdfPath: '/v1/agreements/privacy-policy.pdf' }
    ]
  }],
  ['/api/v1/users/profile', profile],
  ['/api/v1/auth/workspace', { scope: 'headquarters', currentStoreId: null, stores: [] }],
  ['/api/admin/v1/workbench', {
    summary: { total: 12, pending: 4, accepted: 2, inProgress: 3, completed: 3, unassigned: 1, pendingPaymentReviews: 2, pendingWalletWithdrawals: 1 },
    recentTasks: []
  }],
  ['/api/admin/v1/handoff-services/orders', { items: [], page: 1, hasMore: false }],
  ['/api/admin/v1/campsites', []],
  ['/api/admin/v1/campsites/store-options', []],
  ['/api/admin/v1/tours', []],
  ['/api/admin/v1/content/pages', { pages: [decorationHome] }],
  ['/api/admin/v1/content/pages/home', decorationHome],
  ['/api/ops/v1/handoff-notifications', { notifications: [], items: [], total: 0 }],
  ['/api/admin/v1/system/settings', { settings: [] }],
  ['/api/admin/v1/system/settings/map/health', { keys: [], availableCount: 0 }]
])

function within(root, path) {
  const tail = relative(root, path)
  return tail !== '..' && !tail.startsWith(`..${sep}`) && !isAbsolute(tail)
}

async function assetPath(root, rawUrl, index) {
  const pathname = decodeURIComponent(rawUrl.split('?')[0])
  if (!pathname.startsWith('/') || pathname.includes('\\') || pathname.includes(':') || pathname.includes('\0') || pathname.split('/').includes('..')) return null
  const candidate = resolve(root, `.${pathname}`)
  if (!within(root, candidate)) return null
  try {
    const actual = await realpath(candidate)
    if (!within(root, actual)) return null
    if ((await stat(actual)).isFile()) return actual
  } catch (error) {
    if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error
  }
  return extname(pathname) ? null : index
}

async function serve(root) {
  const index = await realpath(join(root, 'index.html'))
  if (!within(root, index)) throw new Error('入口文件超出构建目录')
  const server = createServer(async (request, response) => {
    try {
      if (!['GET', 'HEAD'].includes(request.method)) {
        response.writeHead(405).end()
        return
      }
      const asset = await assetPath(root, request.url, index)
      if (!asset) {
        response.writeHead(404).end()
        return
      }
      const content = await readFile(asset)
      response.writeHead(200, { 'Content-Type': mime.get(extname(asset)) ?? 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' })
      response.end(request.method === 'HEAD' ? undefined : content)
    } catch (error) {
      response.writeHead(error instanceof URIError ? 400 : 500).end()
    }
  })
  await new Promise((done, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', done)
  })
  return server
}

async function inspect(page) {
  return page.evaluate(() => {
    const root = document.documentElement
    const styles = getComputedStyle(root)
    const tokens = ['--dd-orange-600', '--dd-teal-700', '--dd-space-4']
    const buttons = [...document.querySelectorAll('button, [role="button"]')].filter(button => {
      const bounds = button.getBoundingClientRect()
      return bounds.width > 0 && bounds.height > 0 && getComputedStyle(button).visibility === 'visible'
    })
    const horizontalOverflowPx = Math.max(0, root.scrollWidth - root.clientWidth)
    return {
      horizontalOverflow: horizontalOverflowPx > 0, horizontalOverflowPx,
      brokenImages: [...document.images].filter(image => image.complete && image.naturalWidth === 0).map(image => image.currentSrc || image.src),
      tokens: Object.fromEntries(tokens.map(name => [name, styles.getPropertyValue(name).trim()])),
      headings: [...document.querySelectorAll('h1, h2')].filter(element => element.getClientRects().length)
        .map(element => ({ text: element.textContent.trim(), fontSize: getComputedStyle(element).fontSize })),
      orangeButtons: buttons.filter(button => getComputedStyle(button).backgroundColor === 'rgb(255, 138, 31)')
        .map(button => button.textContent.trim()),
      selectedSegments: [...document.querySelectorAll('.el-radio-button.is-active .el-radio-button__inner')].map(element => ({
        text: element.textContent.trim(), background: getComputedStyle(element).backgroundColor, color: getComputedStyle(element).color
      })),
      toolbar: (() => {
        const bar = document.querySelector('.toolbar')
        const actions = bar?.querySelector('.toolbar__actions')
        if (!actions) return null
        const heading = bar.querySelector('h2')
        const row = [heading?.parentElement, ...actions.children].filter(Boolean)
          .map(element => element.getBoundingClientRect()).filter(rect => rect.height > 0)
        const singleRow = row.length > 1 && Math.max(...row.map(rect => rect.top)) < Math.min(...row.map(rect => rect.bottom))
        return { width: bar.clientWidth, height: bar.clientHeight, actionsWidth: actions.clientWidth,
          singleRow,
          headingTop: heading?.getBoundingClientRect().top,
          buttons: [...actions.querySelectorAll('button')].map(button => ({
            text: button.textContent.trim(), width: button.offsetWidth, top: button.getBoundingClientRect().top
          })) }
      })(),
      recentAmount: (() => {
        const table = document.querySelector('.recent-orders .el-table')
        const header = [...(table?.querySelectorAll('th') ?? [])].find(cell => cell.textContent.trim() === '金额')
        const cell = table?.querySelector('tbody tr')?.children[header?.cellIndex]
        const scroller = table?.querySelector('.el-scrollbar__wrap')
        if (!scroller || !cell) return null
        const right = scroller.getBoundingClientRect().right
        const before = cell.getBoundingClientRect().right <= right
        const scrollWidth = scroller.scrollWidth
        const clientWidth = scroller.clientWidth
        scroller.scrollLeft = scrollWidth - clientWidth
        const after = cell.getBoundingClientRect().right <= right
        scroller.scrollLeft = 0
        return { before, after, scrollWidth, clientWidth }
      })(),
      bodyFontSize: getComputedStyle(document.body).fontSize,
      visibleButtons: buttons.length,
      fullyWithinViewportWidth: buttons.filter(button => {
        const { left, right } = button.getBoundingClientRect()
        return left >= 0 && right <= root.clientWidth
      }).length
    }
  })
}

function contrast(foreground, background) {
  const luminance = color => color.match(/\d+/g).slice(0, 3).map(value => Number(value) / 255)
    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
    .reduce((total, value, index) => total + value * [0.2126, 0.7152, 0.0722][index], 0)
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a)
  return Math.round(100 * (values[0] + 0.05) / (values[1] + 0.05)) / 100
}

async function inspectLogin(page, outDir, screenshot) {
  const button = page.getByRole('button', { name: '进入工作台', exact: true })
  const states = {}
  async function record(state) {
    // Allow the actual pointer-triggered color transition to finish before sampling.
    const sample = await button.evaluate(async element => {
      await Promise.allSettled(element.getAnimations().map(animation => animation.finished))
      const style = getComputedStyle(element)
      return { color: style.color, background: style.backgroundColor, fontSize: style.fontSize,
        outline: style.outline, focusVisible: element.matches(':focus-visible') }
    })
    states[state] = { ...sample, contrast: contrast(sample.color, sample.background) }
    await page.screenshot({ path: join(outDir, screenshot.replace('.png', '-' + state + '.png')), animations: 'disabled' })
  }
  await record('default')
  await button.hover()
  await record('hover')
  await page.mouse.down()
  await record('active')
  await page.mouse.move(0, 0)
  await page.mouse.up()
  await page.getByPlaceholder('请输入手机号').focus()
  for (let index = 0; index < 12 && !await button.evaluate(element => element === document.activeElement); index++) {
    await page.keyboard.press('Tab')
  }
  await record('focus')
  await button.evaluate(element => { element.disabled = true })
  await record('disabled')
  await button.evaluate(element => { element.disabled = false })
  return states
}

async function inspectSidebar(page, outDir, screenshot) {
  const sidebar = page.locator('.sidebar')
  const expanded = (await sidebar.boundingBox()).width
  const toggle = page.getByRole('button', { name: '折叠侧栏' })
  await toggle.focus()
  await page.keyboard.press('Enter')
  const collapsed = (await sidebar.boundingBox()).width
  await page.waitForFunction(() => document.querySelector('.brand-square')?.naturalWidth > 0)
  const logo = await sidebar.locator('.brand-square').evaluate(element => ({
    width: element.getBoundingClientRect().width, height: element.getBoundingClientRect().height,
    naturalWidth: element.naturalWidth, naturalHeight: element.naturalHeight
  }))
  const menu = sidebar.locator('.nav__group-button').first()
  await page.keyboard.press('Tab')
  const keyboardHint = await menu.evaluate(element => ({ focused: element.matches(':focus-visible'),
    title: element.title, rendered: getComputedStyle(element, '::after').content }))
  await page.keyboard.press('Shift+Tab')
  const labels = await sidebar.locator('.nav__group-button').evaluateAll(elements => elements.map(element => element.title))
  await page.screenshot({ path: join(outDir, screenshot.replace('.png', '-collapsed.png')), animations: 'disabled' })
  await page.keyboard.press('Space')
  const restored = (await sidebar.boundingBox()).width
  const dashboard = page.url()
  const activations = []
  for (const key of ['Enter', 'Space']) {
    await page.goto(dashboard, { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: '折叠侧栏' }).press('Enter')
    const group = sidebar.getByRole('button', { name: '租赁运营', exact: true })
    await group.focus()
    const focusedWhileCollapsed = await group.evaluate(element => element.matches(':focus-visible') && element === document.activeElement)
    await page.keyboard.press(key)
    const groupExpanded = await group.getAttribute('aria-expanded') === 'true' && (await sidebar.boundingBox()).width === 224
    const groupFocusRetained = await group.evaluate(element => element === document.activeElement)
    const link = sidebar.locator('a[href="/orders"]')
    await page.keyboard.press('Tab')
    const linkFocused = await link.evaluate(element => element.matches(':focus-visible') && element === document.activeElement)
    await page.screenshot({ path: join(outDir, screenshot.replace('.png', `-group-${key.toLowerCase()}.png`)), animations: 'disabled' })
    await page.keyboard.press('Enter')
    await page.waitForURL(url => url.pathname === '/orders')
    await page.getByRole('heading', { name: '租赁订单处理台', exact: true }).waitFor()
    const linkRemainsFocused = await link.evaluate(element => element === document.activeElement)
    const routeActive = await link.getAttribute('aria-current') === 'page'
    await page.screenshot({ path: join(outDir, screenshot.replace('.png', `-route-${key.toLowerCase()}.png`)), animations: 'disabled' })
    activations.push({ key, focusedWhileCollapsed, groupExpanded, groupFocusRetained, linkFocused, linkRemainsFocused, routeActive, path: new URL(page.url()).pathname })
  }
  return { expanded, collapsed, logo, labels, keyboardHint, restored, activations }
}

async function inspectSecondaryButtons(page, outDir, screenshot) {
  const variants = [['link', '链接'], ['text', '文字'], ['plain', '线框'], ['dashed', '虚线']]
  // Render a probe using the installed Element Plus class contract and the built application CSS.
  await page.evaluate(items => {
    const fixture = document.createElement('section')
    fixture.id = 'secondary-button-audit'
    fixture.style.cssText = 'position:fixed;top:12px;right:12px;padding:12px;background:#fff;z-index:10000'
    for (const [variant, label] of items) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = `el-button el-button--primary is-${variant}`
      button.id = `audit-${variant}`
      button.textContent = label + '按钮'
      fixture.append(button)
    }
    document.body.append(fixture)
  }, variants)
  const results = {}
  for (const [variant] of variants) {
    const button = page.locator(`#audit-${variant}`)
    await button.hover()
    const sample = await button.evaluate(async element => {
      await Promise.allSettled(element.getAnimations().map(animation => animation.finished))
      const style = getComputedStyle(element)
      return { color: style.color, background: style.backgroundColor, border: style.borderColor,
        surface: getComputedStyle(element.parentElement).backgroundColor,
        light3: style.getPropertyValue('--el-color-primary-light-3').trim() }
    })
    const background = sample.background === 'rgba(0, 0, 0, 0)' ? sample.surface : sample.background
    results[variant] = { ...sample, contrast: contrast(sample.color, background) }
    await page.screenshot({ path: join(outDir, screenshot.replace('.png', `-secondary-${variant}.png`)), animations: 'disabled' })
  }
  return results
}

async function capture(browser, origin, outDir, path, viewport, state, index) {
  const context = await browser.newContext({ viewport, locale: 'zh-CN', timezoneId: 'Asia/Shanghai', serviceWorkers: 'block' })
  try {
    const page = await context.newPage()
    const consoleErrors = []
    const pageErrors = []
    const unhandledApi = []
    page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    page.on('pageerror', error => pageErrors.push(error.message))
    await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
    await page.route('**/api/**', async route => {
      const { pathname } = new URL(route.request().url())
      const headers = {
        'access-control-allow-origin': origin,
        'access-control-allow-methods': 'GET, OPTIONS',
        'access-control-allow-headers': 'authorization, content-type'
      }
      if (route.request().method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers })
        return
      }
      if (pathname === '/api/v1/auth/refresh-token' && route.request().method() === 'POST') {
        const data = path === '/login' ? null : { token: 'audit-mock-token' }
        await route.fulfill({ headers, json: { code: 0, message: '成功', data } })
        return
      }
      const isOrders = pathname === '/api/admin/v1/orders'
      const data = isOrders ? ordersPayload(state) : responses.get(pathname)
      if (route.request().method() !== 'GET' || !data) {
        unhandledApi.push(`${route.request().method()} ${pathname}`)
        await route.fulfill({ status: 501, headers, json: { code: 501, message: '巡检未配置该接口' } })
      } else if (isOrders && state === 'error') {
        await route.fulfill({ status: 500, headers, json: { code: 500, message: orderError } })
      } else {
        await route.fulfill({ headers, json: { code: 0, message: '成功', data } })
      }
    })
    // The dashboard is the app shell's index route at the frozen baseline.
    const targetPath = path === '/dashboard' ? '/' : path
    await page.goto(new URL(targetPath, origin).href, { waitUntil: 'networkidle' })
    let readinessError = null
    try {
      const title = headings.get(path)
      await page.getByRole('heading', title ? { name: title, exact: true } : {}).first().waitFor({ timeout: 5000 })
      if (path === '/login') await page.getByRole('link', { name: /阅读服务协议/ }).waitFor({ timeout: 5000 })
      const orderText = { normal: order.orderNo, empty: '暂无订单数据', error: orderError }
      if (path === '/orders') await page.getByText(orderText[state], { exact: true }).first().waitFor({ timeout: 5000 })
      await page.evaluate(() => document.fonts.ready)
    } catch (error) {
      readinessError = error.message
    }
    const diagnostics = await inspect(page)
    const finalUrl = page.url()
    const screenshot = `${index + 1}-${path.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '') || 'root'}-${viewport.width}x${viewport.height}-${state}.png`
    await page.screenshot({ path: join(outDir, screenshot), animations: 'disabled' })
    const loginStates = path === '/login' ? await inspectLogin(page, outDir, screenshot) : null
    const secondaryButtons = path === '/login' && viewport.width === 1280 ? await inspectSecondaryButtons(page, outDir, screenshot) : null
    const sidebar = targetPath === '/' && !readinessError ? await inspectSidebar(page, outDir, screenshot) : null
    return {
      loginStates, sidebar, secondaryButtons,
      path, targetPath, viewport, state, finalUrl, unexpectedLogin: path !== '/login' && new URL(finalUrl).pathname === '/login',
      routeMismatch: new URL(finalUrl).pathname !== targetPath,
      readinessError, consoleErrors, pageErrors, unhandledApi, screenshot, ...diagnostics
    }
  } finally {
    await context.close()
  }
}

const { values } = parseArgs({ options: {
  dist: { type: 'string', default: 'admin-console/dist' }, 'out-dir': { type: 'string' },
  routes: { type: 'string', default: [...headings.keys()].join(',') }
} })
const routes = values.routes.split(',').map(path => path.trim())
if (routes.some(path => !/^\/(?:[\w-]+\/)*[\w-]*$/.test(path))) throw new Error('路由必须是站内路径')
const require = createRequire(new URL('../admin-console/package.json', import.meta.url))
let browser
let server
try {
  const { chromium } = require('playwright')
  const bundled = await stat(chromium.executablePath()).then(file => file.isFile(), () => false)
  browser = await chromium.launch(bundled ? {} : { channel: 'chrome' })
  const outDir = values['out-dir'] ? resolve(values['out-dir']) : await mkdtemp(join(tmpdir(), 'ddrv-ui-audit-'))
  await mkdir(outDir, { recursive: true })
  server = await serve(await realpath(values.dist))
  const origin = `http://127.0.0.1:${server.address().port}`
  const cases = routes.flatMap(path => viewports.map(viewport => ({ path, viewport, state: 'normal' })))
  if (routes.includes('/orders')) {
    for (const state of ['empty', 'error']) {
      for (const viewport of viewports) cases.push({ path: '/orders', viewport, state })
    }
  }
  const results = []
  for (const [index, { path, viewport, state }] of cases.entries()) {
    results.push(await capture(browser, origin, outDir, path, viewport, state, index))
  }
  const missingSpace = results.some(result => !result.tokens['--dd-space-4'])
  const violations = results.flatMap(result => {
    const label = `${result.targetPath} ${result.viewport.width}px ${result.state}`
    const errors = []
    if (headings.has(result.path) && result.orangeButtons.length > 1) errors.push(`${label}：实心橙主操作超过一个（${result.orangeButtons.join('、')}）`)
    if (resourceRoutes.has(result.path) && result.viewport.width >= 1280 && result.toolbar?.singleRow !== true) errors.push(`${label}：资源工具栏未保持单行`)
    if (result.sidebar?.activations.some(({ key: _key, path, ...checks }) => path !== '/orders' || Object.values(checks).some(passed => !passed))) errors.push(`${label}：侧栏键盘展开、导航或焦点断言失败`)
    if (result.secondaryButtons && Object.values(result.secondaryButtons).some(sample => sample.contrast < 4.5 || sample.light3 !== '#FFB056' || sample.background === 'rgb(224, 112, 16)')) errors.push(`${label}：非实心主色按钮悬停样式断言失败`)
    return errors
  })
  const summary = [
    '# PC 管理端视觉巡检', '', `Chromium ${browser.version()}，共 ${results.length} 张首屏截图。`, '',
    '| 路由 | 视口 | 状态 | 最终路径 | 溢出 px | 断图 | 控制台错误 | 页面异常 | 缺失 Token | 截图 |',
    '| --- | --- | --- | --- | ---: | ---: | ---: | ---: | --- | --- |',
    ...results.map(result => `| ${result.path} | ${result.viewport.width}×${result.viewport.height} | ${{ normal: '常规', empty: '空态', error: '错误态' }[result.state]} | ${new URL(result.finalUrl).pathname} | ${result.horizontalOverflowPx} | ${result.brokenImages.length} | ${result.consoleErrors.length} | ${result.pageErrors.length} | ${Object.keys(result.tokens).filter(key => !result.tokens[key]).join('、') || '无'} | [截图](./${result.screenshot}) |`),
    '', '标题与正文字号、按钮计数、控制台明细和页面就绪状态见 JSON 报告。',
    '', ...(violations.length ? violations.map(text => `- ${text}`) : ['主操作数量、宽屏工具栏、键盘导航及非实心按钮断言均通过。']),
    ...(missingSpace ? ['请检查 `admin-console/src/main.ts` 是否导入 `../../shared/ui/direction-b.css`，并确认本次 dist 由含 `--dd-space-4` 的源码重新构建。'] : []), ''
  ].join('\n')
  await writeFile(join(outDir, 'visual-audit-report.json'), JSON.stringify({ browser: browser.version(), violations, results }, null, 2) + '\n')
  await writeFile(join(outDir, 'visual-audit-summary.md'), summary)
  console.log(`巡检产物位于 ${outDir}`)
  if (violations.length || results.some(result => result.routeMismatch || result.readinessError || result.unhandledApi.length || result.pageErrors.length || result.horizontalOverflow ||
    (result.loginStates && (['default', 'hover', 'active', 'focus'].some(state => result.loginStates[state].contrast < 4.5) || !result.loginStates.focus.focusVisible ||
      result.loginStates.disabled.background === result.loginStates.default.background)) ||
    (result.sidebar && (result.sidebar.expanded !== 224 || result.sidebar.collapsed !== 64 || result.sidebar.restored !== 224 ||
      result.sidebar.logo.width !== result.sidebar.logo.height || !result.sidebar.logo.naturalWidth)))) process.exitCode = 1
} finally {
  try {
    await browser?.close()
  } finally {
    if (server) await new Promise((done, reject) => server.close(error => error ? reject(error) : done()))
  }
}

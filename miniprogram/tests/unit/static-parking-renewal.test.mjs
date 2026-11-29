import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { compileScript, parse } from '@vue/compiler-sfc'

const root = fileURLToPath(new URL('../..', import.meta.url))
const bundled = await build({
  entryPoints: [`${root}/api/hosting.ts`],
  absWorkingDir: root,
  alias: { '@': root },
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent'
})
const hosting = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`)
const originalUni = globalThis.uni
const require = createRequire(import.meta.url)

test.after(() => { globalThis.uni = originalUni })

function installRequests(handler) {
  globalThis.uni = {
    getStorageSync: () => 'test-token',
    request(options) {
      if (options.url.endsWith('/v1/logs/error')) {
        respond(options, {})
        return
      }
      handler(options)
    }
  }
}

function respond(options, data) {
  options.success({ statusCode: 200, header: {}, data: { code: 0, message: 'success', data } })
}

const plans = [
  { id: 'out-1', name: '露天月', parkingType: 'outdoor', vehicleType: 'motorhome_b', months: 1, packageFee: 90001, benefits: [] },
  { id: 'out-3', name: '露天季', parkingType: 'outdoor', vehicleType: 'motorhome_b', months: 3, packageFee: 250000, benefits: [] },
  { id: 'in-3', name: '室内季', parkingType: 'indoor', vehicleType: 'motorhome_b', months: 3, packageFee: 300000, benefits: [] },
  { id: 'other-12', name: '其他年', parkingType: 'outdoor', vehicleType: 'motorhome_c', months: 12, packageFee: 600000, benefits: [] }
]

test('renewal choices use current listed package prices for the application site and vehicle only', () => {
  const options = hosting.getStaticParkingRenewalOptions({ plan: plans[0] }, plans)
  assert.deepEqual(options.map(option => [option.months, option.packageFee]), [[1, 90001], [3, 250000]])
})

test('renewal choices omit missing cycles instead of deriving prices from the old application', () => {
  const options = hosting.getStaticParkingRenewalOptions({ plan: { ...plans[0], packageFee: 50000 } }, plans)
  assert.equal(options.some(option => option.months === 12), false)
  assert.equal(options[0].packageFee, 90001)
})

test('renewal API sends the confirmed package amount with a stable idempotency header', async () => {
  installRequests(options => {
    assert.match(options.url, /\/v1\/hosting\/static-parking\/application-1\/renew$/)
    assert.equal(options.method, 'POST')
    assert.deepEqual(options.data, { months: 3, method: 'balance', confirmedAmount: 250000, paymentPassword: '123456' })
    assert.equal(options.header['idempotency-key'], 'renew-once-1')
    respond(options, { id: 'renewal-1', months: 3, amount: 250000, status: 'PAID' })
  })
  const result = await hosting.renewStaticParking('application-1', 3, 'balance', 250000, 'renew-once-1', undefined, '123456')
  assert.equal(result.amount, 250000)
})

test('renewal API surfaces missing package conflict without a client price fallback', async () => {
  installRequests(options => {
    options.success({ statusCode: 409, header: {}, data: { code: 409, message: '当前续费周期暂无上架套餐' } })
  })
  await assert.rejects(hosting.renewStaticParking('application-1', 12, 'balance', 120000, 'renew-once-2'), /当前续费周期暂无上架套餐/)
})

async function setupPage() {
  const pageSource = readFileSync(`${root}/pages/hosting-sub/static-parking/index.vue`, 'utf8')
  const script = compileScript(parse(pageSource).descriptor, { id: 'static-parking-test' })
  const result = await build({
    stdin: { contents: script.content, resolveDir: root, sourcefile: 'static-parking-page.ts', loader: 'ts' },
    absWorkingDir: root,
    alias: { '@': root },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['vue'],
    write: false,
    logLevel: 'silent',
    plugins: [{
      name: 'uni-lifecycle-stub',
      setup(plugin) {
        plugin.onResolve({ filter: /\.vue$/ }, () => ({ path: 'component', namespace: 'test' }))
        plugin.onLoad({ filter: /^component$/, namespace: 'test' }, () => ({ contents: 'export default {}', loader: 'js' }))
        plugin.onResolve({ filter: /^@dcloudio\/uni-app$/ }, () => ({ path: 'lifecycle', namespace: 'test' }))
        plugin.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ contents: 'export const onShow = () => {}', loader: 'js' }))
      }
    }]
  })
  const module = { exports: {} }
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(require, module, module.exports)
  return module.exports.default.setup({}, { expose() {} })
}

test('page blocks renewal when the current matching period is missing', async () => {
  const page = await setupPage()
  const application = { id: 'application-1', plan: plans[0], status: 'APPROVED', paymentStatus: 'PAID' }
  page.applications.value = [application]
  installRequests(options => {
    assert.match(options.url, /\/static-parking\/plans$/)
    respond(options, { plans: [plans[2]] })
  })
  await page.beginRenew(application)
  assert.equal(page.renewalOptions.value.length, 0)
  assert.match(page.error.value, /没有可续费/)
})

test('page loads an older second-page application for renewal without reading past the last page', async () => {
  const page = await setupPage()
  const firstPage = Array.from({ length: 20 }, (_, index) => ({
    id: `recent-${index + 1}`, plan: plans[0], status: 'APPROVED', paymentStatus: 'PAID'
  }))
  const older = { id: 'older-renewable', plan: plans[0], status: 'APPROVED', paymentStatus: 'PAID' }
  const requestedPages = []
  installRequests(options => {
    if (options.url.endsWith('/static-parking/plans')) return respond(options, { plans })
    if (options.url.endsWith('/static-parking/addons')) return respond(options, { items: [] })
    if (options.url.endsWith('/v1/stores/cities')) return respond(options, [])
    if (options.url.endsWith('/static-parking/stores')) return respond(options, [])
    if (options.url.endsWith('/static-parking/applications')) {
      requestedPages.push(options.data?.page)
      const pageNumber = options.data?.page ?? 1
      if (options.data) assert.equal(options.data.pageSize, 20)
      return respond(options, {
        applications: pageNumber === 2 ? [older] : firstPage,
        pagination: { current: pageNumber, pageSize: 20, total: 21, pages: 2 }
      })
    }
    assert.fail(`Unexpected request: ${options.url}`)
  })
  await page.load()
  assert.equal(page.applications.value.length, 20)
  await page.loadMore()
  assert.equal(page.applications.value.length, 21)
  assert.equal(page.applications.value[20].id, older.id)
  await page.beginRenew(page.applications.value[20])
  assert.equal(page.renewingId.value, older.id)
  assert.ok(page.renewalOptions.value.length > 0)
  await page.loadMore()
  assert.deepEqual(requestedPages, [1, 2])
})

test('page requires fresh amount confirmation after the listed package changes', async () => {
  const page = await setupPage()
  const application = { id: 'application-1', plan: plans[0], status: 'APPROVED', paymentStatus: 'PAID' }
  page.applications.value = [application]
  let reads = 0
  installRequests(options => {
    assert.match(options.url, /\/static-parking\/plans$/)
    reads += 1
    respond(options, { plans: reads === 1 ? [plans[1]] : [{ ...plans[1], packageFee: 260000 }] })
  })
  await page.beginRenew(application)
  await page.confirmRenewal(application)
  assert.equal(reads, 2)
  assert.match(page.error.value, /价格已更新/)
})

test('page confirms the current package total, renews once, and reloads applications', async () => {
  const page = await setupPage()
  const application = { id: 'application-1', plan: plans[0], status: 'APPROVED', paymentStatus: 'PAID' }
  page.applications.value = [application]
  let confirmation = ''
  let renewalPosts = 0
  let applicationReads = 0
  installRequests(options => {
    if (options.url.endsWith('/static-parking/plans')) return respond(options, { plans: [plans[1]] })
    if (options.url.endsWith('/static-parking/application-1/renew')) {
      renewalPosts += 1
      assert.deepEqual(options.data, { months: 3, method: 'balance', confirmedAmount: 250000, paymentPassword: '123456' })
      assert.ok(options.header['idempotency-key'])
      return respond(options, { id: 'renewal-1', months: 3, amount: 250000, status: 'PAID' })
    }
    if (options.url.endsWith('/static-parking/addons')) return respond(options, { items: [] })
    if (options.url.endsWith('/v1/stores/cities')) return respond(options, [])
    if (options.url.endsWith('/static-parking/stores')) return respond(options, [])
    if (options.url.endsWith('/static-parking/applications')) {
      applicationReads += 1
      return respond(options, { applications: [application], pagination: { current: 1, pageSize: 20, total: 1, pages: 1 } })
    }
    assert.fail(`Unexpected request: ${options.url}`)
  })
  let modalCount = 0
  globalThis.uni.showModal = options => { if (options.content) confirmation = options.content; modalCount += 1; options.success({ confirm: true, content: modalCount === 2 ? '123456' : '' }) }
  globalThis.uni.showToast = () => {}
  await page.beginRenew(application)
  await page.confirmRenewal(application)
  assert.match(confirmation, /2500\.00 元/)
  assert.equal(renewalPosts, 1)
  assert.equal(applicationReads, 1)
  assert.equal(page.renewingId.value, '')
})

test('existing renewal presents payable total and sends selected catalog versions', async () => {
  const page = await setupPage()
  const application = { id: 'application-1', plan: plans[0], status: 'APPROVED', paymentStatus: 'PAID' }
  page.applications.value = [application]
  const addon = { id: 'addon-1', version: 4, name: '测试保管项目', priceCents: 1234 }
  page.addons.value = [addon]
  let posts = 0
  installRequests(options => {
    if (options.url.endsWith('/static-parking/plans')) return respond(options, { plans: [plans[1]] })
    if (options.url.endsWith('/static-parking/addons')) return respond(options, { items: [addon] })
    if (options.url.endsWith('/v1/stores/cities') || options.url.endsWith('/static-parking/stores')) return respond(options, [])
    if (options.url.endsWith('/static-parking/applications')) {
      return respond(options, { applications: [application], pagination: { current: 1, pageSize: 20, total: 1, pages: 1 } })
    }
    assert.match(options.url, /application-1\/renew$/)
    assert.equal(options.data.confirmedAmount, 251234)
    assert.deepEqual(options.data.feeSelections, [{ feeId: 'addon-1', version: 4 }])
    posts += 1
    respond(options, { id: 'renewed-with-addon', status: 'PAID' })
  })
  globalThis.uni.showModal = options => options.success({ confirm: true, content: '123456' })
  globalThis.uni.showToast = () => {}
  await page.beginRenew(application)
  page.changeRenewalAddons({ detail: { value: [addon.id] } })
  assert.equal(page.renewalAddonTotal.value, 1234)
  await page.confirmRenewal(application)
  assert.equal(posts, 1)
})

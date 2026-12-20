import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../..', import.meta.url))
const originalUni = globalThis.uni
test.after(() => { globalThis.uni = originalUni })

async function loadApi(name) {
  const bundled = await build({
    entryPoints: [`${root}/api/${name}.ts`], absWorkingDir: root,
    alias: { '@': root }, bundle: true, platform: 'node', format: 'esm',
    write: false, logLevel: 'silent',
    define: { 'import.meta.env': JSON.stringify({
      VITE_API_BASE_URL: 'http://current.invalid/api',
      VITE_NEXT_API_BASE_URL: 'http://retired.invalid'
    }) }
  })
  return import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`)
}

const tourBooking = { tourId: 'tour-1', batchId: 'batch-1', adults: 2, children: 0, serviceDate: '2026-12-01', amountSnapshot: 50000, idempotencyKey: 'tour-request' }
const campsiteBooking = { campsiteId: 'campsite-1', siteTypeId: 'site-1', checkInDate: '2026-12-01', checkOutDate: '2026-12-02', guests: 2, amountSnapshot: 10000, idempotencyKey: 'campsite-request' }
const ratingUpdate = { expectedUpdatedAt: '2026-12-21T00:00:00.000Z', images: ['https://example.test/rating.jpg'], imageAssetIds: ['asset-1'] }

for (const [name, operation, path, expectedData, method] of [
  ['store', api => api.getCities(), '/v1/stores/cities'],
  ['vehicle', api => api.getVehicleDetail('vehicle-1'), '/v1/vehicles/vehicle-1'],
  ['auth', api => api.login({ phone: '13800138000', password: 'test' }), '/v1/auth/login'],
  ['order', api => api.calculatePrice({ vehicleId: 'vehicle-1' }), '/v1/orders/calculate-price'],
  ['hosting', api => api.createHostingUploadSession('gallery'), '/v1/media-upload-sessions'],
  ['value-fees', api => api.getCustomerValueFees('rental'), '/v1/value-fees/options'],
  ['tour', api => api.createTourBooking(tourBooking), '/v1/tours/bookings', tourBooking],
  ['campsite', api => api.createCampsiteBooking(campsiteBooking), '/v1/campsites/bookings', campsiteBooking],
  ['rating', api => api.getVehicleRatings('vehicle/1', { page: 2, pageSize: 10 }), '/v1/vehicles/vehicle%2F1/ratings', { page: 2, pageSize: 10 }, 'GET'],
  ['rating', api => api.updateRating('rating/1', ratingUpdate), '/v1/ratings/rating%2F1', ratingUpdate, 'PUT']
]) {
  test(`${name} requests ${path} on the current backend`, async () => {
    const requests = []
    globalThis.uni = {
      getStorageSync: () => '', setStorageSync() {},
      request(options) {
        requests.push(options)
        options.success({ statusCode: 200, header: {}, data: { code: 0, message: 'ok', data: {} } })
      }
    }
    const api = await loadApi(name)
    await operation(api)
    assert.equal(requests[0]?.url, `http://current.invalid/api${path}`)
    if (method) assert.equal(requests[0]?.method, method)
    if (expectedData) assert.deepEqual(requests[0]?.data, expectedData)
  })
}

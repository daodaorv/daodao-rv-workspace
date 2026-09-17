import test from 'node:test'
import assert from 'node:assert/strict'

import { buildOpsTaskEvidenceUploadPath, createOnsiteTooling } from '../../utils/onsite-tooling.mjs'

test('onsite tooling builds encoded ops evidence upload paths', () => {
  assert.equal(buildOpsTaskEvidenceUploadPath(' task/1 '), '/ops/v1/tasks/task%2F1/evidence/upload')
  assert.throws(() => buildOpsTaskEvidenceUploadPath('  '), /任务编号缺失/)
})

test('onsite tooling captures and uploads a photo before appending the backend evidence url', async () => {
  const calls = []
  const uniApi = {
    chooseImage(options) {
      calls.push(['chooseImage', options.count, options.sourceType])
      options.success({
        tempFilePaths: ['wxfile://tmp/pickup-photo.jpg']
      })
    },
    uploadFile(options) {
      calls.push(['uploadFile', options.url, options.filePath, options.name, options.header])
      options.success({
        statusCode: 200,
        data: JSON.stringify({
          code: 0,
          data: {
            url: 'https://assets.example/uploads/fulfillment-evidence/pickup-photo.jpg'
          }
        })
      })
    }
  }
  const tooling = createOnsiteTooling({
    uniApi,
    apiBaseUrl: 'https://api.example/api/',
    getAccessToken: () => ' ops-token ',
    now: () => '2026-05-26T10:00:00.000Z'
  })

  const nextDraft = await tooling.captureEvidencePhoto(
    {
      id: ' task-1 ',
      taskNo: ' TK202605260001 ',
      storeName: ' 杭州西湖门店 '
    },
    {
      photos: 'https://assets.example/uploads/fulfillment-evidence/existing.jpg'
    }
  )

  assert.deepEqual(calls, [
    ['chooseImage', 1, ['camera', 'album']],
    [
      'uploadFile',
      'https://api.example/api/ops/v1/tasks/task-1/evidence/upload',
      'wxfile://tmp/pickup-photo.jpg',
      'file',
      {
        Authorization: 'Bearer ops-token'
      }
    ]
  ])
  assert.equal(
    nextDraft.photos,
    'https://assets.example/uploads/fulfillment-evidence/existing.jpg, https://assets.example/uploads/fulfillment-evidence/pickup-photo.jpg'
  )
  assert.equal(nextDraft.photoWatermarkText, '叨叨房车现场验车 / 任务 TK202605260001 / 门店 杭州西湖门店 / 时间 2026-05-26T10:00:00.000Z')
})

test('onsite tooling fills scan and location fields from native tool results', async () => {
  const uniApi = {
    scanCode(options) {
      options.success({
        result: ' VIN-LFV3A24G9P3000001 '
      })
    },
    getLocation(options) {
      assert.equal(options.type, 'gcj02')
      options.success({
        latitude: '30.2501',
        longitude: '120.1551',
        address: ' 杭州西湖门店 '
      })
    }
  }
  const tooling = createOnsiteTooling({ uniApi })

  const scannedDraft = await tooling.scanVehicleCode({ id: 'task-1' }, {})
  assert.deepEqual(scannedDraft, {
    scanCode: 'VIN-LFV3A24G9P3000001',
    scanSource: 'vehicle_vin'
  })

  const locatedDraft = await tooling.collectCurrentLocation({ id: 'task-1' }, scannedDraft)
  assert.deepEqual(locatedDraft, {
    scanCode: 'VIN-LFV3A24G9P3000001',
    scanSource: 'vehicle_vin',
    latitude: '30.2501',
    longitude: '120.1551',
    locationAddress: '杭州西湖门店'
  })
})

test('onsite tooling saves loads and clears offline completion drafts by task id', async () => {
  const storage = new Map()
  const uniApi = {
    setStorageSync(key, value) {
      storage.set(key, value)
    },
    getStorageSync(key) {
      return storage.get(key)
    },
    removeStorageSync(key) {
      storage.delete(key)
    }
  }
  const tooling = createOnsiteTooling({
    uniApi,
    now: () => '2026-05-26T11:00:00.000Z'
  })

  const savedDraft = await tooling.saveOfflineDraft(
    {
      id: ' task-1 '
    },
    {
      summary: ' 取车验车完成 ',
      photos: 'https://assets.example/a.jpg'
    }
  )

  assert.equal(savedDraft.offlineDraftId, 'task-1')
  assert.equal(savedDraft.offlineSavedAt, '2026-05-26T11:00:00.000Z')
  assert.deepEqual(await tooling.loadOfflineDraft({ id: 'task-1' }), savedDraft)

  await tooling.clearOfflineDraft({ id: 'task-1' })
  assert.deepEqual(await tooling.loadOfflineDraft({ id: 'task-1' }), {})
})

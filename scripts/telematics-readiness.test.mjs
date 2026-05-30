import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildTelematicsReadinessReport,
  summarizeTelematicsReadiness
} from './telematics-readiness.lib.mjs'

test('telematics readiness blocks placeholder credentials and missing device bindings', () => {
  const report = buildTelematicsReadinessReport({
    settings: {
      settings: [
        {
          category: 'telematics',
          config: {
            enabled: true,
            provider: 'test-provider',
            apiBaseUrl: 'http://iot.example.test/api',
            apiAccessKey: 'replace-with-access-key',
            apiAccessSecret: '',
            eventCallbackUrl: 'http://api.example.test/iot/callback',
            gpsTrackingEnabled: true
          }
        }
      ]
    },
    vehicles: [
      {
        id: 'vehicle_001',
        telematicsBindingStatus: 'unbound'
      }
    ]
  })

  assert.equal(report.summary.blocked, 4)
  assert.equal(report.summary.manual, 0)
  assert.equal(report.summary.total, 4)
  assert.match(report.items.find((item) => item.id === 'telematics_provider_runtime').missing.join(','), /apiBaseUrl/)
  assert.match(report.items.find((item) => item.id === 'vehicle_device_bindings').missing.join(','), /telematicsDeviceId/)
})

test('telematics readiness accepts complete prerequisites but keeps feature coverage explicit', () => {
  const report = buildTelematicsReadinessReport({
    env: {
      TELEMATICS_API_ACCESS_KEY: 'iot-ak',
      TELEMATICS_API_ACCESS_SECRET: 'iot-sk',
      TELEMATICS_EVENT_CALLBACK_SECRET: 'callback-secret'
    },
    settings: {
      telematics: {
        enabled: true,
        provider: 'iot_vendor',
        apiBaseUrl: 'https://iot.daodao.example/api',
        eventCallbackUrl: 'https://api.daodao.example/api/admin/v1/telematics/events',
        gpsTrackingEnabled: true,
        geoFenceEnabled: true,
        mileageSyncEnabled: true,
        batteryAlertEnabled: true,
        collisionAlertEnabled: true,
        towAlertEnabled: true,
        abnormalMovementAlertEnabled: true
      }
    },
    vehicles: [
      {
        id: 'vehicle_001',
        telematicsProvider: 'iot_vendor',
        telematicsDeviceId: 'IMEI-860000000000001',
        telematicsBindingStatus: 'bound',
        telematicsLastEventAt: '2026-05-30T10:00:00.000Z'
      }
    ]
  })

  assert.deepEqual(report.summary, {
    ready: 3,
    manual: 1,
    blocked: 0,
    total: 4
  })
  assert.match(summarizeTelematicsReadiness(report), /ready 3\/4/)
})

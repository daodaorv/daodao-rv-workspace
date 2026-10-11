import { describe, expect, it } from 'vitest'
import { buildTencentWebServiceSignature } from '../src/services/tencent-map-signature.js'

describe('Tencent WebService signature', () => {
  it('sorts raw query parameters and signs the request path with the SK', () => {
    expect(buildTencentWebServiceSignature('/ws/geocoder/v1/', {
      location: '30.25,120.16',
      key: 'test-map-key',
      get_poi: '0'
    }, 'test-sk')).toBe('3d55d8163ca88e64e7e9b8819855aff8')
  })
})

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  normalizeStoreCityList,
  normalizeStoreDetail,
  normalizeStoreList
} from '../../utils/store.ts'

test('store normalizers rewrite placeholder images and null lists before render', () => {
  assert.deepEqual(normalizeStoreCityList({ list: null }), [])

  assert.deepEqual(
    normalizeStoreList({
      list: [
        {
          id: 'store-placeholder',
          name: '占位门店',
          images: ['https://example.com/store/hangzhou-1.jpg'],
          facilities: null,
          services: null
        }
      ]
    })[0],
    {
      id: 'store-placeholder',
      cityId: '',
      cityName: '',
      name: '占位门店',
      address: '',
      latitude: 0,
      longitude: 0,
      phone: '',
      businessHours: '',
      openingDate: '',
      images: ['/static/logo.png'],
      facilities: [],
      services: [],
      vehicleCount: 0,
      rating: 0,
      reviewCount: 0,
      isRecommended: false,
      description: ''
    }
  )

  const detail = normalizeStoreDetail({
    id: 'store-detail-placeholder',
    images: null,
    facilities: null,
    services: null
  })
  assert.deepEqual(detail.images, ['/static/logo.png'])
  assert.deepEqual(detail.facilities, [])
  assert.deepEqual(detail.services, [])
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { canAgreeToRentalNotice } from '../../pages/order/rental-notice.ts'

const notice = {
  productType: 'vehicle',
  version: 'rental-v1',
  sections: [{ id: 'pickup', title: '取车须知' }]
}

test('checkout rejects missing, empty, malformed and loading rental notices', () => {
  for (const response of [undefined, null, { ...notice, sections: [] },
    { ...notice, sections: 'invalid' }, { ...notice, version: '  ' }, { ...notice, version: null }]) {
    assert.equal(canAgreeToRentalNotice(response, 'vehicle', false), false)
  }
  assert.equal(canAgreeToRentalNotice(notice, 'vehicle', true), false)
})

test('only a versioned nonempty notice for the current product can be agreed to', () => {
  assert.equal(canAgreeToRentalNotice(notice, 'vehicle', false), true)
  assert.equal(canAgreeToRentalNotice(notice, 'special-offer', false), false)
  assert.equal(canAgreeToRentalNotice({ ...notice, productType: 'special-offer' }, 'special-offer', false), true)
})

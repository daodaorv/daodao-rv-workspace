import test from 'node:test'
import assert from 'node:assert/strict'
import { createCooperationSubmission } from '../../utils/cooperation-request.ts'

test('cooperation submission uses UUID and reuses it for identical retries', () => {
  const prepare = createCooperationSubmission()
  const first = prepare({ licensePlate: 'TEST1', storeId: 'store1' })
  assert.match(first.requestId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  assert.equal(prepare({ licensePlate: 'TEST1', storeId: 'store1' }).requestId, first.requestId)
  assert.notEqual(prepare({ licensePlate: 'TEST2', storeId: 'store1' }).requestId, first.requestId)
})

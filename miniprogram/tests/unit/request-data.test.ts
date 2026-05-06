import test from 'node:test'
import assert from 'node:assert/strict'

import { omitUndefinedFields } from '../../utils/request-data.ts'

test('omitUndefinedFields removes undefined object keys before uni.request serializes data', () => {
  assert.deepEqual(
    omitUndefinedFields({
      type: undefined,
      featured: true,
      page: 1,
      pageSize: 20,
      keyword: null
    }),
    {
      featured: true,
      page: 1,
      pageSize: 20,
      keyword: null
    }
  )
})

test('omitUndefinedFields leaves non-object request data unchanged', () => {
  assert.equal(omitUndefinedFields(undefined), undefined)
  assert.equal(omitUndefinedFields(null), null)
  assert.equal(omitUndefinedFields('keyword'), 'keyword')
  assert.deepEqual(omitUndefinedFields(['a', undefined]), ['a'])
})

test('omitUndefinedFields recursively removes nested undefined values', () => {
  assert.deepEqual(
    omitUndefinedFields({
      keyword: undefined,
      location: {
        latitude: 30.1,
        longitude: undefined,
        address: null
      },
      images: ['front.jpg', undefined, 'back.jpg'],
      guests: [
        {
          name: '张三',
          idCard: undefined
        }
      ]
    }),
    {
      location: {
        latitude: 30.1,
        address: null
      },
      images: ['front.jpg', 'back.jpg'],
      guests: [
        {
          name: '张三'
        }
      ]
    }
  )
})

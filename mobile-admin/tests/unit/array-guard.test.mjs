import test from 'node:test'
import assert from 'node:assert/strict'

import { ensureArray } from '../../utils/array-guard.mjs'

test('ensureArray returns original array values', () => {
  const source = [{ id: 1 }]

  assert.equal(ensureArray(source, 'sample'), source)
})

test('ensureArray converts null into empty array', () => {
  const warnings = []
  const originalWarn = console.warn
  console.warn = (message) => warnings.push(message)

  try {
    assert.deepEqual(ensureArray(null, 'sample'), [])
    assert.equal(warnings.length, 1)
    assert.match(warnings[0], /sample expected array but received null/)
  } finally {
    console.warn = originalWarn
  }
})

test('ensureArray converts plain objects into empty array', () => {
  const warnings = []
  const originalWarn = console.warn
  console.warn = (message) => warnings.push(message)

  try {
    assert.deepEqual(ensureArray({ id: 1 }, 'sample'), [])
    assert.equal(warnings.length, 1)
    assert.match(warnings[0], /sample expected array but received object/)
  } finally {
    console.warn = originalWarn
  }
})

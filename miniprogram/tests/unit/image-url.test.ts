import test from 'node:test'
import assert from 'node:assert/strict'

import {
  isPlaceholderRemoteImageUrl,
  resolveAvatarUrl,
  resolveImageUrl,
  resolveVehicleImageUrl
} from '../../utils/image-url.ts'

test('isPlaceholderRemoteImageUrl recognizes example.com placeholder assets', () => {
  assert.equal(isPlaceholderRemoteImageUrl('https://example.com/avatar/default.png'), true)
  assert.equal(isPlaceholderRemoteImageUrl(' https://example.com/vehicle/1-cover.jpg '), true)
  assert.equal(isPlaceholderRemoteImageUrl('/static/default-avatar.png'), false)
  assert.equal(isPlaceholderRemoteImageUrl('https://cdn.daodao.test/avatar.png'), false)
})

test('resolveImageUrl falls back for empty and placeholder URLs', () => {
  assert.equal(resolveImageUrl('', '/static/default-avatar.png'), '/static/default-avatar.png')
  assert.equal(resolveImageUrl(undefined, '/static/default-avatar.png'), '/static/default-avatar.png')
  assert.equal(
    resolveImageUrl('https://example.com/avatar/default.png', '/static/default-avatar.png'),
    '/static/default-avatar.png'
  )
  assert.equal(
    resolveImageUrl('https://cdn.daodao.test/avatar.png', '/static/default-avatar.png'),
    'https://cdn.daodao.test/avatar.png'
  )
})

test('resolveAvatarUrl and resolveVehicleImageUrl use repo-local fallbacks', () => {
  assert.equal(resolveAvatarUrl('https://example.com/avatar/default.png'), '/static/default-avatar.png')
  assert.equal(resolveVehicleImageUrl('https://example.com/vehicle/1-cover.jpg'), '/static/default-vehicle.png')
})

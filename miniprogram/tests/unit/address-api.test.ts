import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('地址客户端只暴露当前页面使用的 CRUD 操作', async () => {
  const source = await readFile(new URL('../../api/address.ts', import.meta.url), 'utf8')

  assert.match(source, /export const getAddresses/)
  assert.match(source, /export const createAddress/)
  assert.match(source, /export const updateAddress/)
  assert.match(source, /export const deleteAddress/)
  assert.doesNotMatch(source, /getAddressDetail/)
})

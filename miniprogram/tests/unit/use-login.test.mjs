import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'

const require = createRequire(import.meta.url)
const ts = require('../../../backend/node_modules/typescript')
const source = readFileSync(new URL('../../pages/auth/composables/useLogin.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText

function setup(api) {
  const calls = []
  let profiles = 0
  const exports = {}
  runInNewContext(compiled, {
    exports,
    require(name) {
      if (name === 'vue') return { ref: value => ({ value }) }
      if (name === '@/stores/user') return { useUserStore: () => ({ fetchUserInfo: async () => { profiles++ } }) }
      if (name === '@/constants/validation') return { VALIDATION_MESSAGES: { PASSWORD_REQUIRED: '请输入密码' } }
      if (name === '@/api/auth') return { loginWithUsername: async input => { calls.push({ ...input }); return api(input) } }
      throw new Error(`Unexpected dependency ${name}`)
    },
    uni: { showToast() {} }
  })
  return { login: exports.useLogin(), calls, profiles: () => profiles }
}

test('username login calls API once and loads profile after receiving token', async () => {
  const fixture = setup(async () => ({ token: 'test-token' }))
  assert.equal(await fixture.login.loginWithUsername('test-user', 'test-password'), true)
  assert.deepEqual(fixture.calls, [{ username: 'test-user', password: 'test-password' }])
  assert.equal(fixture.profiles(), 1)
  assert.equal(fixture.login.loading.value, false)
})

test('username login validates credentials before sending request', async () => {
  const fixture = setup(async () => ({ token: 'test-token' }))
  assert.equal(await fixture.login.loginWithUsername('', 'test-password'), false)
  assert.equal(await fixture.login.loginWithUsername('test-user', ''), false)
  assert.equal(fixture.calls.length, 0)
})

test('username login resets loading on failed API and does not load profile', async () => {
  const fixture = setup(async () => { throw new Error('request failed') })
  assert.equal(await fixture.login.loginWithUsername('test-user', 'test-password'), false)
  assert.equal(fixture.calls.length, 1)
  assert.equal(fixture.profiles(), 0)
  assert.equal(fixture.login.loading.value, false)
})

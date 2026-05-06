import test from 'node:test'
import assert from 'node:assert/strict'

let runWithCleanup:
  | ((options: {
      cleanup: () => Promise<unknown>
      run: () => Promise<unknown>
    }) => Promise<unknown>)
  | undefined

try {
  ;({ runWithCleanup } = await import('../../scripts/real-api-smoke-lib.mjs'))
} catch {
  runWithCleanup = undefined
}

test('runWithCleanup calls cleanup before and after a successful run', async () => {
  assert.equal(typeof runWithCleanup, 'function')

  const calls: string[] = []
  const result = await runWithCleanup!({
    cleanup: async () => {
      calls.push('cleanup')
    },
    run: async () => {
      calls.push('run')
      return 'ok'
    }
  })

  assert.equal(result, 'ok')
  assert.deepEqual(calls, ['cleanup', 'run', 'cleanup'])
})

test('runWithCleanup still runs cleanup when the task throws', async () => {
  assert.equal(typeof runWithCleanup, 'function')

  const calls: string[] = []

  await assert.rejects(
    () =>
      runWithCleanup!({
        cleanup: async () => {
          calls.push('cleanup')
        },
        run: async () => {
          calls.push('run')
          throw new Error('boom')
        }
      }),
    /boom/
  )

  assert.deepEqual(calls, ['cleanup', 'run', 'cleanup'])
})

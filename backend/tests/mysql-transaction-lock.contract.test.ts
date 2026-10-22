import { describe, expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { acquireTransactionLock } from '../src/lib/transaction-lock.js'

describe('MySQL 事务锁', () => {
  it('同一资源串行执行，并在回滚后释放锁', async () => {
    const key = `test-lock-${crypto.randomUUID()}`
    const events: string[] = []
    let entered!: () => void
    const firstEntered = new Promise<void>(resolve => { entered = resolve })
    let release!: () => void
    const canRelease = new Promise<void>(resolve => { release = resolve })
    const first = prisma.$transaction(async tx => {
      await acquireTransactionLock(tx, key)
      events.push('first')
      entered()
      await canRelease
      throw new Error('rollback')
    })
    await firstEntered
    const second = prisma.$transaction(async tx => {
      await acquireTransactionLock(tx, key)
      events.push('second')
    })
    await new Promise(resolve => setTimeout(resolve, 100))
    expect(events).toEqual(['first'])
    release()
    await expect(first).rejects.toThrow('rollback')
    await second
    expect(events).toEqual(['first', 'second'])
  })
})

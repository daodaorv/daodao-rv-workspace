import test from 'node:test'
import assert from 'node:assert/strict'

import { createWorkbenchCards, createWorkbenchGreeting } from '../../utils/workbench-logic.mjs'

test('createWorkbenchGreeting prioritizes realName, nickname, phone, then fallback', () => {
  assert.equal(
    createWorkbenchGreeting({ realName: 'Operator A', nickname: 'nick', phone: '13700000000' }),
    'Operator A 已登录，正在读取后端实时履约任务。'
  )
  assert.equal(
    createWorkbenchGreeting({ nickname: 'nick', phone: '13700000000' }),
    'nick 已登录，正在读取后端实时履约任务。'
  )
  assert.equal(
    createWorkbenchGreeting({ phone: '13700000000' }),
    '13700000000 已登录，正在读取后端实时履约任务。'
  )
  assert.equal(
    createWorkbenchGreeting(null),
    '现场执行员 已登录，正在读取后端实时履约任务。'
  )
})

test('createWorkbenchCards maps current account, pending count, and active task summary', () => {
  assert.deepEqual(
    createWorkbenchCards(
      {
        phone: '13700000000'
      },
      {
        total: 9,
        pending: 2,
        accepted: 3,
        inProgress: 1,
        completed: 4
      }
    ),
    [
      {
        label: '当前账号',
        value: '13700000000',
        tip: '来源：/v1/users/profile'
      },
      {
        label: '待接任务',
        value: '2',
        tip: '总计 9'
      },
      {
        label: '进行中任务',
        value: '4',
        tip: '已完成 4'
      }
    ]
  )
})

import { describe, expect, it } from 'vitest'
import { nextMandateStatuses } from './mall-mandate-actions'

describe('寄售委托操作边界', () => {
  it('上架、成交和已付款必须由对应业务流程产生，不能作为通用状态按钮', () => {
    for (const status of ['vehicle_linked', 'listed', 'settlement_pending', 'settled']) {
      expect(nextMandateStatuses(status)).toEqual([])
    }
  })
  it('授权需要凭证复核表单，不能通过空状态操作完成', () => {
    expect(nextMandateStatuses('pending_authorization').map(item => item.value)).not.toContain('authorized')
  })
  it('待评估委托可以开始评估或明确驳回', () => {
    expect(nextMandateStatuses('submitted').map(item => item.value)).toEqual(['evaluating', 'rejected'])
  })
})

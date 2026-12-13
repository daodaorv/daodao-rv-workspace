import { describe, expect, it } from 'vitest'
import { buildSystemAccountInvitationPlan, buildSystemAccountPasswordResetPlan, buildSystemAccountRoleUpdatePlan, buildSystemAccountStatusUpdatePlan, evaluateSystemAccountsLoad } from '@/modules/system/system-accounts-page-logic'

describe('system accounts page flow', () => {
  it('guards loading and account mutations', () => {
    expect(evaluateSystemAccountsLoad({ loading: true })).toEqual({ status: 'busy' })
    expect(buildSystemAccountStatusUpdatePlan({ activeAccountId: '', account: { id: 'a', status: 'active' }, status: 'frozen', reason: ' 风险 ' })).toMatchObject({ status: 'ready', payload: { accountId: 'a', reason: '风险' } })
    expect(buildSystemAccountRoleUpdatePlan({ staffScope: 'headquarters', storeIds: [], activeAccountId: '', account: { id: 'a' }, roles: [{ id: 1, code: 'pc_admin', name: 'PC管理员', type: 'admin' }], reason: '调整' })).toMatchObject({ status: 'ready' })
  })
  it('validates invitation and password reset inputs', () => {
    expect(buildSystemAccountInvitationPlan({ activeOperation: '', phone: '13800000000', nickname: '运营', staffScope: 'store', storeIds: ['A', 'B'], roleCode: 'store_operator', password: 'Passw0rd!', reason: '岗位邀请' })).toMatchObject({ status: 'ready', payload: { staffScope: 'store', storeIds: ['A','B'] } })
    expect(buildSystemAccountPasswordResetPlan({ activeOperation: '', account: { id: 'a' }, password: 'Passw0rd!', reason: '重置' })).toMatchObject({ status: 'ready' })
  })
})

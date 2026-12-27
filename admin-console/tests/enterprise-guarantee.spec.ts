import { createApp, nextTick } from 'vue'
import EnterpriseGuarantees from '@/modules/enterprise/pages/EnterpriseGuarantees.vue'
import { manualCases, registrationNotice } from '@/modules/enterprise/guarantee-manual-cases'
import { expect, it, vi } from 'vitest'
import { writeEnterpriseGuarantee, type AdminGuaranteeWrite } from '@/api/enterprise-guarantee'
import { cents, money, needsReview, permitted, retryKeys, type GuaranteeLedger } from '../../mobile-admin/utils/enterprise-guarantee'

it('uses exact integer cents including the PC review boundary', () => {
  expect(cents('1500')).toBe(150000)
  expect(cents('1500.01')).toBe(150001)
  expect(cents('0.29')).toBe(29)
  for (const invalid of ['1.001', '-1', '2e4', '', '90071992547409.92']) expect(cents(invalid)).toBeNull()
  expect(money(Number.MAX_SAFE_INTEGER)).toBe('¥90071992547409.91')
  expect(needsReview(150000, 'admin')).toBe(false)
  expect(needsReview(150001, 'admin')).toBe(true)
  expect(needsReview(150001, 'owner')).toBe(false)
})
it('fails closed for missing permissions, same reviewer, pending execution and blocked settlement', () => {
  const pool = { id: 'pool', version: 1, guaranteeType: 'traffic', amount: 150001, manualReview: false, authorizationId: 'auth', authorizationStatus: 'pending_review', allowedActions: ['review', 'pay-wallet', 'settle'], settlementBlockers: [] } as unknown as GuaranteeLedger
  expect(permitted(pool, 'review', 'admin')).toBe(true)
  expect(permitted({ ...pool, reviewBlockedReason: '须由另一名有权限的员工复核' }, 'review', 'admin')).toBe(false)
  expect(permitted(pool, 'pay-wallet', 'admin')).toBe(false)
  const held = { ...pool, authorizationStatus: 'used' as const }
  expect(permitted(held, 'settle', 'admin')).toBe(true)
  expect(permitted({ ...held, settlementBlockers: ['缺少终查'] }, 'settle', 'admin')).toBe(false)
  expect(permitted({ ...held, manualReview: true }, 'settle', 'admin')).toBe(false)
  expect(permitted({ ...held, allowedActions: [] }, 'settle', 'admin')).toBe(false)
})
it('keeps the same retry key after timeout and rotates after version, amount or conflict', () => {
  const keys = retryKeys()
  const key = (version = 1, amount = 150000) => keys.forRequest('pool', 'pay-wallet', { version, amount })
  const initial = key()
  expect(initial).toMatch(/^.{8,100}$/)
  expect(key()).toBe(initial)
  expect(key(2)).not.toBe(initial)
  expect(key(1, 150001)).not.toBe(initial)
  const changed = key()
  expect(changed).not.toBe(initial)
  keys.reset('pool', 'pay-wallet')
  expect(key()).not.toBe(changed)
})
it('sends exactly five versioned or unversioned PC request shapes and exposes HTTP conflicts', async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ code: 0, data: {} }) })
  vi.stubGlobal('fetch', fetch)
  const idempotencyKey = 'retry-key-001', base = { idempotencyKey, version: 2 }, auth = { ...base, confirmedAmount: 150001, authorizationId: 'auth' }
  const requests: AdminGuaranteeWrite[] = [
    { action: 'create', data: { vehicleAmount: 150000, trafficAmount: 150001, idempotencyKey } },
    { action: 'pay-wallet', data: auth }, { action: 'review', data: { ...auth, approved: false } },
    { action: 'deduct', data: { ...base, subOrderId: 's', amount: 5, reason: '违章' } }, { action: 'settle', data: base }
  ]
  try {
    for (const input of requests) {
      await writeEnterpriseGuarantee('a/b', input)
      const [url, options] = fetch.mock.calls.at(-1)!
      expect(url.endsWith('/admin/v1/' + (input.action === 'create' ? 'enterprise-master-orders/a%2Fb/guarantees' : `enterprise-guarantees/a%2Fb/${input.action}`))).toBe(true)
      expect(options.method).toBe('POST')
      expect(JSON.parse(options.body)).toEqual(input.data)
    }
    fetch.mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({ code: 409, message: '版本冲突' }) })
    await expect(writeEnterpriseGuarantee('g', requests[1])).rejects.toMatchObject({ statusCode: 409 })
  } finally { vi.unstubAllGlobals() }
})

it('hides absent manual cases and exposes only readable tracking fields', () => {
  expect(manualCases(undefined, [])).toEqual([])
  expect(manualCases([], [])).toEqual([])
  const basic = { id: '1', ledgerId: null, subOrderId: 's', createdAt: '2026-12-20T01:15:00Z' }
  const result = manualCases([
    { ...basic, action: 'deduct', payload: { amount: 150001, reason: '超池', internal: '不可展示' } },
    { ...basic, id: '2', action: 'evidence', payload: { guaranteeType: 'traffic', recordNo: 'JL19' } },
    { ...basic, id: '3', action: 'evidence', payload: null, createdAt: '' }
  ], [{ id: 's', subOrderNo: 'EM189-01' }])
  expect(result[0]).toMatchObject({ label: '扣罚追踪', subOrder: 'EM189-01', time: '2026-12-20 09:15', summary: '申请扣罚 ¥1500.01 · 超池' })
  expect(result[1].summary).toBe('违章保证金 · 凭证编号 JL19')
  expect(result[2].time).toBe('时间待核查')
  expect(JSON.stringify(result)).not.toContain('不可展示')
})

const pending = { id: 'p', version: 2, amount: 150001, guaranteeType: 'vehicle', manualReview: true, authorizationId: 'a', authorizationStatus: 'pending_review', allowedActions: ['pay-wallet', 'revoke'], status: 'pending' } as GuaranteeLedger
it('pending review honors only the actions returned for the owner', () => {
  for (const action of ['revoke', 'pay-wallet'] as const) {
    expect(permitted(pending, action, 'owner')).toBe(true)
    expect(permitted({ ...pending, allowedActions: [] }, action, 'owner')).toBe(false)
    expect(permitted(pending, action, 'admin')).toBe(false)
  }
  expect(permitted({ ...pending, authorizationId: null }, 'revoke', 'owner')).toBe(false)
})
it('preserves unknown balances and requires explicit server actions for deduction and late reporting', () => {
  const ledger: GuaranteeLedger = { ...pending, status: 'held', remainingAmount: null, allowedActions: [] }
  expect(money(null)).toBe('待核查')
  expect(money(undefined)).toBe('待核查')
  expect(money(0)).toBe('¥0.00')
  expect(permitted(ledger, 'deduct', 'admin')).toBe(false)
  expect(registrationNotice(ledger, 1)).toContain('余额待核查')
  expect(registrationNotice({ ...ledger, remainingAmount: 1 }, 1)).toBe('')
  expect(registrationNotice({ ...ledger, remainingAmount: 1 }, 2)).toContain('超池申请将转人工追踪，不会直接扣款')
  const settled: GuaranteeLedger = { ...ledger, status: 'settled', allowedActions: ['deduct'] }
  expect(permitted(settled, 'deduct', 'admin')).toBe(false)
  expect(permitted(settled, 'report', 'admin')).toBe(false)
  expect(permitted({ ...settled, allowedActions: ['report'] }, 'report', 'admin')).toBe(true)
  expect(permitted({ ...ledger, allowedActions: ['report'] }, 'report', 'admin')).toBe(false)
})
it.each(['超池', '迟报', '余额待核查'])('%s requires confirmation, uses deduct and refreshes manual cases on HTTP 200', async kind => {
  const settled = kind === '迟报'
  const ledger = { ...pending, status: settled ? 'settled' : 'held', authorizationStatus: 'used', manualReview: false, remainingAmount: kind === '余额待核查' ? null : 100, allowedActions: [settled ? 'report' : 'deduct'] }
  const order = { id: 'm', masterOrderNo: 'M189', guaranteeLedgers: [ledger], subOrders: [{ id: 's', subOrderNo: 'S189' }] }
  const refresh = vi.fn(async () => undefined)
  const host = document.createElement('div')
  const app = createApp(EnterpriseGuarantees, { order, blocked: false, refresh })
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true)
  const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ code: 0, message: 'success', data: { manualReview: true, message: '超出本池余额或已结清，已记录并转人工处理' } }) })
  vi.stubGlobal('fetch', fetch)
  try {
    app.mount(host)
    host.querySelector('button')!.click(); await nextTick()
    const select = host.querySelector('select')!
    select.value = 's'; select.dispatchEvent(new Event('change'))
    host.querySelectorAll('input').forEach((el, i) => { el.value = i ? '维修' : '1.01'; el.dispatchEvent(new Event('input')) })
    await nextTick()
    expect(host.textContent).toContain('不会直接扣款')
    const form = host.querySelector('form')!
    const send = () => form.dispatchEvent(new Event('submit', { cancelable: true }))
    send(); expect(fetch).not.toHaveBeenCalled(); expect(confirm).toHaveBeenCalledWith(expect.stringContaining('转人工登记'))
    send(); await vi.waitFor(() => expect(refresh).toHaveBeenCalledWith('m'))
    expect(fetch.mock.calls[0][0]).toContain('/enterprise-guarantees/p/deduct')
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ idempotencyKey: expect.any(String), version: 2, amount: 101, subOrderId: 's', reason: '维修' })
    expect(host.textContent).toContain('超出本池余额或已结清，已记录并转人工处理')
    expect(host.textContent).toContain('资金未变动')
  } finally { app.unmount(); confirm.mockRestore(); vi.unstubAllGlobals() }
})

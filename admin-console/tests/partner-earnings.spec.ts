import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { exportMyCommissionEarnings, listMyCommissionEarnings, listMyCommissionSettlementBatches } from '../src/api/commission'
import { buildAuthorizedMenuGroups } from '../src/layouts/app-shell-navigation'
import { routes } from '../src/router/routes'

afterEach(() => { vi.unstubAllGlobals(); localStorage.clear() })

describe('合作方受限收益工作台', () => {
  it('只向本人收益权限展示合作方菜单和路由', () => {
    expect(buildAuthorizedMenuGroups(new Set()).some(group => group.key === 'partner-workbench')).toBe(false)
    const groups = buildAuthorizedMenuGroups(new Set(['commission.earnings.self']))
    expect(groups.find(group => group.key === 'partner-workbench')?.items.map(item => item.to)).toEqual(['/partner/earnings'])
    const route = routes.flatMap(item => item.children ?? []).find(item => item.name === 'partner-earnings')
    expect(route?.meta?.actionCode).toBe('commission.earnings.self')
  })

  it('列表和导出只能发送筛选条件，不能指定其他合作方', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ code: 0, data: { items: [], total: 0, page: 1, pageSize: 20, summary: { amountCents: 0, adjustmentCents: 0, payableCents: 0 } } }), { status: 200 }))
      .mockResolvedValueOnce(new Response('订单号,分润金额', { status: 200, headers: { 'content-type': 'text/csv' } }))
    vi.stubGlobal('fetch', fetch)
    await listMyCommissionEarnings({ businessType: 'tour', status: 'approved', page: '1', pageSize: '20' })
    await exportMyCommissionEarnings({ businessType: 'tour', status: 'approved' })
    expect(fetch.mock.calls[0]![0]).toContain('/api/v1/commission/my-earnings?businessType=tour&status=approved&page=1&pageSize=20')
    expect(fetch.mock.calls[1]![0]).toContain('/api/v1/commission/my-earnings/export?businessType=tour&status=approved')
    expect(fetch.mock.calls.flat().join(' ')).not.toContain('partyId')
  })

  it('页面不展示平台成本、供应商底价或分润基数', () => {
    const source = fs.readFileSync(path.resolve(import.meta.dirname, '../src/modules/cooperation/PartnerEarningsPage.vue'), 'utf8')
    expect(source).toContain('仅展示当前账号所属合作方')
    expect(source).not.toContain('basisCents')
    expect(source).not.toContain('privateCostSnapshot')
    expect(source).not.toContain('quotedCents')
  })

  it('结算单查询不允许前端指定合作方', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: 0, data: { items: [], total: 0, page: 1, pageSize: 20 } }), { status: 200 }))
    vi.stubGlobal('fetch', fetch)
    await listMyCommissionSettlementBatches({ partyRole: 'store', status: 'approved' })
    expect(fetch.mock.calls[0]![0]).toContain('/api/v1/commission/my-settlement-batches?partyRole=store&status=approved')
    expect(fetch.mock.calls[0]![0]).not.toContain('partyId')
  })
})

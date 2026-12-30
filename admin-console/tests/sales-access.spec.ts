import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/stores/auth'
import { buildAuthorizedMenuItems } from '@/layouts/app-shell-navigation'
import { routes } from '@/router/routes'
import { canAccessRoute } from '@/router/permission'
import * as api from '@/api/sales-orders'

beforeEach(() => setActivePinia(createPinia()))
afterEach(() => vi.unstubAllGlobals())
const actions = ['view', 'manage', 'payment', 'refund', 'complete']
const cases = [...actions.map(action => ['sales_orders.' + action]), ['sales_orders.payment', 'finance.view'], ['finance.view'], ['*'], ['sales_orders.*']]
for (const permissions of cases) for (const headquarters of [true, false]) {
  it(`${headquarters ? '总部' : '门店'} ${permissions.join('、')} 销售路由、菜单与逐项请求`, async () => {
    const auth = useAuthStore()
    auth.$patch({ salesHeadquarters: headquarters, profile: { permissions } })
    const read = headquarters && actions.some(action => permissions.includes('sales_orders.' + action))
    for (const name of ['mall', 'sales-orders']) {
      const route = routes.flatMap(r => r.children ?? []).find(r => r.name === name)
      expect(canAccessRoute(route, auth.permissionSet)).toBe(read)
    }
    expect(buildAuthorizedMenuItems(auth.permissionSet, headquarters).some(i => i.to === '/mall')).toBe(read)
    const fetch = vi.fn(async () => new Response(JSON.stringify({ code: 0, data: {} })))
    vi.stubGlobal('fetch', fetch)
    const receipt = { reference: '编号一', amountCents: 100 }
    const calls: [string, () => Promise<unknown>][] = [
      ['read', () => api.listSalesOrders()], ['read', () => api.getSalesOrder('1')],
      ['manage', () => api.createSalesOrder({})], ['manage', () => api.changeSalesOrderStatus('1', 'cancelled', '取消')],
      ['manage', () => api.reserveSalesVehicle('1')], ['manage', () => api.linkPreorderVehicle('1', { vehicleId: '2', reason: '关联' })],
      ['manage', () => api.uploadSalesTransferEvidence('1', new File([], '凭证.pdf'))],
      ['manage', () => api.recordSalesTransferEvidence('1', { reference: '编号一', assetIds: ['1'], transferredAt: '', remark: '过户' })],
      ['manage', () => api.recordSalesDelivery('1', receipt)], ['payment', () => api.recordSalesPayment('1', receipt)],
      ['refund', () => api.recordSalesRefund('1', receipt)], ['complete', () => api.completeSalesOrder('1', receipt)],
    ]
    for (const [action, call] of calls) {
      fetch.mockClear()
      const allowed = read && (action === 'read' || permissions.includes('sales_orders.' + action))
      if (allowed) await call()
      else await expect(Promise.resolve().then(call)).rejects.toThrow('当前账号没有平台操作权限')
      expect(fetch).toHaveBeenCalledTimes(allowed ? 1 : 0)
    }
  })
}

it.each([
  ['SALES_ORDER_PERMISSION_DENIED', '当前账号没有平台操作权限'],
  ['SALES_ORDER_OPERATOR_CONFLICT', '建单人或销售履约经办人不能办理本单收款、退款或完结'],
  ['SALES_ORDER_SELF_REFUND', '收款人不能办理本单退款'],
])('%s 保留服务端原文', async (errorCode, message) => {
  useAuthStore().$patch({ salesHeadquarters: true, profile: { permissions: ['sales_orders.refund'] } })
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ errorCode, message }), { status: 403 }))
  await expect(api.recordSalesRefund('1', { reference: '编号一', amountCents: 1 })).rejects.toMatchObject({ message })
})

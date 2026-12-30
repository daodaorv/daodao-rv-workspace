export const salesCodes = ['sales_orders.view', 'sales_orders.manage', 'sales_orders.payment', 'sales_orders.refund', 'sales_orders.complete']
export const mallCodes = [...salesCodes, 'mall.listings.view', 'mall.leads.manage', 'mall.appointments.manage', 'mall.consignments.view']

export function salesAccess(permissions: Set<string>, headquarters: boolean) {
  const allowed = (code: string) => headquarters && permissions.has(code)
  return {
    read: salesCodes.some(allowed),
    manage: allowed('sales_orders.manage'),
    payment: allowed('sales_orders.payment'),
    refund: allowed('sales_orders.refund'),
    complete: allowed('sales_orders.complete'),
  }
}

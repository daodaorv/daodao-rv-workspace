export function salesPermissions(identity) {
  const permissions = identity?.salesHeadquarters && !identity.hasStore && Array.isArray(identity.permissions) ? identity.permissions : []
  const has = action => permissions.includes('sales_orders.' + action)
  const read = ['view', 'manage', 'payment', 'refund', 'complete'].some(has)
  return { read, manage: has('manage'), payment: has('payment'), refund: has('refund'), complete: has('complete'), events: read && permissions.includes('finance.view') }
}

import { normalizeRoleValues } from './system-role-service.js'

export const hostingCostManage = 'hosting.cost.manage'

export function canManageHostingCosts(account: { status: string; userType: string; roles: unknown; adminStoreId: string | null }) {
  return account.status === 'active' &&
    ['pc_admin', 'mobile_admin'].includes(account.userType) &&
    (Boolean(account.adminStoreId) || isHostingCostPlatformAdmin(account.roles))
}

export function isHostingCostPlatformAdmin(roles: unknown) {
  return normalizeRoleValues(roles).some(role => role.code === 'pc_admin')
}

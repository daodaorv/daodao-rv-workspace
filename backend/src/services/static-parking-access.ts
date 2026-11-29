import { normalizeRoleValues } from './system-role-service.js'

export const parkingCustodyPermission = 'hosting.parking.intake'

export function canHandleParkingCustody(account: {
  userType: string
  status: string
  adminStoreId?: string | null
  roles: unknown
}) {
  return ['pc_admin', 'mobile_admin'].includes(account.userType) && account.status === 'active' &&
    (Boolean(account.adminStoreId) || !normalizeRoleValues(account.roles).some(role => role.code === 'store_operator'))
}

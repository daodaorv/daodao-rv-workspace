import type { ScopedStaffAssignments } from '@/api/types/system'

export function emptyAssignments(): ScopedStaffAssignments {
  return { headquartersRoleCodes: [], stores: [] }
}

export function copyAssignments(input: ScopedStaffAssignments): ScopedStaffAssignments {
  return { headquartersRoleCodes: [...input.headquartersRoleCodes], stores: input.stores.map(s => ({ storeId: s.storeId, roleCodes: [...s.roleCodes] })) }
}

export function applyStoreRoles(input: ScopedStaffAssignments, ids: string[], roles: string[]): ScopedStaffAssignments {
  const result = copyAssignments(input)
  for (const id of new Set(ids)) {
    const row = result.stores.find(s => s.storeId === id)
    if (row) row.roleCodes = [...new Set(roles)]
    else result.stores.push({ storeId: id, roleCodes: [...new Set(roles)] })
  }
  return result
}

export function completeAssignments(input: ScopedStaffAssignments) {
  return Boolean(input.headquartersRoleCodes.length || input.stores.length) && input.stores.every(s => s.storeId && s.roleCodes.length) && new Set(input.stores.map(s => s.storeId)).size === input.stores.length
}

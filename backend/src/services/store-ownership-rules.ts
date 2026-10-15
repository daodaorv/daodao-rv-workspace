export type StoreOwnershipType = 'direct' | 'agency' | 'partner' | string

const requiredRoles: Record<string, string> = {
  agency: 'distributor',
  partner: 'store'
}

export function getRequiredStoreOwnerRole(storeType: StoreOwnershipType) {
  return requiredRoles[storeType] ?? null
}

export type StoreOwnerSelection = {
  storeType: StoreOwnershipType
  ownerPartnerId: string | null | undefined
  ownerRoles: string[]
}

export type StoreOwnerValidationResult =
  | { ok: true; ownerPartnerId: string | null }
  | { ok: false; message: string }

export function validateStoreOwnerSelection(input: StoreOwnerSelection): StoreOwnerValidationResult {
  const ownerPartnerId = typeof input.ownerPartnerId === 'string' && input.ownerPartnerId.trim() ? input.ownerPartnerId.trim() : null
  const requiredRole = getRequiredStoreOwnerRole(input.storeType)

  if (!requiredRole) {
    return ownerPartnerId ? { ok: false, message: '直营店不能绑定合作方归属主体' } : { ok: true, ownerPartnerId: null }
  }

  if (!ownerPartnerId) {
    return { ok: false, message: input.storeType === 'agency' ? '代理商门店必须选择所属代理商' : '合作商门店必须选择所属合作商' }
  }

  if (!input.ownerRoles.includes(requiredRole)) {
    return { ok: false, message: input.storeType === 'agency' ? '所选合作方不具备代理商门店归属身份' : '所选合作方不具备合作商门店归属身份' }
  }

  return { ok: true, ownerPartnerId }
}

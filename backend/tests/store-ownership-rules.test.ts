import { describe, expect, it } from 'vitest'
import { getRequiredStoreOwnerRole, validateStoreOwnerSelection } from '../src/services/store-ownership-rules.js'

describe('store ownership rules', () => {
  it('requires a compatible owner for agency and partner stores', () => {
    expect(getRequiredStoreOwnerRole('direct')).toBeNull()
    expect(getRequiredStoreOwnerRole('agency')).toBe('distributor')
    expect(getRequiredStoreOwnerRole('partner')).toBe('store')

    expect(validateStoreOwnerSelection({ storeType: 'direct', ownerPartnerId: null, ownerRoles: [] })).toEqual({ ok: true, ownerPartnerId: null })
    expect(validateStoreOwnerSelection({ storeType: 'agency', ownerPartnerId: 'p1', ownerRoles: ['distributor'] })).toEqual({ ok: true, ownerPartnerId: 'p1' })
    expect(validateStoreOwnerSelection({ storeType: 'partner', ownerPartnerId: 'p2', ownerRoles: ['store'] })).toEqual({ ok: true, ownerPartnerId: 'p2' })
  })

  it('rejects missing, inactive-role and stale owners', () => {
    expect(validateStoreOwnerSelection({ storeType: 'agency', ownerPartnerId: null, ownerRoles: [] })).toMatchObject({ ok: false, message: '代理商门店必须选择所属代理商' })
    expect(validateStoreOwnerSelection({ storeType: 'agency', ownerPartnerId: 'p1', ownerRoles: ['supplier'] })).toMatchObject({ ok: false, message: '所选合作方不具备代理商门店归属身份' })
    expect(validateStoreOwnerSelection({ storeType: 'direct', ownerPartnerId: 'p1', ownerRoles: ['distributor'] })).toMatchObject({ ok: false, message: '直营店不能绑定合作方归属主体' })
  })
})

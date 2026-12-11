import { describe, expect, it } from 'vitest'
import { applyStoreRoles, completeAssignments, copyAssignments } from '@/modules/system/scoped-staff-assignments'

describe('员工范围授权表单', () => {
  it('批量应用仅替换选中的门店，单店调整不改变其他门店和平台角色', () => {
    const initial = { headquartersRoleCodes: ['platform_cs'], stores: [{ storeId: 'c', roleCodes: ['custom-content'] }] }
    const shared = applyStoreRoles(initial, ['a', 'b', 'a'], ['field', 'store_cs'])
    const custom = applyStoreRoles(shared, ['a'], ['finance'])
    expect(custom).toEqual({ headquartersRoleCodes: ['platform_cs'], stores: [{storeId: 'c', roleCodes: ['custom-content']}, {storeId: 'a', roleCodes: ['finance']}, {storeId: 'b', roleCodes: ['field', 'store_cs']}] })
    expect(initial.stores).toHaveLength(1)
    expect(shared.stores[1].roleCodes).toEqual(['field','store_cs'])
    expect(completeAssignments(custom)).toBe(true)
    const draft = copyAssignments(custom); draft.stores[0].roleCodes.length = 0
    expect(completeAssignments(draft)).toBe(false)
    expect(custom.stores[0].roleCodes).toEqual(['custom-content'])
    expect(completeAssignments({ headquartersRoleCodes: [], stores: [] })).toBe(false)
  })
})

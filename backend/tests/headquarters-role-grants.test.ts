import { expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { ensurePlatformStaffPermission } from '../src/routes/admin-helpers.js'
import { canOperateMobileTask } from '../src/services/rental-handoff-scope.js'
import { allowsStaffRoleScope, findSystemRoleDefinition, permissionCatalog } from '../src/services/system-role-service.js'

it('does not assign headquarters finance or platform administration as a store job', () => {
  for (const code of ['pc_admin', 'finance_admin', 'platform_customer_service']) {
    expect(allowsStaffRoleScope(code, 'store')).toBe(false)
    expect(allowsStaffRoleScope(code, 'headquarters')).toBe(true)
  }
  for (const code of ['mobile_admin', 'store_operator', 'store_customer_service']) {
    expect(allowsStaffRoleScope(code, 'headquarters')).toBe(false)
    expect(allowsStaffRoleScope(code, 'store')).toBe(true)
  }
})

it('includes offline payment and cooperation reviews in the headquarters finance template', () => {
  expect(findSystemRoleDefinition('finance_admin')!.defaultPermissions).toEqual(expect.arrayContaining([
    'payment.review', 'cooperation.finance.view', 'cooperation.finance.review', 'cooperation.finance.adjustment.review'
  ]))
})

it.each(['store_manager', 'regional_manager'])('%s manages authorized stores without platform roles or wallet operations', code => {
  const actions = findSystemRoleDefinition(code)!.defaultPermissions
  expect(actions).toEqual(expect.arrayContaining(['rental.handoff.operate', 'payment.review', 'cooperation.finance.review']))
  expect(actions).not.toContain('system.roles.manage')
  expect(actions).not.toContain('finance.wallet.adjust')
  expect(allowsStaffRoleScope(code, 'store')).toBe(true)
  expect(allowsStaffRoleScope(code, 'headquarters')).toBe(false)
})

it('keeps platform support separate from physical handoff and store finance separate from platform finance', () => {
  const support = findSystemRoleDefinition('platform_customer_service')!.defaultPermissions
  const finance = findSystemRoleDefinition('store_finance')!.defaultPermissions
  expect(support).toContain('orders.aftersale.work_orders.create')
  expect(support).not.toContain('rental.handoff.operate')
  expect(finance).toContain('cooperation.finance.review')
  expect(finance).toContain('payment.review')
  expect(finance).not.toContain('finance.wallet.adjust')
  for (const code of [...support, ...finance]) expect(permissionCatalog.some(item => item.actionCode === code)).toBe(true)
})

it('allows physical handoff only in a selected store with its own field grant', async () => {
  let currentStoreId = 'A'
  const roles = ['field', 'support'].map((code, i) => ({ id: i+1, name: code, code, type: 'admin' }))
  const db = {
    session: { findFirst: async () => ({ currentStoreId, account: { staffStores: [{storeId:'A'}, {storeId:'B'}] } }) },
    account: { findUnique: async () => ({ roles, usesScopedRoleGrants: true }) },
    staffStoreRoleGrant: { findMany: async ({where}: {where:{storeId:string}}) => [{roleCode:where.storeId === 'A' ? 'field' : 'support'}] },
    adminRolePermission: { findMany: async () => [{ roleCode:'field', permissions:['rental.handoff.operate'] }, {roleCode:'support', permissions:['orders.view']}] }
  } as unknown as Parameters<typeof canOperateMobileTask>[0]
  const task = { taskType:'pickup', assigneeId:'employee', order:{pickupStoreId:'A', returnStoreId:'B'} }
  await expect(canOperateMobileTask(db,'employee',task,'session')).resolves.toBe(true)
  currentStoreId = 'B'
  await expect(canOperateMobileTask(db,'employee',task,'session')).resolves.toBe(false)
  await expect(canOperateMobileTask(db,'employee',{...task,taskType:'return'},'session')).resolves.toBe(false)
})

it('checks only headquarters grants even when the employee also has a finance role at a store', async () => {
  const roles = ['support', 'finance'].map((code, i) => ({ id: i + 1, code, name: code, type: 'admin' }))
  const grants = vi.fn().mockResolvedValue([{ roleCode: 'support' }])
  let currentStoreId: string | null = null
  const app = { prisma: {
    session: { findFirst: async () => ({ currentStoreId, account: { staffStores: [{ storeId: 'A' }] } }) },
    account: { findFirst: async () => ({ roles, usesScopedRoleGrants: true }) },
    staffHeadquartersRoleGrant: { findMany: grants },
    adminRolePermission: { findMany: async () => [{ roleCode: 'support', permissions: ['orders.view'] }, { roleCode: 'finance', permissions: ['finance.view'] }] }
  } } as unknown as FastifyInstance
  const request = { user: { sub: 'employee', userType: 'staff', sessionId: 'session' } }
  await expect(ensurePlatformStaffPermission(app, request, 'orders.view')).resolves.toBeUndefined()
  currentStoreId = 'A'
  await expect(ensurePlatformStaffPermission(app, request, 'orders.view')).rejects.toMatchObject({ statusCode: 403 })
  currentStoreId = null
  await expect(ensurePlatformStaffPermission(app, request, 'finance.view')).rejects.toMatchObject({ statusCode: 403 })
  grants.mockResolvedValue([])
  await expect(ensurePlatformStaffPermission(app, request, 'orders.view')).rejects.toMatchObject({ statusCode: 403 })
})

it('combines assigned field and operations roles only for the selected store', async () => {
  const { staffScopeRoles } = await import('../src/services/staff-scope-roles.js')
  const roles = ['mobile_admin', 'store_operator', 'platform_customer_service'].map(code => findSystemRoleDefinition(code)!)
  const db = {
    staffStoreRoleGrant: { findMany: async ({ where }: { where: { storeId: string } }) => where.storeId === 'A' ? roles.slice(0, 2).map(role => ({ roleCode: role.code })) : [] },
    staffHeadquartersRoleGrant: { findMany: async () => [{ roleCode: 'platform_customer_service' }] }
  } as unknown as Parameters<typeof staffScopeRoles>[0]
  const resolve = async (scope: string, storeId: string | null) => (await staffScopeRoles(db, 'one-employee', { roles, usesScopedRoleGrants: true }, scope, storeId)).map(role => role.code)
  expect(await resolve('store', 'A')).toEqual(['mobile_admin', 'store_operator'])
  expect(await resolve('store', 'B')).toEqual([])
  expect(await resolve('headquarters', null)).toEqual(['platform_customer_service'])
})

it('uses the selected store rather than headquarters authority for vehicle acceptance', async () => {
  const { canEditAcceptanceTask } = await import('../src/services/rental-handoff-scope.js')
  let selected: string | null = 'A'
  const roles = ['fleet', 'reception'].map((code, i) => ({ id: i + 1, name: code, code, type: 'admin' }))
  const db = {
    account: { findFirst: async () => ({ roles, usesScopedRoleGrants: true }) },
    session: { findFirst: async () => ({ currentStoreId: selected, account: { staffStores: [{storeId:'A'}, {storeId:'B'}] } }) },
    staffStoreRoleGrant: { findMany: async () => [{roleCode: selected === 'A' ? 'fleet' : 'reception'}] },
    staffHeadquartersRoleGrant: { findMany: async () => [{roleCode:'fleet'}] },
    adminRolePermission: { findMany: async () => [{roleCode:'fleet',permissions:['vehicles.manage']},{roleCode:'reception',permissions:['orders.view']}] }
  } as unknown as Parameters<typeof canEditAcceptanceTask>[0]
  const edit = (storeId: string) => canEditAcceptanceTask(db, 'employee', { taskType:'intake', assigneeId:null, intake:{storeId} }, 'session')
  expect(await edit('A')).toBe(true)
  expect(await edit('B')).toBe(false)
  selected = 'B'
  expect(await edit('B')).toBe(false)
  selected = null
  expect(await edit('B')).toBe(true)
})

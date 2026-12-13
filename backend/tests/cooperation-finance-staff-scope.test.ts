import Fastify from 'fastify'
import { afterEach, expect, it, vi } from 'vitest'
import { registerAdminActionPermissionHook } from '../src/routes/admin-action-permissions.js'
import { registerCooperationFinanceRoutes } from '../src/routes/cooperation-finance.js'

afterEach(() => vi.unstubAllEnvs())

it('authorizes a staff bill read and limits the query to the selected store', async () => {
  vi.stubEnv('COOPERATION_MANAGEMENT_ENABLED','true')
  const app = Fastify()
  const permissions = ['cooperation.finance.view']
  const findFirst = vi.fn(async () => null)
  const findMany = vi.fn(async () => [])
  const db = {
    account: { findUnique: async () => ({userType:'staff',status:'active',staffScope:'store',roles:[{id:1,code:'finance_admin',name:'Finance',type:'admin'}]}) },
    session: { findFirst: async () => ({currentStoreId:'A',account:{staffStores:[{storeId:'A'}]}}) },
    adminAuditLog: {create: vi.fn(async () => ({}))}, adminRolePermission: {findMany: async () => [{roleCode:'finance_admin',permissions}]},
    cooperationBill: {findFirst,findMany,count: async () => 0}
  }
  app.decorate('prisma', db as never)
  app.decorate('authenticate', async request => { Object.assign(request,{user:{sub:'actor',userType:'staff',sessionId:'session'}}) })
  app.register(async instance => { registerAdminActionPermissionHook(instance); await registerCooperationFinanceRoutes(instance) }, {prefix:'/api/admin'})
  const url='/api/admin/v1/finance/cooperation/bills'
  try {
    const list = await app.inject({url}); expect(list.statusCode,list.body).toBe(200)
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({where:{storeId:'A'}}))
    expect((await app.inject({url:url+'/foreign-bill'})).statusCode).toBe(404)
    expect(findFirst).toHaveBeenCalledWith({where:{storeId:'A',id:'foreign-bill'}})
    permissions.length=0
    expect((await app.inject({url})).statusCode).toBe(403)
    expect(findMany).toHaveBeenCalledTimes(1)
  } finally { await app.close() }
})



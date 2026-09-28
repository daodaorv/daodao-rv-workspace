import { describe,it,expect } from 'vitest'
import { routes } from '@/router/routes'
import { buildAuthorizedMenuItems } from '@/layouts/app-shell-navigation'
describe('合同与协议统一入口',()=>{
 it('仅保留合同与协议中心入口，旧地址不再注册',()=>{
 const menus=buildAuthorizedMenuItems(new Set(['system.settings.manage']))
 expect(menus.filter(m=>m.to.includes('contract')).map(m=>m.to)).toEqual(['/system/contract-center'])
 expect(buildAuthorizedMenuItems(new Set()).some(m=>m.to==='/system/contract-center')).toBe(false)
 const children=routes.flatMap(r=>r.children??[])
 expect(children.find(r=>r.path==='system/contracts')).toBeUndefined()
 expect(children.find(r=>r.path==='system/contract-templates')).toBeUndefined()
 expect(children.find(r=>r.path==='system/contract-center')?.meta?.actionCode).toBe('system.settings.manage')
 })
})

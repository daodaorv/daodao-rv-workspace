import { describe,it,expect } from 'vitest'
import { routes } from '@/router/routes'
import { buildAuthorizedMenuItems } from '@/layouts/app-shell-navigation'
describe('合同与协议统一入口',()=>{
 it('仅一个有权限的菜单，旧地址定位对应页签',()=>{
 const menus=buildAuthorizedMenuItems(new Set(['system.settings.manage']))
 expect(menus.filter(m=>m.to.includes('contract')).map(m=>m.to)).toEqual(['/system/contract-center'])
 expect(buildAuthorizedMenuItems(new Set()).some(m=>m.to==='/system/contract-center')).toBe(false)
 const children=routes.flatMap(r=>r.children??[])
 expect(children.find(r=>r.path==='system/contracts')?.redirect).toEqual({path:'/system/contract-center',query:{tab:'records'}})
 expect(children.find(r=>r.path==='system/contract-templates')?.redirect).toEqual({path:'/system/contract-center',query:{tab:'templates'}})
 expect(children.find(r=>r.path==='system/contract-center')?.meta?.actionCode).toBe('system.settings.manage')
 })
})

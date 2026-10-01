import { describe, expect, it } from 'vitest'
import { resolveAdminActionCode } from '../src/routes/admin-action-permissions.js'
describe('商城寄售权限职责',()=>{
 it('查看、评估、授权复核和付款分别授权',()=>{
  expect(resolveAdminActionCode('GET','/api/admin/v1/mall/consignment-mandates')).toBe('mall.consignments.view')
  expect(resolveAdminActionCode('POST','/api/admin/v1/mall/sell-applications/1/consignment-mandate')).toBe('mall.consignments.manage')
  expect(resolveAdminActionCode('POST','/api/admin/v1/mall/consignment-mandates/1/status',{status:'evaluating'})).toBe('mall.consignments.manage')
  expect(resolveAdminActionCode('POST','/api/admin/v1/mall/consignment-mandates/1/status',{status:'authorized'})).toBe('mall.consignments.review')
  expect(resolveAdminActionCode('POST','/api/admin/v1/mall/consignment-mandates/1/settlement/payment-evidence/upload')).toBe('mall.settlements.payment-record')
 })
})

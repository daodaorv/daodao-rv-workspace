import { describe, it, expect } from 'vitest'
import { buildPdfParameters, validatePublication } from '../src/services/contract-template-registry.js'
import { contractTemplates } from '../src/services/contract-templates.js'
describe('PDF模板发布及字段边界', () => {
 it('租赁只保留五个真实业务字段，拒绝缺失', () => {
 const definition=contractTemplates[0]!
 const source={lessorName:'叨叨房车',lessorCreditCode:'CREDIT1',orderNo:'O1',tenantName:'张三',tenantIdentity:'ID1',vehiclePlateNumber:'沪A1',rentalPeriod:'2026-09-28 至 2026-09-30',payableAmount:'10',vehicleDepositAmount:'100',violationDepositAmount:'50',vehicleName:'房车',vehicleVin:'VIN1',fuel:'90'}
 expect(buildPdfParameters(definition,source)).toEqual({lessorName:'叨叨房车',lessorCreditCode:'CREDIT1',orderNo:'O1',tenantName:'张三',tenantIdentity:'ID1',vehiclePlateNumber:'沪A1',rentalPeriod:'2026-09-28 至 2026-09-30',payableAmount:'10',vehicleDepositAmount:'100',violationDepositAmount:'50'})
 expect(()=>buildPdfParameters(definition,{...source,rentalPeriod:''})).toThrow()
 })
 it('电子签发布须绑定供应商模板并人工核验PDF', () => {
 expect(()=>validatePublication('rental','',true)).toThrow()
 expect(()=>validatePublication('rental','TPL1',false)).toThrow()
 expect(()=>validatePublication('rental','TPL1',true)).not.toThrow()
 expect(()=>validatePublication('privacy_policy','',true)).not.toThrow()
 })
})

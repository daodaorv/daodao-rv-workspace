/** PDF-only electronic contract template registry. Dynamic text templates are intentionally unsupported. */
export type ContractTemplateBusinessType = 'rental' | 'rental_incident' | 'hosting' | 'new_vehicle_sale' | 'used_vehicle_sale' | 'consignment' | 'user_agreement' | 'privacy_policy'
export interface ContractTemplateDefinition { id: string; title: string; businessType: ContractTemplateBusinessType; requiredFields: string[]; provider: 'junziqian'; format: 'pdf'; text?: '' }
export const contractTemplates: ContractTemplateDefinition[] = [
  { id: 'rental-pdf-v1', title: '房车租赁合同（PDF）', businessType: 'rental', requiredFields: ['lessorName', 'lessorCreditCode', 'orderNo', 'tenantName', 'tenantIdentity', 'vehiclePlateNumber', 'rentalPeriod', 'payableAmount', 'vehicleDepositAmount', 'violationDepositAmount'], provider: 'junziqian', format: 'pdf', text: '' },
  { id: 'rental-incident-pdf-v1', title: '房车租赁异常处理及补款协议（PDF）', businessType: 'rental_incident', requiredFields: ['lessorName', 'lessorCreditCode', 'orderNo', 'tenantName', 'tenantIdentity', 'vehiclePlateNumber', 'resolutionNo', 'responsibility', 'responsibilityLimitAmount', 'settlementAmount', 'resolution'], provider: 'junziqian', format: 'pdf' },
  { id: 'hosting-pdf-v1', title: '房车托管协议（PDF）', businessType: 'hosting', requiredFields: ['businessId', 'ownerName', 'vehicleIdentification'], provider: 'junziqian', format: 'pdf' },
  { id: 'new-vehicle-sale-pdf-v1', title: '新车买卖合同（PDF）', businessType: 'new_vehicle_sale', requiredFields: ['businessId', 'buyerName', 'vehicleIdentification'], provider: 'junziqian', format: 'pdf' },
  { id: 'used-vehicle-sale-pdf-v1', title: '二手房车买卖合同（PDF）', businessType: 'used_vehicle_sale', requiredFields: ['businessId', 'buyerName', 'vehicleIdentification'], provider: 'junziqian', format: 'pdf' },
  { id: 'consignment-pdf-v1', title: '二手房车委托寄售协议（PDF）', businessType: 'consignment', requiredFields: ['businessId', 'ownerName', 'vehicleIdentification'], provider: 'junziqian', format: 'pdf' },
  { id: 'user-agreement-pdf-v1', title: '用户协议（PDF）', businessType: 'user_agreement', requiredFields: ['version'], provider: 'junziqian', format: 'pdf' },
  { id: 'privacy-policy-pdf-v1', title: '隐私政策（PDF）', businessType: 'privacy_policy', requiredFields: ['version'], provider: 'junziqian', format: 'pdf' }
]
export function getContractTemplate(id: string) { return contractTemplates.find(template => template.id === id) }
export function templateFields(template: ContractTemplateDefinition | string | undefined) {
  const item = typeof template === 'string' ? getContractTemplate(template) : template
  return item?.requiredFields ?? []
}
/** Compatibility shape for the current contract record; provider submission must use the configured PDF template. */

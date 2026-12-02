export type CommissionFeeCatalogType = 'vehicle' | 'campsite' | 'tour' | 'service'

export interface CommissionFeeCatalogItem {
  feeType: string
  name: string
  description: string
  excludeFromCommission?: boolean
  locked?: boolean
}

const catalog: Record<CommissionFeeCatalogType, CommissionFeeCatalogItem[]> = {
  vehicle: [
    { feeType: 'rental_fee', name: '车辆租赁费', description: '车辆租赁基础费用', excludeFromCommission: false, locked: true },
    { feeType: 'insurance_fee', name: '保险费', description: '订单保险及保障服务', excludeFromCommission: true, locked: true },
    { feeType: 'store_service_fee', name: '门店服务费', description: '独立收费，不参与租赁分润', excludeFromCommission: true, locked: true },
    { feeType: 'cross_store_return_fee', name: '异地还车费', description: '独立收费，不参与租赁分润', excludeFromCommission: true, locked: true },
    { feeType: 'handover_fee', name: '取还服务费', description: '合作服务单独立结算', excludeFromCommission: true, locked: true },
    { feeType: 'parking_fee', name: '停车费', description: '合作服务单独立结算', excludeFromCommission: true, locked: true },
    { feeType: 'service_fee', name: '附加服务费', description: '取还车、增值服务等平台收费' },
    { feeType: 'cleaning_fee', name: '清洁整备费', description: '车辆清洁、整备和特殊准备费用' },
    { feeType: 'repair_fee', name: '维修费', description: '车辆维修或故障处理费用' }
  ],
  campsite: [
    { feeType: 'site_fee', name: '营位费', description: '营地或营位使用费用' },
    { feeType: 'cleaning_fee', name: '整理服务费', description: '营地整理或服务费用' },
    { feeType: 'insurance_fee', name: '保险费', description: '营地订单保险费用' },
    { feeType: 'services_fee', name: '附加服务费', description: '营地附加服务费用' }
  ],
  tour: [
    { feeType: 'adult_fee', name: '成人费用', description: '旅游订单成人行程费用' },
    { feeType: 'child_fee', name: '儿童费用', description: '旅游订单儿童行程费用' },
    { feeType: 'insurance_fee', name: '保险费', description: '旅游订单保险费用' },
    { feeType: 'services_fee', name: '附加服务费', description: '旅游附加服务费用' }
  ],
  service: [
    { feeType: 'executor_fee', name: '执行服务费', description: '整备、维修等执行人员费用' },
    { feeType: 'platform_service_fee', name: '平台服务费', description: '平台撮合和管理服务费用' },
    { feeType: 'material_fee', name: '材料费', description: '整备、维修使用的材料费用' },
    { feeType: 'parking_fee', name: '停车服务费', description: '合作停车服务费用' },
    { feeType: 'handover_fee', name: '取还车服务费', description: '合作取车或还车服务费用' }
  ]
}

export function listCommissionFeeCatalog(resourceType: CommissionFeeCatalogType) {
  return catalog[resourceType].map(item => ({ ...item }))
}

export function isCommissionFeeTypeAllowed(resourceType: CommissionFeeCatalogType, feeType: string) {
  return catalog[resourceType].some(item => item.feeType === feeType)
}

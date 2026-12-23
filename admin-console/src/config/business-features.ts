// 合作域须显式开启；共享目录和现场工单不属于该开关的关闭范围。
export const cooperationManagementEnabled = import.meta.env.VITE_COOPERATION_MANAGEMENT_ENABLED === 'true'

export const rentalReconciliationEnabled = import.meta.env.VITE_COMMISSION_MANAGEMENT_ENABLED === 'true'
export const rentalCommissionEnabled = cooperationManagementEnabled && rentalReconciliationEnabled
export const cooperationServiceEnabled = cooperationManagementEnabled && import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED === 'true'

export const handoffServicesEnabled = import.meta.env.VITE_HANDOFF_SERVICES_ENABLED === 'true'

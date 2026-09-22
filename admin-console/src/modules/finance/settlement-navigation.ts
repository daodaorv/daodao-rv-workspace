export const settlementTabs = [
  { key: 'receivables', label: '合作应收', actionCode: 'cooperation.finance.view' },
  { key: 'commission', label: '分润管理', actionCode: 'commission.manage' },
  { key: 'suppliers', label: '供应商应付', actionCode: 'finance.view' }
]

export function authorizedSettlementTabs(permissions: ReadonlySet<string>, cooperationEnabled: boolean, commissionEnabled: boolean) {
  return settlementTabs.filter(tab => permissions.has(tab.actionCode) &&
    (tab.key === 'suppliers' || (cooperationEnabled && (tab.key !== 'commission' || commissionEnabled))))
}

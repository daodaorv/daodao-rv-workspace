export function isCommissionConfigurationEnabled(env: Record<string, unknown>) {
  return env.VITE_COMMISSION_MANAGEMENT_ENABLED === 'true' && env.VITE_COOPERATION_MANAGEMENT_ENABLED === 'true'
}

export function commissionConfigurationLinks(permissions: ReadonlySet<string>) {
  return [
    { to: '/cooperation/partners', label: '合作方档案', actionCode: 'cooperation.partners.manage' },
    { to: '/cooperation/directories', label: '导游与路线目录', actionCode: 'cooperation.partners.manage' },
    { to: '/cooperation/channel-codes', label: '分销渠道码', actionCode: 'cooperation.partners.manage' },
    { to: '/cooperation/supplier-cost-rules', label: '供应商底价', actionCode: 'finance.view' }
  ].filter(item => permissions.has(item.actionCode))
}

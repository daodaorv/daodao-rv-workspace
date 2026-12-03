export function settlementDestination(
  permissions: ReadonlySet<string>,
  enabled: boolean,
  tab: unknown,
  panel: unknown,
) {
  if (!enabled || !permissions.has('commission.manage')) return undefined
  return tab === 'commission' && panel !== 'statements'
    ? '/finance/rental-settlements/plans'
    : '/finance/rental-settlements/reconciliation'
}

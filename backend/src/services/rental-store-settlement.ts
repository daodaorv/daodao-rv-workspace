export function directStoreShare(row: { partyRole: string; partyId: string; feeSnapshot: unknown }) {
  if (row.partyRole !== 'store') return null
  const snapshot = row.feeSnapshot as { stores?: Array<{ id: string; name: string; storeType: string }> } | null
  return snapshot?.stores?.find(store => store.id === row.partyId && store.storeType === 'direct') ?? null
}

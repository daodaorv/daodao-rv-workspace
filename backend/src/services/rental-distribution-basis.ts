/** Ledger snapshots may predate typed rental terms. Either marker identifies an order-basis allocation. */
export function hasOrderDistributionBasis(snapshot: unknown) {
  const terms = (snapshot as { rentalTerms?: { hostingBasis?: string; distributionBasis?: string } } | null)?.rentalTerms
  return terms?.hostingBasis === 'order_distributable' || terms?.distributionBasis === 'order_distributable'
}

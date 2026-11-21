// Checkout must not accept an empty, stale-product, or still-loading notice.
export function canAgreeToRentalNotice(
  notice: { productType?: unknown; version?: unknown; sections?: unknown } | null | undefined,
  productType: 'vehicle' | 'special-offer',
  loading: boolean
): boolean {
  return !loading && notice?.productType === productType &&
    typeof notice.version === 'string' && notice.version.trim().length > 0 &&
    Array.isArray(notice.sections) && notice.sections.length > 0
}

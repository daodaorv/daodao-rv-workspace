type RentalQuote = { rentalFee?: number; insuranceFee?: number; serviceFee?: number; couponDiscount?: number; totalAmount?: number; actualAmount?: number }
export type SpecialOfferQuote = {
  vehicleId: string
  rentalDays?: number
  templateVersion?: number
  announcement?: string
  packageIncludes?: Array<{ name: string; description: string }>
  bookingNotices?: string[]
  storeServiceFee?: number
  ordinaryReferencePrice?: number
  packageFee: number; insuranceFee: number; serviceFee: number; discount: number; totalAmount: number; vehicleDepositAmount?: number; violationDepositAmount?: number; quoteVersion?: string; valueFees?: Array<{ feeId: string; feeType: string; name: string; amountCents: number }> }

export function getRentalQuoteAmounts(quote: RentalQuote | null) {
  return {
    rentalFee: quote?.rentalFee ?? 0,
    insuranceFee: quote?.insuranceFee ?? 0,
    serviceFee: quote?.serviceFee ?? 0,
    couponDiscount: quote?.couponDiscount ?? 0,
    payableAmount: quote?.actualAmount ?? quote?.totalAmount ?? 0
  }
}

export function normalizeSpecialOfferQuote(quote: SpecialOfferQuote) {
  return {
    vehicleId: quote.vehicleId,
    rentalDays: quote.rentalDays,
    templateVersion: quote.templateVersion,
    announcement: quote.announcement,
    packageIncludes: quote.packageIncludes,
    bookingNotices: quote.bookingNotices,
    storeServiceFee: quote.storeServiceFee,
    ordinaryReferencePrice: quote.ordinaryReferencePrice, rentalFee: quote.packageFee, insuranceFee: quote.insuranceFee, serviceFee: quote.serviceFee,
    couponDiscount: quote.discount, actualAmount: quote.totalAmount,
    totalAmount: quote.packageFee + quote.insuranceFee + quote.serviceFee, depositAmount: quote.vehicleDepositAmount ?? 0,
    vehicleDepositAmount: quote.vehicleDepositAmount, violationDepositAmount: quote.violationDepositAmount, quoteVersion: quote.quoteVersion, valueFees: quote.valueFees }
}

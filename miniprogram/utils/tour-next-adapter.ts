export type NextTourBookingInput = {
  tourId: string
  adults: number
  children: number
  serviceDate?: string
  amountSnapshot?: number
  idempotencyKey?: string
  insurancePlanId?: string
  additionalServices?: Array<unknown>
  [key: string]: unknown
}

export function canUseNextTourBooking(input: Pick<NextTourBookingInput, 'serviceDate' | 'amountSnapshot' | 'idempotencyKey' | 'insurancePlanId' | 'additionalServices'>) {
  const insuranceOk = !input.insurancePlanId || /^\d+$/.test(String(input.insurancePlanId))
  const servicesOk = !input.additionalServices || input.additionalServices.every((item: any) => item && /^\d+$/.test(String(item.id)) && Number(item.quantity) > 0)
  return Boolean(
    input.serviceDate &&
      Number.isFinite(input.amountSnapshot) &&
      input.idempotencyKey &&
      insuranceOk && servicesOk
  )
}

export function buildNextTourBookingPayload(input: NextTourBookingInput) {
  return {
    tourId: input.tourId,
    adults: input.adults,
    children: input.children,
    serviceDate: input.serviceDate,
    amountSnapshot: input.amountSnapshot,
    idempotencyKey: input.idempotencyKey,
    insurancePlanId: input.insurancePlanId,
    additionalServices: input.additionalServices
  }
}

export function normalizeNextTourBooking<T extends Record<string, unknown>>(input: T) {
  return {
    ...input,
    orderId: input.orderId ?? input.id,
    totalPrice: input.totalPrice ?? input.totalAmount
  }
}

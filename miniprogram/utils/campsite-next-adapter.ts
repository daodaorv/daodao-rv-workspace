export type NextCampsiteBookingInput = {
  campsiteId: string
  siteTypeId: string
  checkInDate: string
  checkOutDate: string
  guests: number
  contactName: string
  contactPhone: string
  remark?: string
  amountSnapshot?: number
  idempotencyKey?: string
  insurancePlanId?: string
  additionalServices?: Array<unknown>
  [key: string]: unknown
}

export function canUseNextCampsiteBooking(input: Pick<NextCampsiteBookingInput, 'checkInDate' | 'checkOutDate' | 'amountSnapshot' | 'idempotencyKey' | 'insurancePlanId' | 'additionalServices'>) {
  const insuranceOk = !input.insurancePlanId || /^\d+$/.test(String(input.insurancePlanId))
  const servicesOk = !input.additionalServices || input.additionalServices.every((item: any) => item && /^\d+$/.test(String(item.id)) && Number(item.quantity) > 0)
  return Boolean(
    input.checkInDate &&
      input.checkOutDate &&
      Number.isFinite(input.amountSnapshot) &&
      input.idempotencyKey &&
      insuranceOk && servicesOk
  )
}

export function buildNextCampsiteBookingPayload(input: NextCampsiteBookingInput) {
  return {
    campsiteId: input.campsiteId,
    siteTypeId: input.siteTypeId,
    checkInDate: input.checkInDate,
    checkOutDate: input.checkOutDate,
    guests: input.guests,
    contactName: input.contactName,
    contactPhone: input.contactPhone,
    remark: input.remark,
    amountSnapshot: input.amountSnapshot,
    idempotencyKey: input.idempotencyKey,
    insurancePlanId: input.insurancePlanId,
    additionalServices: input.additionalServices
  }
}

export function normalizeNextCampsiteBooking<T extends Record<string, unknown>>(input: T) {
  return {
    ...input,
    orderId: input.orderId ?? input.id,
    totalPrice: input.totalPrice ?? input.totalAmount
  }
}

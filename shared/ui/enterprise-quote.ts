import { receivedAmountCents } from './enterprise-proof-review'

export interface EnterpriseQuotePayload {
  amount: number
  isFree: boolean
  enterpriseConfirmed: true
}

export type EnterpriseRequoteAction = (id: string, amount: number, enterpriseConfirmed: true, isFree: boolean) => Promise<unknown>

export function enterpriseQuotePayload(amount: string, isFree: boolean, confirmedByCustomer: boolean): EnterpriseQuotePayload | null {
  if (!confirmedByCustomer) return null
  if (isFree) return { amount: 0, isFree: true, enterpriseConfirmed: true }
  const cents = receivedAmountCents(amount)
  return cents === null ? null : { amount: cents / 100, isFree: false, enterpriseConfirmed: true }
}

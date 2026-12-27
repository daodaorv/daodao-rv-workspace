export function isCustomerContract(contract: { businessType: string }) {
  return ['rental', 'rental_incident', 'hosting'].includes(contract.businessType)
}
